/**
 * Camera pose math for predefined views (FR-CAM-05) and framing (FR-CAM-06). Pure functions on
 * plain tuples so they are easy to test. Views come from the species manifest, in that species'
 * frame, so nothing here knows about any particular anatomy.
 */
import { Sphere, Vector3 } from "three";
export type V3 = readonly [number, number, number];

export interface Pose {
  position: [number, number, number];
  target: [number, number, number];
}

const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const norm = (a: V3): [number, number, number] => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** Padding around the framed sphere (1 = touching the edges). */
export const FRAME_PADDING = 1.25;

/** Distance at which a sphere of `radius` fits a perspective camera, for either aspect. */
export function fitDistance(
  radius: number,
  fovDeg: number,
  aspect: number,
  padding = FRAME_PADDING,
): number {
  const vfov = (fovDeg * Math.PI) / 180;
  const hfov = 2 * Math.atan(Math.tan(vfov / 2) * aspect);
  const fov = Math.min(vfov, hfov);
  return (Math.max(radius, 1e-6) * padding) / Math.sin(fov / 2);
}

/**
 * Distance that frames an axis-aligned box seen from `direction` (with `up`): its height and width
 * in the view are fitted separately, and its near half-depth is added. On a tall, narrow (portrait)
 * screen this frames a standing body far larger than fitting its bounding sphere, whose diameter
 * must fit the narrow width (owner review item 15).
 */
export function fitBoxDistance(
  box: { min: V3; max: V3 },
  direction: V3,
  up: V3,
  fovDeg: number,
  aspect: number,
  padding = FRAME_PADDING,
): number {
  const norm = (v: number[]) => {
    const l = Math.hypot(v[0]!, v[1]!, v[2]!) || 1;
    return [v[0]! / l, v[1]! / l, v[2]! / l];
  };
  const cross = (a: number[], b: number[]) => [
    a[1]! * b[2]! - a[2]! * b[1]!,
    a[2]! * b[0]! - a[0]! * b[2]!,
    a[0]! * b[1]! - a[1]! * b[0]!,
  ];
  const dot = (a: number[], b: number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
  const d = norm([...direction]);
  const right = norm(cross([...up], d));
  const u = norm(cross(d, right));
  const c = [0, 1, 2].map((i) => (box.min[i]! + box.max[i]!) / 2);
  let halfW = 0,
    halfH = 0,
    near = 0;
  for (let k = 0; k < 8; k++) {
    const p = [0, 1, 2].map((i) => ((k >> i) & 1 ? box.max[i]! : box.min[i]!) - c[i]!);
    halfW = Math.max(halfW, Math.abs(dot(p, right)));
    halfH = Math.max(halfH, Math.abs(dot(p, u)));
    near = Math.max(near, dot(p, d));
  }
  const tv = Math.tan((fovDeg * Math.PI) / 360);
  return Math.max((halfH * padding) / tv, (halfW * padding) / (tv * aspect)) + near;
}

/**
 * Tight framing of a set of points seen from `direction` (toward the camera): the centre of their
 * extent across and along the view, and the distance at which every point lies inside the view
 * with `padding`, in perspective (owner review 9: exploded parts filled only a small area when
 * framed by their combined box).
 */
export function fitPoints(
  points: readonly (readonly number[])[],
  direction: V3,
  up: V3,
  fovDeg: number,
  aspect: number,
  padding = FRAME_PADDING,
): { center: V3; distance: number } | null {
  if (!points.length) return null;
  const norm = (v: number[]) => {
    const l = Math.hypot(v[0]!, v[1]!, v[2]!) || 1;
    return [v[0]! / l, v[1]! / l, v[2]! / l];
  };
  const cross = (a: number[], b: number[]) => [
    a[1]! * b[2]! - a[2]! * b[1]!,
    a[2]! * b[0]! - a[0]! * b[2]!,
    a[0]! * b[1]! - a[1]! * b[0]!,
  ];
  const dot = (a: readonly number[], b: number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
  const d = norm([...direction]);
  const right = norm(cross([...up], d));
  const u = norm(cross(d, right));
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (const p of points) {
    const q = [dot(p, right), dot(p, u), dot(p, d)];
    for (let i = 0; i < 3; i++) {
      lo[i] = Math.min(lo[i]!, q[i]!);
      hi[i] = Math.max(hi[i]!, q[i]!);
    }
  }
  const m = [0, 1, 2].map((i) => (lo[i]! + hi[i]!) / 2);
  const [cx, cy, cz] = [0, 1, 2].map((i) => right[i]! * m[0]! + u[i]! * m[1]! + d[i]! * m[2]!);
  const center: V3 = [cx!, cy!, cz!];
  const tv = Math.tan((fovDeg * Math.PI) / 360);
  let distance = 0;
  for (const p of points) {
    const x = dot(p, right) - m[0]!;
    const y = dot(p, u) - m[1]!;
    const z = dot(p, d) - m[2]!;
    distance = Math.max(
      distance,
      z + Math.max(Math.abs(x) / (tv * aspect), Math.abs(y) / tv) * padding,
    );
  }
  return { center, distance };
}

/**
 * Pose that looks at `center` from `direction`. If the view looks straight along the world up
 * axis (e.g. superior or dorsal views), the direction is tilted slightly against the view's `up`
 * so the orbit controls (which clamp just short of the poles) put `up` at the top of the screen.
 */
export function viewPose(
  view: { direction: V3; up: V3 },
  center: V3,
  distance: number,
  worldUp: V3 = [0, 1, 0],
): Pose {
  let dir = norm(view.direction);
  if (Math.abs(dot(dir, worldUp)) > 0.999) {
    const up = norm(view.up);
    const tilt = 0.05;
    dir = norm([dir[0] - up[0] * tilt, dir[1] - up[1] * tilt, dir[2] - up[2] * tilt]);
  }
  return {
    position: [
      center[0] + dir[0] * distance,
      center[1] + dir[1] * distance,
      center[2] + dir[2] * distance,
    ],
    target: [center[0], center[1], center[2]],
  };
}

/** Animation length scaled by how far the camera travels (FR-CAM-07): 600–900 ms. */
export function transitionMs(
  travel: number,
  sceneRadius: number,
  minMs = 600,
  maxMs = 900,
): number {
  const t = Math.min(1, travel / Math.max(sceneRadius * 4, 1e-6));
  return Math.round(minMs + (maxMs - minMs) * t);
}

/** One sphere around the spheres of one or more regions (named parts of meshes), or null. */
export function regionSphere(
  regions: readonly { center: readonly [number, number, number]; radius: number }[],
): Sphere | null {
  if (!regions.length) return null;
  const out = new Sphere(new Vector3(...regions[0]!.center), regions[0]!.radius);
  for (const r of regions.slice(1)) out.union(new Sphere(new Vector3(...r.center), r.radius));
  return out;
}
