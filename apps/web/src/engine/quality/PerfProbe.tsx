import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import {
  Vector2,
  type BufferGeometry,
  type Camera,
  type Object3D,
  type Scene,
  type Texture,
  type WebGLRenderer,
} from "three";
import { QUALITY, effectiveQuality, useSettingsStore } from "@/state/settingsStore";
import { percentile, usePerfStore, type PerfStats } from "@/state/perfStore";
import { useEngine } from "../scene/EngineContext";
import { useCameraStore } from "@/state/cameraStore";
import { useMotionStore } from "@/state/motionStore";
import { useSelectionStore } from "@/state/selectionStore";
import { useVisibilityStore } from "@/state/visibilityStore";
import { preuploaded, preuploadStats } from "../batching/GeometryPreupload";

declare global {
  interface Window {
    /**
     * Measurement probe (?perf=1): every structure the pointer ray at (clientX, clientY) hits,
     * nearest first, and what the pick chooses (hover and click must name the nearest visible
     * surface; owner review item 13).
     */
    __zoatomyPickAll?: (
      clientX: number,
      clientY: number,
      /** Only what the pick chooses (fast); `hits` and `all` stay empty. */
      pickOnly?: boolean,
    ) => {
      picked: string | null;
      hits: { id: string; distance: number }[];
      /** Every crossing along the ray, nearest first, with its world point. */
      all: { id: string; distance: number; point: [number, number, number] }[];
    };
    /** Read by the Playwright performance measurement (CLAUDE.md §8.5). */
    __zoatomyPerf?: {
      frames: number[];
      /** Main-thread time per frame: frame callback start to the end of rendering (ms). */
      cpuFrames?: number[];
      /** GPU time per frame from EXT_disjoint_timer_query_webgl2, when available (ms). */
      gpuFrames?: number[];
      stats: PerfStats | null;
      firstFrameAt: number | null;
      /** Click → selection (handler) and click → first frame showing it, in ms (FR-SEL, §8.2). */
      picks?: { id: string; handlerMs: number; raycastMs: number; frameMs: number }[];
      /** When the BVH prebuild last finished (ms since navigation start). */
      bvhReadyAt?: number;
      bvh?: { built: number; errors: number; lastError: string; total: number };
      /** Idle-time geometry pre-upload progress (GeometryPreupload). */
      preupload?: typeof preuploadStats;
      /** Names and cache-key heads of compiled shader programs (for warm-up checks). */
      programs?: () => string[];
      /** GPU memory estimate in MB (§8.2); WebGL doesn't report it. */
      gpuEstimate?: () => GpuEstimate;
    };
  }
}

export interface GpuEstimate {
  geometryMB: number;
  textureMB: number;
  framebufferMB: number;
  totalMB: number;
}

/**
 * GPU memory estimate (CLAUDE.md §8.2):
 * - geometry: vertex and index buffers of everything the camera draws (batches hold all their
 *   instances; individual meshes when drawn on their own or pre-uploaded in idle time), each
 *   buffer counted once;
 * - textures: data textures of batches and the environment map (exact sizes where known);
 * - framebuffers: canvas (4× MSAA colour + depth), post-processing scene buffer (MSAA samples,
 *   half-float colour + depth), two resolved half-float buffers, and the outline buffers.
 */
function estimateGpu(gl: WebGLRenderer, scene: Scene, camera: Camera): GpuEstimate {
  const seen = new Set<BufferGeometry>();
  const textures = new Set<Texture>();
  let geometry = 0;
  scene.traverse((o: Object3D) => {
    const m = o as Object3D & {
      geometry?: BufferGeometry;
      isMesh?: boolean;
      isBatchedMesh?: boolean;
      _matricesTexture?: Texture;
      _indirectTexture?: Texture;
    };
    if (!(m.isMesh || m.isBatchedMesh) || !m.geometry || !o.layers.test(camera.layers)) return;
    if (!seen.has(m.geometry)) {
      seen.add(m.geometry);
      for (const a of Object.values(m.geometry.attributes)) geometry += a.array.byteLength;
      geometry += m.geometry.index?.array.byteLength ?? 0;
    }
    if (m._matricesTexture) textures.add(m._matricesTexture);
    if (m._indirectTexture) textures.add(m._indirectTexture);
  });
  for (const g of preuploaded) {
    if (seen.has(g)) continue;
    seen.add(g);
    for (const a of Object.values(g.attributes)) geometry += a.array.byteLength;
    geometry += g.index?.array.byteLength ?? 0;
  }
  let texture = 0;
  for (const t of textures) {
    const img = t.image as { data?: ArrayBufferView } | undefined;
    texture += img?.data?.byteLength ?? 0;
  }
  if (scene.environment) texture += 256 * 256 * 8 * 6 * 1.5; // PMREM, half float, with mips
  const size = gl.getDrawingBufferSize(new Vector2());
  const px = size.x * size.y;
  const q = QUALITY[effectiveQuality(useSettingsStore.getState())];
  const samples = Math.max(1, q.msaa);
  const perPixel =
    4 * (4 + 4) + // canvas: RGBA8 + depth-stencil, 4× MSAA
    samples * (8 + 4) + // scene buffer: half-float RGBA + depth, per sample
    2 * 8 + // resolved input/output buffers
    2 * 4; // outline mask and edges
  const mb = (b: number) => Math.round((b / 1048576) * 10) / 10;
  return {
    geometryMB: mb(geometry),
    textureMB: mb(texture),
    framebufferMB: mb(px * perPixel),
    totalMB: mb(geometry + texture + px * perPixel),
  };
}

/**
 * Collects frame times and renderer statistics. Runs first in each frame (priority -1000), so it
 * reads the totals of the previous frame (all post-processing passes included) and then resets them.
 */
export function PerfProbe() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const { registry, batches } = useEngine();
  const frames = useRef<number[]>([]);
  const last = useRef<number | null>(null);
  const lastPublish = useRef(0);

  const cpuFrames = useRef<number[]>([]);
  const gpuFrames = useRef<number[]>([]);
  // GPU timer: one query spans a frame (opened at its start, closed at the next frame's start).
  const timer = useRef<{
    gl2: WebGL2RenderingContext;
    ext: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number };
    open: WebGLQuery | null;
    pending: WebGLQuery[];
  } | null>(null);

  useEffect(() => {
    gl.info.autoReset = false;
    const gl2 = gl.getContext() as WebGL2RenderingContext;
    const ext = gl2.getExtension("EXT_disjoint_timer_query_webgl2") as {
      TIME_ELAPSED_EXT: number;
      GPU_DISJOINT_EXT: number;
    } | null;
    timer.current = ext ? { gl2, ext, open: null, pending: [] } : null;
    // Measurement: structures drawn now (visible, pickable), with their screen-space box centre.
    (window as unknown as { __zoatomyDrawn?: () => [string, boolean, number][] }).__zoatomyDrawn =
      () =>
        [...registry.entries()]
          .filter((e) => e.object.visible)
          .map((e) => [e.id, e.pickable, e.box.max.y] as [string, boolean, number]);
    // Measurement: the selection and isolation as the stores hold them (the URL lags behind).
    (window as unknown as { __zoatomyState?: () => unknown }).__zoatomyState = () => ({
      selected: useSelectionStore.getState().selectedIds,
      isolated: useVisibilityStore.getState().isolation.active,
    });
    // What still counts as moving (`data-settled`), for tests that need to know why.
    (window as unknown as { __zoatomyMotion?: () => unknown }).__zoatomyMotion = () =>
      useMotionStore.getState().busy;
    // The camera pose the app last published (what the shared link gets, without its delay).
    (window as unknown as { __zoatomyCamera?: () => unknown }).__zoatomyCamera = () =>
      useCameraStore.getState().pose;
    window.__zoatomyPerf = {
      frames: frames.current,
      cpuFrames: cpuFrames.current,
      gpuFrames: gpuFrames.current,
      stats: null,
      firstFrameAt: null,
      picks: [],
      gpuEstimate: () => estimateGpu(gl, scene, camera),
      preupload: preuploadStats,
      programs: () =>
        (gl.info.programs ?? []).map(
          (p) => `${p.name}|${(p as unknown as { cacheKey: string }).cacheKey}`,
        ),
    };
    return () => {
      gl.info.autoReset = true;
    };
  }, [gl, scene, camera, registry]);

  useFrame(() => {
    const now = performance.now();
    const perf = window.__zoatomyPerf;
    // CPU: this callback runs first; a microtask runs once the whole frame (render included) ends.
    queueMicrotask(() => {
      cpuFrames.current.push(performance.now() - now);
      if (cpuFrames.current.length > 600)
        cpuFrames.current.splice(0, cpuFrames.current.length - 600);
    });
    const t = timer.current;
    if (t) {
      const { gl2, ext } = t;
      if (t.open) {
        gl2.endQuery(ext.TIME_ELAPSED_EXT);
        t.pending.push(t.open);
        t.open = null;
      }
      while (t.pending.length && gl2.getQueryParameter(t.pending[0]!, gl2.QUERY_RESULT_AVAILABLE)) {
        const q = t.pending.shift()!;
        if (!gl2.getParameter(ext.GPU_DISJOINT_EXT))
          gpuFrames.current.push(Number(gl2.getQueryParameter(q, gl2.QUERY_RESULT)) / 1e6);
        gl2.deleteQuery(q);
      }
      if (gpuFrames.current.length > 600)
        gpuFrames.current.splice(0, gpuFrames.current.length - 600);
      if (t.pending.length < 8) {
        t.open = gl2.createQuery();
        if (t.open) gl2.beginQuery(ext.TIME_ELAPSED_EXT, t.open);
      }
    }
    if (perf && perf.firstFrameAt === null && registry.size > 0) perf.firstFrameAt = now;
    // Only consecutive frames count; a gap means the scene was idle (render on demand).
    if (last.current !== null && now - last.current < 250) {
      frames.current.push(now - last.current);
      if (frames.current.length > 600) frames.current.splice(0, frames.current.length - 600);
    }
    last.current = now;
    if (now - lastPublish.current > 250) {
      lastPublish.current = now;
      const recent = frames.current.slice(-120);
      const avg = recent.length ? recent.reduce((a, b) => a + b, 0) / recent.length : 0;
      const stats: PerfStats = {
        fps: avg ? Math.round(1000 / avg) : 0,
        frameMs: Number(avg.toFixed(1)),
        p95Ms: Number(percentile(recent, 95).toFixed(1)),
        calls: gl.info.render.calls,
        triangles: gl.info.render.triangles,
        geometries: gl.info.memory.geometries,
        textures: gl.info.memory.textures,
        programs: gl.info.programs?.length ?? 0,
        dpr: gl.getPixelRatio(),
        structures: registry.size,
        lodActive: batches.lodActiveCount,
      };
      usePerfStore.getState().setStats(stats);
      if (perf) perf.stats = stats;
    }
    gl.info.reset();
  }, -1000);

  return null;
}
