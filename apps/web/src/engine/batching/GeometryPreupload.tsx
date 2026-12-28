import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import {
  type BufferGeometry,
  type Material,
  Mesh,
  MeshBasicMaterial,
  OrthographicCamera,
  Scene,
  WebGLRenderTarget,
} from "three";
import { effectiveQuality, useSettingsStore } from "@/state/settingsStore";
import { useEngine } from "../scene/EngineContext";

/** Geometries already on the GPU through this module (for the GPU memory estimate). */
export const preuploaded = new Set<BufferGeometry>();

/** Stats for the `?perf=1` probe. */
export const preuploadStats = { done: 0, total: 0, warmed: 0, finishedAt: 0 };

/** Material variants drawn on their own when a structure is hovered or selected (ADR 0009). */
const STANDALONE_STATES = ["hover", "selected"] as const;
/** Warm-up draws per idle frame (each may create a GPU pipeline). */
const WARM_PER_FRAME = 4;

/** Wait this long after the last chunk arrives before starting (startup is never slowed). */
const START_DELAY_MS = 1500;
/** No upload within this long of a rendered frame: the camera or an animation is moving. */
const QUIET_MS = 150;
/** Stop a slice when less idle time than this is left. */
const MIN_IDLE_MS = 4;

type IdleDeadline = { timeRemaining: () => number };
const requestIdle: (cb: (d: IdleDeadline) => void) => number =
  typeof window !== "undefined" && "requestIdleCallback" in window
    ? (cb) => window.requestIdleCallback(cb, { timeout: 2000 })
    : (cb) => window.setTimeout(() => cb({ timeRemaining: () => 12 }), 50);
const cancelIdle: (h: number) => void =
  typeof window !== "undefined" && "cancelIdleCallback" in window
    ? (h) => window.cancelIdleCallback(h)
    : (h) => window.clearTimeout(h);

/**
 * Vertex layout of a geometry: attribute names, sizes and component types. The GPU driver builds a
 * pipeline per program and layout, on the first draw that uses the pair.
 */
export function layoutKey(g: BufferGeometry): string {
  return Object.entries(g.attributes)
    .map(([n, a]) => `${n}:${a.itemSize}:${a.array.constructor.name}:${a.normalized ? 1 : 0}`)
    .sort()
    .join(",");
}

const bytesOf = (g: BufferGeometry) =>
  Object.values(g.attributes).reduce((n, a) => n + a.array.byteLength, 0) +
  (g.index?.array.byteLength ?? 0);

/**
 * Idle-time preparation for the first hover or selection of each structure (owner decision,
 * phase-3 review; ADR 0019). Runs only while the scene is idle, a few milliseconds at a time,
 * starting 1.5 s after the last chunk arrived, so startup isn't slower.
 *
 * 1. Geometry pre-upload: a batched structure is drawn from the batch's shared buffers; when it is
 *    first hovered or selected it draws on its own, and its own vertex and index buffers would be
 *    uploaded in that frame. Each geometry is drawn once, with its own selected material (so every
 *    attribute it reads is bound), into a 1×1 target, largest first.
 * 2. Material warm-up: each preset's hover and selected variants are drawn once in a real frame on
 *    a zero-scale copy of one of its meshes per vertex layout (no pixels), once the environment
 *    map is in, so the programs are the exact variants a real selection uses.
 *
 * The outline's own warm-up is in PostFx. Costs about 100 MB of GPU memory with all systems.
 */
export function GeometryPreupload() {
  const { registry, batches, materials } = useEngine();
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const invalidate = useThree((s) => s.invalidate);
  const lastFrame = useRef(0);
  // Warm-up proxies in the scene for exactly one rendered frame.
  const warming = useRef<{ group: Mesh[]; drawn: boolean; done: () => void } | null>(null);
  useFrame((state) => {
    lastFrame.current = performance.now();
    const w = warming.current;
    if (!w) return;
    if (!w.drawn) {
      w.drawn = true; // drawn in this frame's render; removed at the start of the next one
      state.invalidate();
      return;
    }
    for (const m of w.group) m.removeFromParent();
    warming.current = null;
    w.done();
  }, -500);

  useEffect(() => {
    const target = new WebGLRenderTarget(1, 1, { depthBuffer: false });
    const material = new MeshBasicMaterial();
    const proxy = new Mesh<BufferGeometry, Material>(undefined, material);
    proxy.frustumCulled = false;
    const uploadScene = new Scene();
    uploadScene.add(proxy);
    const camera = new OrthographicCamera();
    let pointerDown = false;
    const onDown = () => (pointerDown = true);
    const onUp = () => (pointerDown = false);
    gl.domElement.addEventListener("pointerdown", onDown);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);

    let queue: { geometry: BufferGeometry; preset: string }[] = [];
    let warmQueue: { geometry: BufferGeometry; preset: string; key: string }[] = [];
    let envWaits = 0;
    const warmedKeys = new Set<string>();
    let idle = 0;
    let timer = 0;

    const refill = () => {
      const pending = new Map<BufferGeometry, string>();
      for (const e of registry.entries())
        e.meshes.forEach((m, i) => {
          if (batches.isBatched(m) && !preuploaded.has(m.geometry))
            pending.set(m.geometry, e.meshPresets[i]!);
        });
      queue = [...pending.entries()]
        .map(([geometry, preset]) => ({ geometry, preset }))
        .sort((a, b) => bytesOf(b.geometry) - bytesOf(a.geometry));
      preuploadStats.total = preuploaded.size + queue.length;
      // One representative mesh per preset and vertex layout not warmed yet.
      const reps = new Map<string, { geometry: BufferGeometry; preset: string; key: string }>();
      for (const e of registry.entries())
        e.meshes.forEach((m, i) => {
          const preset = e.meshPresets[i]!;
          // Material identity changes with the quality tier, so a tier switch warms again.
          const mats = STANDALONE_STATES.map((st) => materials.get(preset, st).uuid).join(",");
          // The environment map changes the program too (it loads after the first chunk).
          const env = scene.environment?.uuid ?? "none";
          const key = `${mats}|${env}|${layoutKey(m.geometry)}`;
          if (!warmedKeys.has(key) && !reps.has(key))
            reps.set(key, { geometry: m.geometry, preset, key });
        });
      warmQueue = [...reps.values()];
    };

    const warmNext = () => {
      const group: Mesh[] = [];
      for (const r of warmQueue.splice(0, WARM_PER_FRAME)) {
        warmedKeys.add(r.key);
        for (const state of STANDALONE_STATES) {
          const m = new Mesh(r.geometry, materials.get(r.preset, state));
          m.scale.setScalar(0);
          m.frustumCulled = false;
          group.push(m);
          scene.add(m);
        }
      }
      preuploadStats.warmed += group.length;
      warming.current = {
        group,
        drawn: false,
        done: () => {
          idle = requestIdle(slice);
        },
      };
      invalidate();
    };

    const upload = (g: BufferGeometry, preset: string) => {
      // Keep the frame statistics clean: this draw isn't part of any frame.
      const info = gl.info.render;
      const saved = { ...info };
      const prevTarget = gl.getRenderTarget();
      proxy.geometry = g;
      // The structure's own selected material, so every attribute it reads is bound once: the
      // graphics layer converts packed vertex formats (quantized normals) on first use.
      proxy.material = materials.get(preset, "selected");
      gl.setRenderTarget(target);
      gl.render(uploadScene, camera);
      gl.setRenderTarget(prevTarget);
      Object.assign(info, saved);
      preuploaded.add(g);
      preuploadStats.done = preuploaded.size;
    };

    const slice = (deadline: IdleDeadline) => {
      idle = 0;
      const busy = pointerDown || performance.now() - lastFrame.current < QUIET_MS;
      if (!busy) {
        while (queue.length && deadline.timeRemaining() > MIN_IDLE_MS) {
          const q = queue.shift()!;
          if (!preuploaded.has(q.geometry)) upload(q.geometry, q.preset);
        }
        // Geometry first; then one warm-up frame at a time (the frame ends the slice), once the
        // environment map is in (programs compiled without it would be the wrong variants).
        // (Gives up waiting after ~20 s, e.g. a scene without an environment map.)
        if (!queue.length && warmQueue.length && !scene.environment && envWaits++ < 10) {
          window.clearTimeout(timer);
          timer = window.setTimeout(schedule, 500);
          return;
        }
        if (!queue.length && warmQueue.length) {
          warmNext();
          return;
        }
      }
      if (queue.length || warmQueue.length) idle = requestIdle(slice);
      else if (!preuploadStats.finishedAt) preuploadStats.finishedAt = performance.now();
    };

    const schedule = () => {
      window.clearTimeout(timer);
      if (idle) cancelIdle(idle);
      idle = 0;
      timer = window.setTimeout(() => {
        if (warming.current) return schedule(); // a warm-up frame is in flight
        refill();
        if (queue.length || warmQueue.length) {
          preuploadStats.finishedAt = 0;
          idle = requestIdle(slice);
        }
      }, START_DELAY_MS);
    };
    schedule();
    const unsubs = [
      registry.subscribe(schedule),
      // Tier changes (user setting or adaptive downgrade) create new material variants.
      useSettingsStore.subscribe((st, prev) => {
        if (effectiveQuality(st) !== effectiveQuality(prev)) schedule();
      }),
    ];

    return () => {
      for (const m of warming.current?.group ?? []) m.removeFromParent();
      warming.current = null;
      unsubs.forEach((u) => u());
      window.clearTimeout(timer);
      if (idle) cancelIdle(idle);
      gl.domElement.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      target.dispose();
      material.dispose();
    };
  }, [gl, scene, invalidate, registry, batches, materials]);

  return null;
}
