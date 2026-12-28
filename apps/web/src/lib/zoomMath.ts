/**
 * Zoom toward a point (owner review 12): pure maths for the camera, no three.js.
 *
 * Scaling the camera position and its orbit point about a world point P by the same factor keeps
 * the view direction, so P stays exactly where it is on screen: under the pointer for the wheel
 * and trackpad, under the fingers' midpoint for a pinch.
 */
export type V3 = readonly [number, number, number];

const sub = (a: V3, b: V3): [number, number, number] => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: V3, b: V3): [number, number, number] => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: V3, k: number): [number, number, number] => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const dist = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** `x` scaled about `p` by `s`. */
export function scaleAbout(x: V3, p: V3, s: number): [number, number, number] {
  return add(p, mul(sub(x, p), s));
}

/**
 * The zoom factor actually applied (`< 1` closer, `> 1` farther): the camera never comes nearer
 * than `minDist` to the point it zooms toward, and never farther than `maxDist` from its orbit
 * point.
 */
export function clampScale(
  s: number,
  camera: V3,
  point: V3,
  orbit: V3,
  minDist: number,
  maxDist: number,
): number {
  const toPoint = dist(camera, point);
  const toOrbit = dist(camera, orbit);
  let out = s;
  if (out < 1 && toPoint > 0) out = Math.max(out, Math.min(1, minDist / toPoint));
  if (out > 1 && toOrbit > 0) out = Math.min(out, Math.max(1, maxDist / toOrbit));
  return out;
}

/** The point on the ray `origin + t·dir` (dir normalised) at the depth of `ref` along `viewDir`. */
export function pointAtDepth(origin: V3, dir: V3, viewDir: V3, ref: V3): [number, number, number] {
  const depth = dot(sub(ref, origin), viewDir);
  const along = dot(dir, viewDir);
  const t = along > 1e-6 ? depth / along : depth;
  return add(origin, mul(dir, Math.max(t, 0)));
}

/**
 * Zooming out past the framing distance (`homeDist`) brings the body back: the view slides
 * sideways toward `center` in step with the distance, all the way at `maxDist`. Returns the
 * sideways shift for the camera and the orbit point, and where the orbit point should be.
 */
export function pullTowardCenter(args: {
  camera: V3;
  viewDir: V3;
  orbit: V3;
  center: V3;
  distBefore: number;
  distAfter: number;
  homeDist: number;
  maxDist: number;
}): { shift: [number, number, number]; orbit: [number, number, number] } {
  const { camera, viewDir, orbit, center, distBefore, distAfter, homeDist, maxDist } = args;
  if (distAfter <= homeDist || distAfter <= distBefore || maxDist <= homeDist)
    return { shift: [0, 0, 0], orbit: [orbit[0], orbit[1], orbit[2]] };
  const from = Math.max(distBefore, homeDist);
  // Share of the remaining sideways offset still left after this step (0 at the farthest).
  const keep = Math.max(0, Math.min(1, (maxDist - distAfter) / (maxDist - from)));
  // The centre's sideways offset from the view axis (the part across the view direction).
  const onAxis = add(camera, mul(viewDir, dot(sub(center, camera), viewDir)));
  const shift = mul(sub(center, onAxis), 1 - keep);
  const movedOrbit = add(orbit, shift);
  return {
    shift,
    orbit: add(movedOrbit, mul(sub(center, movedOrbit), 1 - keep)),
  };
}

/** Wheel event to a zoom factor: `deltaY > 0` (scroll down, pinch in) zooms out. */
export function wheelScale(deltaY: number, deltaMode: number, pinch: boolean): number {
  // Lines (Firefox with a mouse) to pixels; a trackpad pinch sends small "zoom" deltas.
  const px = deltaMode === 1 ? deltaY * 16 : deltaMode === 2 ? deltaY * 400 : deltaY;
  const k = pinch ? 0.01 : 0.0015;
  return Math.exp(Math.max(-1, Math.min(1, px * k)));
}
