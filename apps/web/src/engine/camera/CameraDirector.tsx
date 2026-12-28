import { useCallback, useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { CameraControls, CameraControlsImpl } from "@react-three/drei";
import { Vector3, type PerspectiveCamera } from "three";
import { getCatalogIndex } from "@/data/catalogIndex";
import { useMotionStore } from "@/state/motionStore";
import { useCameraStore, type CameraCommand } from "@/state/cameraStore";
import { summarizeLoading, useLoadingStore } from "@/state/loadingStore";
import { useSpeciesStore } from "@/state/speciesStore";
import { useUiStore } from "@/state/uiStore";
import { prefersReducedMotion } from "@/lib/motion";
import { useEngine } from "../scene/EngineContext";
import { MAX_DIST_SHARE, MIN_DIST_SHARE, usePointerZoom } from "./usePointerZoom";
import {
  fitBoxDistance,
  fitPoints,
  fitDistance,
  regionSphere,
  transitionMs,
  viewPose,
  type Pose,
} from "./views";

interface Tween {
  from: Pose;
  to: Pose;
  start: number;
  duration: number;
}

const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const tmpA = new Vector3();
const tmpB = new Vector3();

/**
 * Receives camera commands from the store and carries them out (CLAUDE.md §4.5).
 * Orbit/pan/zoom come from camera-controls; view changes and focus use an eased tween
 * (FR-CAM-07) that any user input cancels immediately.
 */
export function CameraDirector() {
  const controls = useRef<CameraControlsImpl>(null);
  const tween = useRef<Tween | null>(null);
  const framed = useRef(false);
  const publishPoseRef = useRef<() => void>(() => {});
  const { registry } = useEngine();
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const invalidate = useThree((s) => s.invalidate);

  const sceneRadius = () => registry.boundingSphere()?.radius ?? 1;

  // Wheel, trackpad and two-finger zoom toward the pointer (owner review 12).
  const zoom = usePointerZoom(controls, {
    cancelTween: () => {
      tween.current = null;
    },
  });

  /**
   * After a pointer zoom the camera orbits the zoomed point through a focal offset. Scripted moves
   * and the shared pose work without one: turn it into the same view with the orbit point on the
   * view axis (at the same depth), so nothing on screen changes.
   */
  const normalize = useCallback(() => {
    const c = controls.current;
    if (!c) return;
    zoom.stop();
    if (c.getFocalOffset(tmpA).lengthSq() < 1e-12) return;
    c.update(0);
    camera.updateMatrixWorld();
    const pos = camera.position.clone();
    const dir = camera.getWorldDirection(new Vector3());
    const depth = Math.max(c.getTarget(tmpB).sub(pos).dot(dir), 1e-4);
    void c.setFocalOffset(0, 0, 0, false);
    void c.setLookAt(
      pos.x,
      pos.y,
      pos.z,
      pos.x + dir.x * depth,
      pos.y + dir.y * depth,
      pos.z + dir.z * depth,
      false,
    );
  }, [camera, zoom]);

  const moveTo = useCallback(
    (to: Pose, instant = false) => {
      const c = controls.current;
      if (!c) return;
      normalize();
      useMotionStore.getState().setBusy("camera", true);
      if (instant || prefersReducedMotion()) {
        tween.current = null;
        void c.setLookAt(...to.position, ...to.target, false).then(() => publishPoseRef.current());
        invalidate();
        return;
      }
      const from: Pose = {
        position: c.getPosition(tmpA).toArray(),
        target: c.getTarget(tmpB).toArray(),
      };
      const travel =
        tmpA.distanceTo(new Vector3(...to.position)) + tmpB.distanceTo(new Vector3(...to.target));
      tween.current = {
        from,
        to,
        start: performance.now(),
        duration: transitionMs(travel, sceneRadius()),
      };
      invalidate();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [invalidate, registry],
  );

  const viewCommandPose = useCallback(
    (viewId: string | null): Pose | null => {
      const catalog = useSpeciesStore.getState().catalog;
      const sphere = registry.boundingSphere();
      if (!catalog || !sphere) return null;
      const view =
        catalog.manifest.views.find((v) => v.id === viewId) ??
        catalog.manifest.views.find((v) => v.id === catalog.manifest.defaultView);
      if (!view) return null;
      // Phones held upright: fit the box as seen from the view, so a standing body fills the
      // height instead of shrinking to fit its sphere in the narrow width (owner review item 15).
      // Desktop and tablet keep the sphere fit, even when their viewport is taller than wide.
      const phone = useUiStore.getState().layout === "phone" && camera.aspect < 1;
      const box = phone ? registry.boundingBox() : null;
      const distance = box
        ? fitBoxDistance(
            { min: box.min.toArray(), max: box.max.toArray() },
            view.direction,
            view.up,
            camera.fov,
            camera.aspect,
          )
        : fitDistance(sphere.radius, camera.fov, camera.aspect);
      return viewPose(view, sphere.center.toArray(), distance);
    },
    [registry, camera],
  );

  const run = useCallback(
    (cmd: CameraCommand) => {
      const c = controls.current;
      if (!c) return;
      // Orbit and pan keep the orbit point a pointer zoom chose; the rest start from a plain pose
      // (keyboard + and - zoom toward the centre).
      if (cmd.type === "orbit" || cmd.type === "pan") zoom.stop();
      else normalize();
      if (cmd.type === "orbit") {
        tween.current = null;
        useMotionStore.getState().setBusy("camera", true);
        void c
          .rotate(
            (cmd.azimuthDeg * Math.PI) / 180,
            (cmd.polarDeg * Math.PI) / 180,
            !prefersReducedMotion(),
          )
          .then(() => publishPoseRef.current());
        return invalidate();
      }
      if (cmd.type === "pan") {
        tween.current = null;
        useMotionStore.getState().setBusy("camera", true);
        const d = c.distance;
        void c
          .truck(cmd.x * d, cmd.y * d, !prefersReducedMotion())
          .then(() => publishPoseRef.current());
        return invalidate();
      }
      if (cmd.type === "zoom") {
        tween.current = null;
        useMotionStore.getState().setBusy("camera", true);
        void c
          .dolly(c.distance * (1 - 1 / cmd.factor), !prefersReducedMotion())
          .then(() => publishPoseRef.current());
        return invalidate();
      }
      if (cmd.type === "pose") {
        moveTo(cmd.pose);
        return;
      }
      if (cmd.type === "fit") {
        // The visible part beside a left panel and above a bottom panel: fit into it, then aim so
        // the box sits in the middle of that part.
        const inset = Math.min(Math.max(cmd.insetBottom ?? 0, 0), 0.7);
        const insetL = Math.min(Math.max(cmd.insetLeft ?? 0, 0), 0.5);
        const vis = 1 - inset;
        const visW = 1 - insetL;
        const fovVis =
          (2 * Math.atan(Math.tan((camera.fov * Math.PI) / 360) * vis) * 180) / Math.PI;
        const tight = cmd.points
          ? fitPoints(cmd.points, cmd.direction, cmd.up, fovVis, (camera.aspect * visW) / vis)
          : null;
        const d =
          tight?.distance ??
          fitBoxDistance(cmd.box, cmd.direction, cmd.up, fovVis, (camera.aspect * visW) / vis);
        const center =
          tight?.center ?? [0, 1, 2].map((i) => (cmd.box.min[i]! + cmd.box.max[i]!) / 2);
        const dir = new Vector3(...cmd.direction).normalize();
        const right = new Vector3(...cmd.up).cross(dir).normalize();
        const up = dir.clone().cross(right).normalize();
        const half = d * Math.tan((camera.fov * Math.PI) / 360);
        const target = new Vector3(...center)
          .addScaledVector(up, -half * inset)
          .addScaledVector(right, -half * camera.aspect * insetL);
        moveTo({
          target: target.toArray(),
          position: target.clone().addScaledVector(dir, d).toArray(),
        });
        return;
      }
      if (cmd.type === "view" || cmd.type === "reset") {
        const pose = viewCommandPose(cmd.type === "view" ? cmd.viewId : null);
        if (pose) moveTo(pose);
        return;
      }
      // Focus: keep the viewing direction, frame the selection's bounding sphere (FR-CAM-06).
      const catalog = useSpeciesStore.getState().catalog;
      if (!catalog) return;
      const index = getCatalogIndex(catalog);
      // Regions (a named part of a mesh) frame their own sphere; everything else its meshes.
      const regions = cmd.ids.map((id) => index.get(id)?.region);
      const sphere = regions.every((r) => r !== undefined)
        ? regionSphere(regions.map((r) => r!))
        : registry.boundingSphere(cmd.ids.flatMap((id) => index.leaves(id)));
      if (!sphere) return;
      const pos = c.getPosition(tmpA);
      const dir = pos.sub(c.getTarget(tmpB)).normalize();
      const d = fitDistance(sphere.radius, camera.fov, camera.aspect);
      const center = sphere.center;
      moveTo({
        target: center.toArray(),
        position: [center.x + dir.x * d, center.y + dir.y * d, center.z + dir.z * d],
      });
    },
    [registry, camera, moveTo, viewCommandPose, invalidate, normalize, zoom],
  );

  // Carry out commands from the store.
  useEffect(
    () =>
      useCameraStore.subscribe((s, prev) => {
        if (s.command && s.command !== prev.command) run(s.command);
      }),
    [run],
  );

  // Publish orientation every update (view cube) and the pose when motion stops (URL state).
  const publishPose = useCallback(() => {
    const c = controls.current;
    if (!c) return;
    const r = (v: number) => Math.round(v * 1000) / 1000;
    let p = c.getPosition(tmpA).toArray().map(r) as [number, number, number];
    let t = c.getTarget(tmpB).toArray().map(r) as [number, number, number];
    if (c.getFocalOffset(tmpA).lengthSq() > 1e-12) {
      // Orbiting a zoomed point: share the view itself (the orbit point on the view axis).
      camera.updateMatrixWorld();
      const dir = camera.getWorldDirection(new Vector3());
      const depth = Math.max(c.getTarget(tmpB).sub(camera.position).dot(dir), 1e-4);
      p = camera.position.toArray().map(r) as [number, number, number];
      t = camera.position.clone().addScaledVector(dir, depth).toArray().map(r) as [
        number,
        number,
        number,
      ];
    }
    useCameraStore.getState().setPose({ position: p, target: t });
  }, [camera]);
  publishPoseRef.current = publishPose;
  // When structures load: set distance limits. Frame the default view once, after the initial
  // chunk loads have settled, so the first view is centered on everything that loaded. Later
  // loads (e.g. turning on another system) never move the camera (FR-SYS-03).
  useEffect(() => {
    const onChange = () => {
      const c = controls.current;
      const sphere = registry.boundingSphere();
      if (!c) return;
      if (!sphere) {
        framed.current = false;
        return;
      }
      // Close enough for a finger bone or the eye; the pointer zoom keeps its own limits to the
      // point it zooms toward (owner review 12).
      c.minDistance = sphere.radius * MIN_DIST_SHARE;
      c.maxDistance = sphere.radius * MAX_DIST_SHARE * 1.25;
      if (!framed.current && !summarizeLoading(useLoadingStore.getState().chunks).loading) {
        framed.current = true;
        // A deep-linked camera pose wins over the default view (§4.6).
        const pose = useCameraStore.getState().initialPose ?? viewCommandPose(null);
        if (pose) moveTo(pose, true);
        publishPose();
      }
    };
    onChange();
    const unsubs = [registry.subscribe(onChange), useLoadingStore.subscribe(onChange)];
    return () => unsubs.forEach((u) => u());
  }, [registry, moveTo, viewCommandPose, publishPose]);

  // Publish orientation every update (view cube) and the pose when motion stops (URL state).
  useEffect(() => {
    const c = controls.current;
    if (!c) return;
    const onUpdate = () => {
      const q = camera.quaternion;
      useCameraStore.getState().setOrientation([q.x, q.y, q.z, q.w]);
    };
    onUpdate();
    // Moving or still, for `data-settled` (owner review 12): awake from the first update of a
    // move until it rests or stops; a scripted move (tween) counts until it ends.
    const wake = () => useMotionStore.getState().setBusy("camera", true);
    const still = () => {
      if (!tween.current && !zoom.zooming()) useMotionStore.getState().setBusy("camera", false);
    };
    c.addEventListener("update", onUpdate);
    c.addEventListener("rest", publishPose);
    c.addEventListener("wake", wake);
    c.addEventListener("rest", still);
    c.addEventListener("sleep", still);
    // A pointer zoom places the camera directly, so it stops without a "rest": publish then too,
    // but only once the first view is framed (the camera also sleeps at start-up, before it).
    const publishIfFramed = () => {
      if (framed.current) publishPose();
    };
    c.addEventListener("sleep", publishIfFramed);
    return () => {
      c.removeEventListener("sleep", publishIfFramed);
      c.removeEventListener("update", onUpdate);
      c.removeEventListener("rest", publishPose);
      c.removeEventListener("wake", wake);
      c.removeEventListener("rest", still);
      c.removeEventListener("sleep", still);
    };
  }, [camera, publishPose, zoom]);

  // Shift + left-drag pans (CLAUDE.md §3.3).
  useEffect(() => {
    const set = (e: KeyboardEvent) => {
      const c = controls.current;
      if (!c) return;
      c.mouseButtons.left = e.shiftKey
        ? CameraControlsImpl.ACTION.TRUCK
        : CameraControlsImpl.ACTION.ROTATE;
    };
    window.addEventListener("keydown", set);
    window.addEventListener("keyup", set);
    return () => {
      window.removeEventListener("keydown", set);
      window.removeEventListener("keyup", set);
    };
  }, []);

  useFrame(() => {
    const tw = tween.current;
    const c = controls.current;
    if (!tw || !c) return;
    const k = Math.min(1, (performance.now() - tw.start) / tw.duration);
    c.lerpLookAt(
      ...tw.from.position,
      ...tw.from.target,
      ...tw.to.position,
      ...tw.to.target,
      easeInOutCubic(k),
      false,
    );
    c.update(0);
    if (k >= 1) {
      tween.current = null;
      publishPose();
      useMotionStore.getState().setBusy("camera", false);
    } else invalidate();
  });

  return (
    <CameraControls
      ref={controls}
      makeDefault
      minPolarAngle={0.02}
      maxPolarAngle={Math.PI - 0.02}
      smoothTime={0.12}
      draggingSmoothTime={0.08}
      onControlStart={() => {
        tween.current = null; // user input cancels any animation (FR-CAM-07)
        zoom.stop();
      }}
    />
  );
}
