import { useEffect, useMemo } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import {
  Group,
  MathUtils,
  Mesh,
  Vector2,
  type BufferGeometry,
  type Object3D,
  type PerspectiveCamera,
} from "three";

const lodVec = new Vector2();
const lodDisabled =
  typeof location !== "undefined" && new URLSearchParams(location.search).get("lod") === "0";
import { alsoShownBy } from "@/data/alsoShown";
import { getCatalogIndex } from "@/data/catalogIndex";
import { getSystemDepth } from "@/data/systemDepth";
import {
  contextSystems,
  resolveVisibility,
  xrayCoreSystems,
  type XrayState,
} from "@/state/resolveVisibility";
import { isCutSystem } from "@/lib/cut";
import { displayHiddenSet } from "@/lib/displayHidden";
import { useToolsStore } from "@/state/toolsStore";
import { prefersReducedMotion } from "@/lib/motion";
import { useSelectionStore } from "@/state/selectionStore";
import { effectiveQuality, useSettingsStore } from "@/state/settingsStore";
import { useSpeciesStore } from "@/state/speciesStore";
import { useVisibilityStore } from "@/state/visibilityStore";
import { parseBatchKey, transparentKey, type BatchKey } from "../batching/BatchSet";
import type { MaterialState } from "../materials/MaterialLibrary";
import { DepthPrepass } from "../transparency/DepthPrepass";
import { explodeFade } from "../explode/explodeFade";
import { useEngine } from "../scene/EngineContext";

/**
 * Applies resolved visibility, opacity, X-ray and selection highlight to registered structures
 * (CLAUDE.md §4.5), decides batched vs own drawing (ADR 0009) and feeds the translucent layers'
 * depth pre-pass (ADR 0010). Subscribes to stores directly; never re-renders React.
 */
export function VisibilityController() {
  const { registry, materials, batches } = useEngine();
  const invalidate = useThree((s) => s.invalidate);
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const prepass = useMemo(() => new DepthPrepass(scene), [scene]);
  useEffect(() => () => prepass.dispose(), [prepass]);

  // Precompile every material variant a user can trigger (opaque, hover, selected) right after
  // loading, so the first hover or selection never stalls a frame (CLAUDE.md §8.3 item 3).
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const warm = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const reps = new Map<string, { preset: string; geometry: BufferGeometry }>();
        for (const e of registry.entries()) {
          e.meshes.forEach((m, i) => {
            const preset = e.meshPresets[i]!;
            if (!reps.has(preset)) reps.set(preset, { preset, geometry: m.geometry });
          });
        }
        if (!reps.size) return;
        const group = new Group();
        for (const r of reps.values()) {
          for (const state of ["opaque", "hover", "selected"] as const) {
            group.add(new Mesh(r.geometry, materials.get(r.preset, state)));
          }
        }
        // Async where the browser supports parallel compilation; otherwise compile up front (still once).
        // The scene too: batches use their own (batching) program variants.
        if (gl.extensions.has("KHR_parallel_shader_compile")) {
          void gl.compileAsync(group, camera, scene).catch(() => undefined);
          void gl.compileAsync(scene, camera).catch(() => undefined);
        } else {
          gl.compile(group, camera, scene);
          gl.compile(scene, camera);
        }
      }, 200);
    };
    warm();
    const unsubs = [registry.subscribe(warm), useSettingsStore.subscribe(warm)];
    return () => {
      clearTimeout(timer);
      unsubs.forEach((u) => u());
    };
  }, [registry, materials, gl, scene, camera]);

  useEffect(() => {
    // Resolved visibility per structure from the last full pass. Selection and hover don't change
    // it (unless X-ray is on), so those updates only touch the structures involved (pick latency).
    const resolved = new Map<string, { r: ReturnType<typeof resolveVisibility>; layer: number }>();
    const translucent = new Map<Mesh, number>(); // individually translucent meshes → layer
    // Not drawn in this view although shown (skin cover, zonular fibres; owner review 9).
    let notDrawn = new Set<string>();

    /** `only`: re-style just these structures from cached visibility (selection/hover change). */
    const apply = (only?: ReadonlySet<string>) => {
      const catalog = useSpeciesStore.getState().catalog;
      if (!catalog) return;
      const index = getCatalogIndex(catalog);
      const depth = getSystemDepth(catalog);
      const { systems, overrides, isolation } = useVisibilityStore.getState();
      const hovered = useSelectionStore.getState().hoveredId;
      const selected = new Set(
        useSelectionStore.getState().selectedIds.flatMap((id) => index.leaves(id)),
      );
      const xray: XrayState = {
        active: useToolsStore.getState().xray,
        keep: selected,
        coreSystems: xrayCoreSystems({
          selectedSystems: [
            ...new Set([...selected].flatMap((id) => index.get(id)?.systems ?? [])),
          ],
          shownSystems: Object.entries(systems)
            .filter(([, st]) => st.visible && st.opacity > 0)
            .map(([id]) => id),
          depthOf: depth.depthOf,
        }),
      };
      const cut = useToolsStore.getState().cut;
      // Left out while a cut is on (species `cutLeaveOut`, owner review 8).
      const leaveOut = cut.active
        ? new Set<string>(catalog.manifest.cutLeaveOut.map((x) => x.id))
        : null;
      const context = contextSystems({
        systems: catalog.manifest.systems,
        systemState: systems,
        enabled: useSettingsStore.getState().showContext,
      });
      const shownBy = alsoShownBy(catalog);
      const partial = !!only && !xray.active && resolved.size > 0;
      if (!partial) {
        resolved.clear();
        translucent.clear();
      }
      const entries = partial
        ? [...only].flatMap((id) => {
            const e = registry.get(id);
            return e ? [e] : [];
          })
        : registry.entries();

      const resolveOne = (id: string) => {
        let cached = resolved.get(id);
        const s = index.get(id);
        if (!cached && s) {
          cached = {
            r: resolveVisibility({
              structureId: id,
              systems: s.systems,
              ancestors: index.ancestors(id),
              systemState: systems,
              overrides,
              isolation,
              xray,
              context,
              shownBy: shownBy.get(id) ?? [],
            }),
            layer: depth.layerOrder(s.systems[0] ?? ""),
          };
          resolved.set(id, cached);
        }
        return cached;
      };
      if (!partial) {
        const tools = useToolsStore.getState();
        notDrawn = displayHiddenSet({
          ...(catalog.manifest.skinCover ? { skinCover: catalog.manifest.skinCover } : {}),
          displayHidden: catalog.manifest.displayHidden,
          regionOf: (id) =>
            (catalog.bodyRegions as Record<string, { r: string }> | undefined)?.[id]?.r,
          leaves: (id) => index.leaves(id),
          spans: (id) =>
            ((catalog.bodyRegions as Record<string, { s: number }> | undefined)?.[id]?.s ?? 1) <
            (catalog.manifest.bodyRegions?.spanShare ?? 0),
          box: (id) => {
            const b = registry.get(id)?.box;
            return b ? [b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z] : undefined;
          },
          structures: [...registry.entries()].map((e) => ({
            id: e.id,
            systems: index.get(e.id)?.systems ?? [],
          })),
          drawnOpaque: (id) => {
            const c = resolveOne(id);
            return (
              !!c && c.r.visible && !c.r.ghost && c.r.opacity >= 1 && explodeFade.factor(id) >= 1
            );
          },
          toolActive: tools.cut.active || tools.explode.amount > 0 || tools.xray,
        });
      }
      const exempt = (id: string) =>
        selected.has(id) || id === hovered || (isolation.active && isolation.ids.has(id));

      for (const entry of entries) {
        const s = index.get(entry.id);
        if (!s) continue;
        const cached = resolveOne(entry.id);
        if (!cached) continue;
        const { layer } = cached;
        const fade = explodeFade.factor(entry.id);
        const r =
          leaveOut?.has(entry.id) || (notDrawn.has(entry.id) && !exempt(entry.id))
            ? { ...cached.r, visible: false, pickable: false }
            : fade < 1
              ? {
                  ...cached.r,
                  opacity: cached.r.opacity * fade,
                  visible: cached.r.visible && cached.r.opacity * fade > 0.02,
                  pickable: cached.r.pickable && cached.r.opacity * fade >= 0.25,
                }
              : cached.r;
        entry.object.visible = r.visible;
        entry.pickable = r.pickable;
        const state: MaterialState = r.ghost
          ? "ghost"
          : selected.has(entry.id)
            ? "selected"
            : entry.id === hovered
              ? "hover"
              : r.opacity < 1
                ? "transparent"
                : "opaque";
        // Cut by the cross-section plane (ADR 0035): this structure is in a cut system.
        const clipped = isCutSystem(cut, s.systems);
        // Selected or isolated: natural colours for presets that use a display colour otherwise.
        const focused = selected.has(entry.id) || (isolation.active && isolation.ids.has(entry.id));
        for (const [i, m] of entry.meshes.entries()) {
          if (!(m instanceof Mesh)) continue;
          const base = entry.meshPresets[i]!;
          // Some presets swap to their natural one while focused; that mesh then draws on its own.
          const preset = focused ? materials.naturalPreset(base) : base;
          const material = materials.get(preset, state, { opacity: r.opacity, clipped });
          if (m.material !== material) m.material = material;
          // Batchable states; hovered and selected always draw on their own (ADR 0009).
          const plainKey: BatchKey =
            preset !== base
              ? null
              : state === "opaque"
                ? "opaque"
                : state === "transparent"
                  ? transparentKey(r.opacity)
                  : state === "ghost"
                    ? "ghost"
                    : null;
          const key: BatchKey = plainKey && clipped ? `${plainKey}|c` : plainKey;
          batches.stage(m, key, r.visible);
          // Translucent layers draw deepest system first (ADR 0010). Ghosts too, so only their
          // nearest surface blends and stacked bones don't build up (owner review 2026-12-24).
          const layered = state === "transparent" || state === "ghost";
          m.renderOrder = layered ? layer * 10 + 1 : 0;
          if (layered && r.visible) translucent.set(m, layer);
          else translucent.delete(m);
        }
      }
      batches.commit((preset, key) => {
        const { state, opacity, clipped } = parseBatchKey(key);
        return materials.get(preset, state, { opacity, clipped });
      });
      const layers = new Map<number, Object3D[]>();
      const addTo = (layer: number, o: Object3D) => {
        const list = layers.get(layer);
        if (list) list.push(o);
        else layers.set(layer, [o]);
      };
      for (const [mesh, layer] of translucent) if (!batches.drawnByBatch(mesh)) addTo(layer, mesh);
      for (const b of batches.translucentBatches()) addTo(b.layer, b.object);
      prepass.setLayers(layers);
      invalidate();
    };

    const applyTier = () => {
      const tier = effectiveQuality(useSettingsStore.getState()) === "low" ? "simple" : "rich";
      if (materials.setTier(tier)) apply();
    };
    applyTier();
    apply();
    const full = () => apply();
    const unsubs = [
      useSettingsStore.subscribe(applyTier),
      useSettingsStore.subscribe((st, prev) => {
        if (st.showContext !== prev.showContext) full();
      }),
      useVisibilityStore.subscribe(full),
      // Not on the plane's position: dragging it moves the shared plane, nothing else changes.
      explodeFade.subscribe(() => full()),
      useToolsStore.subscribe((s, p) => {
        if (
          s.xray !== p.xray ||
          s.cut.active !== p.cut.active ||
          s.cut.systems !== p.cut.systems ||
          s.explode.amount > 0 !== p.explode.amount > 0
        )
          full();
      }),
      useSelectionStore.subscribe((s, prev) => {
        if (s.hoveredId !== prev.hoveredId) materials.resetHover(prefersReducedMotion());
        if (s.selectedIds !== prev.selectedIds || s.hoveredId !== prev.hoveredId) {
          // Only the structures that were or are now selected or hovered change style.
          const catalog = useSpeciesStore.getState().catalog;
          if (!catalog) return;
          const index = getCatalogIndex(catalog);
          const touched = new Set<string>();
          for (const ids of [s.selectedIds, prev.selectedIds])
            for (const id of ids) for (const leaf of index.leaves(id)) touched.add(leaf);
          for (const id of [s.hoveredId, prev.hoveredId]) if (id) touched.add(id);
          apply(touched);
        }
      }),
      useSpeciesStore.subscribe((s, prev) => {
        if (s.catalog !== prev.catalog) full();
      }),
      registry.subscribe(full),
    ];
    return () => unsubs.forEach((u) => u());
  }, [registry, materials, batches, prepass, invalidate]);

  // Hover highlight fades in over ~120 ms instead of popping.
  useFrame((_, dt) => {
    if (materials.stepHover(Math.min(dt, 0.05))) invalidate();
  });

  // Level of detail (ADR 0015): re-evaluate only when the camera or the viewport changed.
  const lodState = useMemo(() => ({ key: "" }), []);
  useFrame((state) => {
    const cam = state.camera as PerspectiveCamera;
    const height = state.gl.getDrawingBufferSize(lodVec).y;
    const e = cam.matrixWorld.elements;
    const key = `${height}|${cam.fov}|${e[12]!.toFixed(4)},${e[13]!.toFixed(4)},${e[14]!.toFixed(4)}|${batches.count}`;
    if (key === lodState.key) return;
    lodState.key = key;
    // `?lod=0` turns LOD off, for visual comparison and measurements.
    if (lodDisabled) return;
    const pixelsPerMeterAt1m = height / (2 * Math.tan(MathUtils.degToRad(cam.fov) / 2));
    if (batches.updateLod(cam, pixelsPerMeterAt1m)) invalidate();
  });

  return null;
}
