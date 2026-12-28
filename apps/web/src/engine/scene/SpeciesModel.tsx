import { useEffect, useRef } from "react";
import { useThree } from "@react-three/fiber";
import { BufferAttribute, Mesh, type Group, type Object3D } from "three";
import { getCatalogIndex } from "@/data/catalogIndex";
import { getSystemDepth } from "@/data/systemDepth";
import type { BatchItem } from "../batching/BatchSet";
import { assetUrl } from "@/data/speciesRepository";
import { log } from "@/lib/log";
import { prefersLiteAssets } from "@/state/assetVariant";
import { neededChunks, neededSystems } from "@/state/chunkDemand";
import { contextSystems } from "@/state/resolveVisibility";
import { useLoadingStore } from "@/state/loadingStore";
import { useSelectionStore } from "@/state/selectionStore";
import { useSettingsStore } from "@/state/settingsStore";
import { useSpeciesStore } from "@/state/speciesStore";
import { useUiStore } from "@/state/uiStore";
import { useVisibilityStore } from "@/state/visibilityStore";
import { useEngine } from "./EngineContext";

/** GLTFLoader strips "." and other reserved characters from node names, so extras come first (§6.2). */
const sanitize = (name: string) => name.replace(/\s/g, "_").replace(/[[\].:/]/g, "");

function structureIdOf(obj: Object3D, byName: Map<string, string>): string | undefined {
  const extra = (obj.userData as { structureId?: unknown }).structureId;
  if (typeof extra === "string") return extra;
  return byName.get(obj.name);
}

/**
 * Adds the per-vertex `fiber` attribute (the structure's fiber axis from the pipeline, node extras
 * → userData) to every mesh of a structure, for the fiber shader (ADR 0011). Int8, 3 bytes a vertex.
 */
function addFiberAttribute(obj: Object3D): void {
  const axis = (obj.userData as { fiberAxis?: unknown }).fiberAxis;
  if (!Array.isArray(axis) || axis.length !== 3) return;
  const [x, y, z] = axis.map((v) => Math.round(Math.max(-1, Math.min(1, Number(v))) * 127));
  obj.traverse((o) => {
    if (!(o instanceof Mesh) || o.geometry.hasAttribute("fiber")) return;
    const count = o.geometry.attributes.position!.count;
    const data = new Int8Array(count * 3);
    for (let i = 0; i < count; i++) {
      data[i * 3] = x!;
      data[i * 3 + 1] = y!;
      data[i * 3 + 2] = z!;
    }
    o.geometry.setAttribute("fiber", new BufferAttribute(data, 3, true));
  });
}

/**
 * Loads the chunks of the systems that are needed now (shown, or with a shown, selected or isolated
 * structure) and registers their structures. Other systems load when first needed (FR-SYS-07).
 */
export function SpeciesModel() {
  const catalog = useSpeciesStore((s) => s.catalog);
  const retryToken = useLoadingStore((s) => s.retryToken);
  const { registry, assets, materials, batches } = useEngine();
  const group = useRef<Group>(null);
  const invalidate = useThree((s) => s.invalidate);

  useEffect(() => {
    if (!catalog) return;
    let cancelled = false;
    const index = getCatalogIndex(catalog);
    const byName = new Map(catalog.structures.map((s) => [sanitize(s.id), s.id as string]));
    const { setChunk } = useLoadingStore.getState();
    const started = new Set<string>();
    // Phones and tablets take the lighter chunk variants where one exists (ADR 0017).
    const lite = prefersLiteAssets({
      qualityOverride: useSettingsStore.getState().qualityOverride,
      layout: useUiStore.getState().layout,
      coarsePointer: window.matchMedia?.("(pointer: coarse)").matches === true,
    });

    const loadNeeded = () => {
      const v = useVisibilityStore.getState();
      const systems = neededSystems({
        systems: v.systems,
        overrides: v.overrides,
        selectedIds: useSelectionStore.getState().selectedIds,
        isolatedIds: v.isolation.ids,
        systemsOf: (id) => index.get(id)?.systems,
      });
      // Faint context systems behind a system viewed alone load too (owner review 2026-12-24).
      for (const id of contextSystems({
        systems: catalog.manifest.systems,
        systemState: v.systems,
        enabled: useSettingsStore.getState().showContext,
      }))
        systems.add(id);
      for (const chunk of neededChunks(catalog.chunks, systems)) load(chunk);
    };

    const load = (chunk: (typeof catalog.chunks)[number]) => {
      if (registry.hasChunk(chunk.id) || started.has(chunk.id)) return;
      started.add(chunk.id);
      const file = lite && chunk.lite ? chunk.lite : chunk;
      setChunk(chunk.id, { status: "loading", loaded: 0, total: file.bytes });
      assets
        .load(assetUrl(file.url), (loaded, total) =>
          setChunk(chunk.id, { status: "loading", loaded, total: total || file.bytes }),
        )
        .then((gltf) => {
          if (cancelled || !group.current || registry.hasChunk(chunk.id)) return;
          const root = gltf.scene;
          group.current.add(root);
          const found: { id: string; obj: Object3D }[] = [];
          const batchItems: BatchItem[] = [];
          const depth = getSystemDepth(catalog);
          // LOD nodes (extras.lodOf) are not structures: collect them and take them out of the scene.
          const lods = new Map<string, { obj: Object3D; error: number }>();
          root.traverse((obj) => {
            const lod = obj.userData as { lodOf?: unknown; lodError?: unknown };
            if (typeof lod.lodOf === "string") {
              lods.set(lod.lodOf, { obj, error: Number(lod.lodError) || 0 });
              return;
            }
            const id = structureIdOf(obj, byName);
            if (id && !found.some((f) => f.id === id)) found.push({ id, obj });
          });
          root.updateMatrixWorld(true);
          for (const { obj } of lods.values()) {
            addFiberAttribute(obj);
            obj.removeFromParent();
          }
          for (const { id, obj } of found) {
            const s = index.get(id);
            if (!s) {
              log.warn(`Mesh "${id}" in chunk ${chunk.id} has no catalog entry`);
              continue;
            }
            addFiberAttribute(obj);
            const entry = registry.register(id, chunk.id, obj, s.material ?? "");
            const lod = lods.get(id);
            const lodMeshes: Mesh[] = [];
            lod?.obj.traverse((o) => {
              if (o instanceof Mesh) lodMeshes.push(o);
            });
            entry.meshes.forEach((m, i) => {
              m.material = materials.get(entry.meshPresets[i]!, "opaque");
              // A LOD part pairs with the full part in the same position (same primitive order).
              const lodMesh =
                lod && lodMeshes.length === entry.meshes.length ? lodMeshes[i] : undefined;
              batchItems.push({
                mesh: m,
                preset: entry.meshPresets[i]!,
                layer: depth.layerOrder(s.systems[0] ?? ""),
                ...(lodMesh ? { lod: { mesh: lodMesh, error: lod!.error } } : {}),
              });
            });
          }
          // One draw call per preset in this chunk instead of one per mesh (ADR 0009).
          batches.add(batchItems, group.current, (p) => materials.get(p, "opaque"));
          // Placement for the current state follows from the registry notification below.
          setChunk(chunk.id, { status: "loaded", loaded: file.bytes, total: file.bytes });
          registry.markChunkLoaded(chunk.id);
          invalidate();
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          started.delete(chunk.id); // a retry may start it again
          const message = err instanceof Error ? err.message : String(err);
          log.error(`Chunk ${chunk.id} failed to load`, message);
          setChunk(chunk.id, { status: "error", loaded: 0, total: chunk.bytes, error: message });
        });
    };

    loadNeeded();
    const unsubs = [
      useVisibilityStore.subscribe(loadNeeded),
      useSettingsStore.subscribe((st, prev) => {
        if (st.showContext !== prev.showContext) loadNeeded();
      }),
      useSelectionStore.subscribe((st, prev) => {
        if (st.selectedIds !== prev.selectedIds) loadNeeded();
      }),
    ];
    return () => {
      cancelled = true;
      unsubs.forEach((u) => u());
    };
  }, [catalog, retryToken, registry, assets, materials, batches, invalidate]);

  // When the species changes, remove everything from the previous one.
  useEffect(
    () => () => {
      batches.dispose();
      registry.clear();
      useLoadingStore.getState().reset();
    },
    [catalog, registry, batches],
  );

  return <group ref={group} name="species-model" />;
}
