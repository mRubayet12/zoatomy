import { useEffect, useMemo } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { MathUtils, Matrix4, Vector3, type Object3D, type PerspectiveCamera } from "three";
import { useEngine } from "../scene/EngineContext";
import { displayScale } from "./screenSize";

const camPos = new Vector3();
const scaleAbout = new Matrix4();
const tmp = new Matrix4();
const parentWorld = new Matrix4();
const parentInverse = new Matrix4();

/**
 * Minimum on-screen size (owner review 2026-12-24): structures whose preset sets `minScreenPx`
 * are drawn, and picked, larger around their own centre while they would be smaller than that on
 * screen, easing back to their real size as the camera comes closer. Display only: the registry's
 * bounds, focus and the data keep the real size. Also applies the exploded view's offsets (ADR 0038),
 * the one place structure matrices are set. Runs only when the camera, the viewport, the loaded
 * structures or the offsets change.
 */
export function ScreenSizeController() {
  const { registry, materials, batches } = useEngine();
  const invalidate = useThree((s) => s.invalidate);
  /** Original local matrix of every object we have scaled. */
  const originals = useMemo(() => new Map<Object3D, Matrix4>(), []);
  const state = useMemo(() => ({ key: "", version: 0 }), []);
  useEffect(() => registry.subscribe(() => void state.version++), [registry, state]);

  useFrame((s) => {
    const cam = s.camera as PerspectiveCamera;
    const height = s.gl.domElement.clientHeight || 1;
    const e = cam.matrixWorld.elements;
    const key = `${height}|${cam.fov}|${e[12]!.toFixed(4)},${e[13]!.toFixed(4)},${e[14]!.toFixed(4)}|${state.version}|${batches.count}|${registry.displayVersion}`;
    if (key === state.key) return;
    state.key = key;
    const pxPerMeterAt1m = height / (2 * Math.tan(MathUtils.degToRad(cam.fov) / 2));
    cam.getWorldPosition(camPos);
    let changed = false;
    for (const entry of registry.entries()) {
      const minPx = entry.meshPresets
        .map((p) => materials.minScreenPx(p))
        .reduce<number | undefined>(
          (m, v) => (v === undefined ? m : Math.max(m ?? 0, v)),
          undefined,
        );
      const off = entry.offset;
      const moved = off.lengthSq() > 0;
      const o = entry.object;
      const original = originals.get(o);
      if (minPx === undefined && !moved && !original) continue;
      const k =
        minPx === undefined
          ? 1
          : displayScale({
              radius: entry.sphere.radius,
              distance: camPos.distanceTo(entry.sphere.center),
              pxPerMeterAt1m,
              minPx,
            });
      if (k === 1 && !moved && !original) continue;
      if (!original) {
        o.updateMatrix();
        originals.set(o, o.matrix.clone());
        o.matrixAutoUpdate = false;
      }
      const c = entry.sphere.center;
      // Scale about the structure's world centre, on top of its own (e.g. dequantizing) matrix:
      // local = parent⁻¹ · S(world) · parent · original.
      // The exploded view's offset first (ADR 0038), then the scale about the moved centre.
      scaleAbout
        .makeTranslation(c.x, c.y, c.z)
        .multiply(tmp.makeScale(k, k, k))
        .multiply(tmp.makeTranslation(-c.x, -c.y, -c.z))
        .multiply(tmp.makeTranslation(off.x, off.y, off.z));
      parentWorld.identity();
      if (o.parent) parentWorld.copy(o.parent.matrixWorld);
      parentInverse.copy(parentWorld).invert();
      o.matrix
        .copy(parentInverse)
        .multiply(scaleAbout)
        .multiply(parentWorld)
        .multiply(originals.get(o)!);
      o.updateMatrixWorld(true);
      for (const m of entry.meshes) batches.refreshMatrix(m);
      changed = true;
    }
    if (changed) invalidate();
  });
  return null;
}
