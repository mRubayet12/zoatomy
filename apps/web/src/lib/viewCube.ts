/**
 * Math for the CSS view cube (CLAUDE.md §3.1). Pure, no three.js.
 *
 * The cube shows world axes as the camera sees them. With camera orientation q (world rotation of
 * the camera), world→camera is R(q)ᵀ. CSS has +Y pointing down, so we conjugate with S = diag(1,−1,1).
 */
export type Quat = readonly [number, number, number, number];
export type Axis = "+x" | "-x" | "+y" | "-y" | "+z" | "-z";

export const AXES: Record<Axis, [number, number, number]> = {
  "+x": [1, 0, 0],
  "-x": [-1, 0, 0],
  "+y": [0, 1, 0],
  "-y": [0, -1, 0],
  "+z": [0, 0, 1],
  "-z": [0, 0, -1],
};

/** CSS transform that places a cube face on the given world axis (before the cube rotation). */
export const FACE_TRANSFORM: Record<Axis, string> = {
  "+x": "rotateY(90deg)",
  "-x": "rotateY(-90deg)",
  "+y": "rotateX(90deg)",
  "-y": "rotateX(-90deg)",
  "+z": "rotateY(0deg)",
  "-z": "rotateY(180deg)",
};

/** Rotation matrix (row-major 3×3) of a unit quaternion. */
export function quatToMatrix([x, y, z, w]: Quat): number[][] {
  return [
    [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
    [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
    [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
  ];
}

/** `matrix3d(...)` for the cube container: M = S·Rᵀ·S, written column-major as CSS expects. */
export function cubeMatrix3d(q: Quat): string {
  const r = quatToMatrix(q);
  const s = [1, -1, 1];
  const m = (i: number, j: number) => s[i]! * r[j]![i]! * s[j]!; // (S Rᵀ S)_ij
  const cols: number[] = [];
  for (let j = 0; j < 3; j++) cols.push(m(0, j), m(1, j), m(2, j), 0);
  cols.push(0, 0, 0, 1);
  return `matrix3d(${cols.map((v) => Number(v.toFixed(6))).join(",")})`;
}

/** The axis a view direction points along, if it is axis-aligned. */
export function axisOf(dir: readonly [number, number, number]): Axis | undefined {
  const len = Math.hypot(...dir) || 1;
  for (const [axis, v] of Object.entries(AXES) as [Axis, [number, number, number]][]) {
    if (v[0] * dir[0] + v[1] * dir[1] + v[2] * dir[2] > 0.999 * len) return axis;
  }
  return undefined;
}

/**
 * How squarely a face looks at the viewer: 1 facing straight on, 0 edge-on, below 0 turned away.
 * The face's world axis in camera space is Rᵀ·a; its z component points toward the camera.
 */
export function faceFacing(q: Quat, axis: Axis): number {
  const r = quatToMatrix(q);
  const a = AXES[axis];
  return r[0]![2]! * a[0] + r[1]![2]! * a[1] + r[2]![2]! * a[2];
}

/**
 * Faces turned this far away are no click or Tab target (owner review 10, WCAG 2.5.8): seen
 * nearly edge-on they are slivers under 24 px. Their views stay in the Views menu and on keys 1–6.
 */
export const FACE_MIN_FACING = 0.5;
