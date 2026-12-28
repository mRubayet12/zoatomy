import { useEffect } from "react";
import { useThree } from "@react-three/fiber";
import { Raycaster, Vector2, type Intersection } from "three";
import { acceleratedRaycast } from "three-mesh-bvh";
import { interaction } from "@/lib/motion";
import { useCameraStore } from "@/state/cameraStore";
import { useSelectionStore } from "@/state/selectionStore";
import { useSpeciesStore } from "@/state/speciesStore";
import { getCatalogIndex } from "@/data/catalogIndex";
import { BATCHED_LAYER } from "../batching/BatchSet";
import { firstVisibleHit } from "../clipping/visibleHit";
import { useEngine } from "../scene/EngineContext";
import { bvhStats, ensureBoundsTrees, hasPickBvh, prebuildBoundsTrees } from "./bvh";

// Measurement flags, read once at startup (the URL sync rewrites the query string later).
const startupParams =
  typeof location !== "undefined" ? new URLSearchParams(location.search) : new URLSearchParams();
const raycaster = new Raycaster();
raycaster.firstHitOnly = true;
// Batched meshes sit on their own layer (not drawn by the camera) but must stay pickable.
raycaster.layers.enable(BATCHED_LAYER);
const ndc = new Vector2();

/**
 * Click-to-select, double-click-to-focus and hover (FR-SEL-01, -02, -05, FR-CAM-06).
 * A drag never counts as a click (≤ 4 px and ≤ 250 ms). Hover raycasts at most once per animation
 * frame, only for mouse/pen, only when the pointer moved, and never while a button is held.
 */
export function Picking() {
  const { registry, materials } = useEngine();
  const gl = useThree((s) => s.gl);
  const camera = useThree((s) => s.camera);

  // Prebuild BVHs in a worker as chunks load, so picking never waits on a build (§8.2 pick latency).
  useEffect(() => {
    let stopped = false;
    let running = false;
    let again = false;
    const run = async () => {
      if (running) {
        again = true;
        return;
      }
      running = true;
      do {
        again = false;
        const meshes = [...registry.entries()].flatMap((e) => e.meshes);
        await prebuildBoundsTrees(meshes, () => stopped);
      } while (again && !stopped);
      running = false;
      // For measurements: when every loaded mesh has its BVH (ms since navigation start).
      // Only once something is loaded and every loaded mesh has its picking BVH.
      const perf = window.__zoatomyPerf;
      const loaded = [...registry.entries()].flatMap((e) => e.meshes);
      if (perf && !stopped && loaded.length && loaded.every((m) => hasPickBvh(m.geometry))) {
        perf.bvhReadyAt = performance.now();
        perf.bvh = { ...bvhStats, total: loaded.length };
      }
    };
    void run();
    const unsub = registry.subscribe(() => void run());
    return () => {
      stopped = true;
      unsub();
    };
  }, [registry]);

  useEffect(() => {
    const el = gl.domElement;
    let down: { x: number; y: number; t: number; id: number } | null = null;
    let hoverEvent: PointerEvent | null = null;
    let hoverRaf = 0;

    const pick = (clientX: number, clientY: number): string | null => {
      const rect = el.getBoundingClientRect();
      ndc.set(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -((clientY - rect.top) / rect.height) * 2 + 1,
      );
      raycaster.setFromCamera(ndc, camera);
      const meshes = registry.pickableMeshes();
      ensureBoundsTrees(meshes, raycaster.ray);
      const hit = firstVisibleHit(raycaster, meshes, registry, materials.clipPlane);
      return hit ? (registry.idForObject(hit.object) ?? null) : null;
    };

    // Measurement probe (?perf=1): every structure along the ray, nearest first, and what the pick
    // chooses; used to check that hover, label and selection name the surface under the cursor.
    if (startupParams.get("perf") === "1") {
      const all = new Raycaster();
      all.layers.enable(BATCHED_LAYER);
      window.__zoatomyPickAll = (clientX, clientY, pickOnly) => {
        if (pickOnly) return { picked: pick(clientX, clientY), hits: [], all: [] };
        const rect = el.getBoundingClientRect();
        all.setFromCamera(
          new Vector2(
            ((clientX - rect.left) / rect.width) * 2 - 1,
            -((clientY - rect.top) / rect.height) * 2 + 1,
          ),
          camera,
        );
        // Reference: plain three.js raycasts on each mesh's own geometry (no BVH), independent of
        // the picking path under test.
        const ref: Intersection[] = [];
        for (const m of registry.pickableMeshes())
          if (m.layers.test(all.layers)) acceleratedRaycast.call(m, all, ref);
        ref.sort((a, b) => a.distance - b.distance);
        const all3 = ref.map((h) => ({
          id: registry.idForObject(h.object) ?? "?",
          distance: h.distance,
          point: [h.point.x, h.point.y, h.point.z] as [number, number, number],
        }));
        const hits = all3.filter((h, i, a) => a.findIndex((x) => x.id === h.id) === i).slice(0, 8);
        return { picked: pick(clientX, clientY), hits, all: all3 };
      };
    }

    const setHover = (id: string | null) => {
      const sel = useSelectionStore.getState();
      if (sel.hoveredId !== id) sel.setHovered(id);
      el.style.cursor = id ? "pointer" : "";
    };

    // Alt+click selects the structure's parent group once (FR-SEL-12).
    const parentOf = (id: string): string => {
      const catalog = useSpeciesStore.getState().catalog;
      if (!catalog) return id;
      const index = getCatalogIndex(catalog);
      const p = index.get(id)?.parents[0]?.parent;
      return p ?? id;
    };
    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      // Event timestamps, not handler time: a slow frame between down and up must not turn a click into a drag.
      down = { x: e.clientX, y: e.clientY, t: e.timeStamp, id: e.pointerId };
    };
    const onUp = (e: PointerEvent) => {
      if (!down || e.pointerId !== down.id) return;
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      const elapsed = e.timeStamp - down.t;
      down = null;
      if (moved > interaction.clickMaxMovePx || elapsed > interaction.clickMaxMs) return;
      const tPick = performance.now();
      const id = pick(e.clientX, e.clientY);
      const raycastMs = performance.now() - tPick;
      const sel = useSelectionStore.getState();
      if (id && (e.ctrlKey || e.metaKey)) sel.toggle(id);
      else if (id && e.altKey) sel.select([parentOf(id)]);
      else if (id) sel.select([id]);
      else if (!e.ctrlKey && !e.metaKey) sel.clear();
      // Pick latency (§8.2): event → selection, and event → the frame that shows it (2nd rAF).
      const picks = window.__zoatomyPerf?.picks;
      if (picks && id) {
        const handlerMs = performance.now() - e.timeStamp;
        requestAnimationFrame(() =>
          requestAnimationFrame(() =>
            picks.push({ id, handlerMs, raycastMs, frameMs: performance.now() - e.timeStamp }),
          ),
        );
      }
    };
    const onDouble = (e: MouseEvent) => {
      const id = pick(e.clientX, e.clientY);
      if (!id) return;
      useSelectionStore.getState().select([id]);
      useCameraStore.getState().request({ type: "focus", ids: [id] });
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === "touch") return; // no hover state on touch (FR-SEL-02)
      if (e.buttons !== 0) {
        setHover(null);
        return;
      }
      hoverEvent = e;
      if (hoverRaf) return;
      hoverRaf = requestAnimationFrame(() => {
        hoverRaf = 0;
        if (hoverEvent) setHover(pick(hoverEvent.clientX, hoverEvent.clientY));
      });
    };
    const onLeave = () => setHover(null);

    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("dblclick", onDouble);
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerleave", onLeave);
    return () => {
      cancelAnimationFrame(hoverRaf);
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("dblclick", onDouble);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerleave", onLeave);
    };
  }, [gl, camera, registry, materials.clipPlane]);

  return null;
}
