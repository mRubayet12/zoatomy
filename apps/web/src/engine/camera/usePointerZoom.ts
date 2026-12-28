import { useEffect, useMemo, type RefObject } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { CameraControlsImpl } from "@react-three/drei";
import { Raycaster, Vector2, Vector3, type PerspectiveCamera } from "three";
import { prefersReducedMotion } from "@/lib/motion";
import {
  clampScale,
  dist,
  pointAtDepth,
  pullTowardCenter,
  scaleAbout,
  wheelScale,
  type V3,
} from "@/lib/zoomMath";
import { BATCHED_LAYER } from "../batching/BatchSet";
import { firstVisibleHit } from "../clipping/visibleHit";
import { ensureBoundsTrees } from "../picking/bvh";
import { useEngine } from "../scene/EngineContext";
import { fitDistance } from "./views";

/** Nearest the camera comes to the point it zooms toward, as a share of the scene's radius. */
export const MIN_DIST_SHARE = 0.025;
/** Farthest the camera goes from its orbit point, as a share of the scene's radius. */
export const MAX_DIST_SHARE = 12;
/** Time constant of the wheel's smoothing (s). */
const SMOOTH_S = 0.07;

const raycaster = new Raycaster();
raycaster.firstHitOnly = true;
raycaster.layers.enable(BATCHED_LAYER);
const ndc = new Vector2();
const tmp = new Vector3();
const tmpDir = new Vector3();

const arr = (v: Vector3): V3 => [v.x, v.y, v.z];

/**
 * Zoom toward what the pointer is over (owner review 12):
 * - wheel and trackpad (pinch arrives as Ctrl+wheel; Safari's pinch as gesture events): the
 *   point under the pointer stays under it;
 * - two fingers: the point under their midpoint stays under it while they pinch and move (zoom
 *   and pan together); one finger still rotates (camera-controls);
 * - the zoomed point becomes the orbit point, set without moving the view, so rotating turns
 *   around it with no jump (camera-controls' focal offset);
 * - over empty space the point is taken at the orbit point's depth, kept inside the scene's
 *   bounding sphere; zooming out past the framing distance slides back to the whole body.
 * Keyboard `+`/`-` stay with the camera commands (toward the centre).
 */
export function usePointerZoom(
  controls: RefObject<CameraControlsImpl | null>,
  hooks: { cancelTween: () => void },
) {
  const { registry, materials } = useEngine();
  const gl = useThree((s) => s.gl);
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const invalidate = useThree((s) => s.invalidate);
  const pending = useMemo(() => ({ log: 0, point: null as V3 | null }), []);

  const limits = () => {
    const sphere = registry.boundingSphere();
    const r = sphere?.radius ?? 1;
    return {
      center: sphere ? arr(sphere.center) : ([0, 0, 0] as V3),
      radius: r,
      min: r * MIN_DIST_SHARE,
      max: r * MAX_DIST_SHARE,
      home: fitDistance(r, camera.fov, camera.aspect),
    };
  };

  const rayFrom = (clientX: number, clientY: number) => {
    const rect = gl.domElement.getBoundingClientRect();
    ndc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    camera.updateMatrixWorld();
    raycaster.setFromCamera(ndc, camera);
    return raycaster.ray;
  };

  /** The drawn surface under a screen point, else a point at the orbit point's depth. */
  const anchorAt = (clientX: number, clientY: number): V3 | null => {
    const c = controls.current;
    if (!c) return null;
    const ray = rayFrom(clientX, clientY);
    const meshes = registry.pickableMeshes();
    ensureBoundsTrees(meshes, ray);
    const hit = firstVisibleHit(raycaster, meshes, registry, materials.clipPlane);
    if (hit) return arr(hit.point);
    const { center, radius } = limits();
    const p = pointAtDepth(
      arr(ray.origin),
      arr(ray.direction),
      arr(camera.getWorldDirection(tmpDir)),
      arr(c.getTarget(tmp)),
    );
    // Empty space: never anchor outside the scene.
    const d = dist(p, center);
    if (d <= radius) return p;
    const k = radius / d;
    return [
      center[0] + (p[0] - center[0]) * k,
      center[1] + (p[1] - center[1]) * k,
      center[2] + (p[2] - center[2]) * k,
    ];
  };

  /** Puts the camera at `position`, looking along `dir`, orbiting `pivot`: the view itself is exact. */
  const place = (position: V3, dir: V3, pivot: V3) => {
    const c = controls.current;
    if (!c) return;
    const depth = Math.max(
      (pivot[0] - position[0]) * dir[0] +
        (pivot[1] - position[1]) * dir[1] +
        (pivot[2] - position[2]) * dir[2],
      1e-4,
    );
    void c.setFocalOffset(0, 0, 0, false);
    void c.setLookAt(
      ...position,
      position[0] + dir[0] * depth,
      position[1] + dir[1] * depth,
      position[2] + dir[2] * depth,
      false,
    );
    c.update(0);
    // Orbit the zoomed point without moving the view (camera-controls' focal offset).
    c.setOrbitPoint(...pivot);
    c.update(0);
    invalidate();
  };

  /** One zoom step by `s` toward `point` (and an optional sideways move first). Returns the factor used. */
  const step = (s: number, point: V3, shift: V3 = [0, 0, 0]): number => {
    const c = controls.current;
    if (!c) return 1;
    camera.updateMatrixWorld();
    const L = limits();
    const dir = arr(camera.getWorldDirection(tmpDir));
    const from: V3 = [
      camera.position.x + shift[0],
      camera.position.y + shift[1],
      camera.position.z + shift[2],
    ];
    const used = clampScale(s, from, point, point, L.min, L.max);
    let to = scaleAbout(from, point, used);
    let pivot: V3 = point;
    if (used > 1) {
      const pull = pullTowardCenter({
        camera: to,
        viewDir: dir,
        orbit: point,
        center: L.center,
        distBefore: dist(from, point),
        distAfter: dist(to, point),
        homeDist: L.home,
        maxDist: L.max,
      });
      to = [to[0] + pull.shift[0], to[1] + pull.shift[1], to[2] + pull.shift[2]];
      pivot = pull.orbit;
    }
    place(to, dir, pivot);
    return used;
  };

  // Wheel, trackpad and Safari's pinch.
  useEffect(() => {
    const el = gl.domElement;
    const c = controls.current;
    if (c) {
      c.mouseButtons.wheel = CameraControlsImpl.ACTION.NONE;
      c.touches.two = CameraControlsImpl.ACTION.NONE;
    }
    let gesture: { scale: number; point: V3 } | null = null;
    const touches = new Map<number, { x: number; y: number }>();
    let pinch: { mid: [number, number]; span: number; point: V3 } | null = null;

    // A scripted camera move gives way to the user's zoom (FR-CAM-07).
    const begin = () => hooks.cancelTween();

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      // Safari sends its pinch as gesture events; don't count it twice.
      if (gesture && e.ctrlKey) return;
      const point = anchorAt(e.clientX, e.clientY);
      if (!point) return;
      begin();
      pending.point = point;
      pending.log += Math.log(wheelScale(e.deltaY, e.deltaMode, e.ctrlKey));
      invalidate();
    };

    type GestureLike = UIEvent & { scale: number; clientX: number; clientY: number };
    const onGestureStart = (e: Event) => {
      if (touches.size) return; // iOS: fingers are handled as pointers below
      e.preventDefault();
      const g = e as GestureLike;
      const point = anchorAt(g.clientX, g.clientY);
      if (!point) return;
      begin();
      gesture = { scale: g.scale || 1, point };
    };
    const onGestureChange = (e: Event) => {
      if (!gesture || touches.size) return;
      e.preventDefault();
      const g = e as GestureLike;
      if (g.scale > 0) step(gesture.scale / g.scale, gesture.point);
      gesture.scale = g.scale || gesture.scale;
    };
    const onGestureEnd = (e: Event) => {
      if (!gesture) return;
      e.preventDefault();
      gesture = null;
    };

    // Two fingers: pan and pinch together around the point under their midpoint.
    const midSpan = () => {
      const [a, b] = [...touches.values()];
      if (!a || !b) return null;
      return {
        mid: [(a.x + b.x) / 2, (a.y + b.y) / 2] as [number, number],
        span: Math.hypot(a.x - b.x, a.y - b.y),
      };
    };
    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType !== "touch") return;
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touches.size === 2) {
        const ms = midSpan();
        const point = ms && anchorAt(ms.mid[0], ms.mid[1]);
        if (ms && point) {
          begin();
          pending.log = 0;
          pinch = { ...ms, point };
        }
      } else pinch = null;
    };
    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType !== "touch" || !touches.has(e.pointerId)) return;
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (!pinch || touches.size !== 2) return;
      const ms = midSpan();
      if (!ms || ms.span < 1) return;
      // Pan: the anchor goes under the new midpoint (on the ray through it, at its own depth).
      const ray = rayFrom(ms.mid[0], ms.mid[1]);
      const onRay = pointAtDepth(
        arr(ray.origin),
        arr(ray.direction),
        arr(camera.getWorldDirection(tmpDir)),
        pinch.point,
      );
      const shift: V3 = [
        pinch.point[0] - onRay[0],
        pinch.point[1] - onRay[1],
        pinch.point[2] - onRay[2],
      ];
      // Pinch: fingers apart zooms in.
      step(pinch.span / ms.span, pinch.point, shift);
      pinch.mid = ms.mid;
      pinch.span = ms.span;
    };
    const onPointerUp = (e: PointerEvent) => {
      if (!touches.delete(e.pointerId)) return;
      pinch = null;
    };

    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("gesturestart", onGestureStart);
    el.addEventListener("gesturechange", onGestureChange);
    el.addEventListener("gestureend", onGestureEnd);
    el.addEventListener("pointerdown", onPointerDown);
    el.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
    return () => {
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("gesturestart", onGestureStart);
      el.removeEventListener("gesturechange", onGestureChange);
      el.removeEventListener("gestureend", onGestureEnd);
      el.removeEventListener("pointerdown", onPointerDown);
      el.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gl, camera, registry, materials]);

  // The wheel's zoom, smoothed over a few frames (all at once with reduced motion).
  useFrame((_, dt) => {
    if (!pending.log || !pending.point) return;
    const k = prefersReducedMotion() ? 1 : 1 - Math.exp(-Math.min(dt, 0.1) / SMOOTH_S);
    const part = Math.abs(pending.log) < 1e-3 ? pending.log : pending.log * k;
    const used = step(Math.exp(part), pending.point);
    pending.log = Math.abs(Math.log(used) - part) > 1e-9 ? 0 : pending.log - part;
    if (pending.log) invalidate();
  });

  return useMemo(
    () => ({
      /** A wheel zoom is still being applied. */
      zooming: () => pending.log !== 0,
      /** Drop any zoom still to apply (other input or a camera command takes over). */
      stop: () => {
        pending.log = 0;
      },
    }),
    [pending],
  );
}
