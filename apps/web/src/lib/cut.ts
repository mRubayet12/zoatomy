/**
 * Cross-section state helpers (ADR 0035, FR-EXP-07). Pure, so they are unit-tested.
 *
 * One plane, aligned to the species' anatomical frame: sagittal (normal = the subject's left),
 * coronal (normal = anterior) or transverse (normal = superior). `position` runs 0–1 across the
 * body's extent along that normal. The kept side is the one the normal points to; `flip` keeps the
 * other side. `systems` lists the systems that are cut (empty: all).
 *
 * Coronal keeps the back half (normal = posterior), so its cut face is seen from the front, the way
 * the subject faces you: left and right read as in the anterior view (owner review 10; it kept the
 * front half and was framed from behind, so the sides looked swapped).
 */
export type CutAxis = "sagittal" | "coronal" | "transverse";
export interface CutState {
  active: boolean;
  axis: CutAxis;
  position: number;
  flip: boolean;
  systems: string[];
}
/**
 * Where each direction starts. Sagittal starts half a step (0.5 %, a few mm) off the midline: at
 * the exact midline the plane runs inside the falx cerebri and between the hemispheres, so the cut
 * showed the falx instead of the brain (owner review 8). 50 % (the midline) stays one step away.
 */
export const CUT_START: Record<CutAxis, number> = {
  sagittal: 0.505,
  coronal: 0.5,
  transverse: 0.5,
};
/** Slider step (fraction of the body's extent). */
export const CUT_STEP = 0.005;
export const DEFAULT_CUT: CutState = {
  active: false,
  axis: "sagittal",
  position: CUT_START.sagittal,
  flip: false,
  systems: [],
};

type Vec3 = readonly [number, number, number];

/** Plane normal (unit, pointing to the kept side) for an axis in a species frame. */
export function cutNormal(
  axis: CutAxis,
  frame: { up: Vec3; forward: Vec3; left: Vec3 },
  flip: boolean,
): [number, number, number] {
  const n = axis === "sagittal" ? frame.left : axis === "coronal" ? frame.forward : frame.up;
  const l = Math.hypot(n[0], n[1], n[2]) || 1;
  const s = (flip ? -1 : 1) * (axis === "coronal" ? -1 : 1);
  return [(s * n[0]) / l, (s * n[1]) / l, (s * n[2]) / l];
}

/**
 * The side the cut face is seen from when the cut is framed: the cut-away side (opposite the kept
 * side), tilted a little toward `up` (sagittal, transverse: toward anterior; coronal: toward
 * superior) so its depth reads. Unit vector from the target toward the camera. With the defaults:
 * sagittal from the subject's right, coronal from the front, transverse from below and in front
 * (the radiological convention for axial slices).
 */
export function cutViewDirection(
  axis: CutAxis,
  frame: { up: Vec3; forward: Vec3; left: Vec3 },
  flip: boolean,
): [number, number, number] {
  const n = cutNormal(axis, frame, flip);
  const tilt = ((axis === "transverse" ? 35 : 20) * Math.PI) / 180;
  const t = axis === "coronal" ? frame.up : frame.forward;
  const tl = Math.hypot(t[0], t[1], t[2]) || 1;
  const d = [0, 1, 2].map((k) => -n[k]! * Math.cos(tilt) + (t[k]! / tl) * Math.sin(tilt));
  const dl = Math.hypot(d[0]!, d[1]!, d[2]!) || 1;
  return [d[0]! / dl, d[1]! / dl, d[2]! / dl];
}

/**
 * The plane as three.js wants it (points with n·p + constant < 0 are cut away), placed at
 * `position` across a box's extent along the axis.
 */
export function cutPlane(
  cut: Pick<CutState, "axis" | "position" | "flip">,
  frame: { up: Vec3; forward: Vec3; left: Vec3 },
  box: { min: Vec3; max: Vec3 },
): { normal: [number, number, number]; constant: number; point: [number, number, number] } {
  // The position runs along the frame's own axis (left, anterior, superior), whatever side is kept.
  const raw =
    cut.axis === "sagittal" ? frame.left : cut.axis === "coronal" ? frame.forward : frame.up;
  const rl = Math.hypot(raw[0], raw[1], raw[2]) || 1;
  const axisN = [raw[0] / rl, raw[1] / rl, raw[2] / rl] as const;
  // Extent of the box along the axis (the box is axis-aligned in the same space).
  let lo = Infinity,
    hi = -Infinity;
  for (let i = 0; i < 8; i++) {
    const p = [
      i & 1 ? box.max[0] : box.min[0],
      i & 2 ? box.max[1] : box.min[1],
      i & 4 ? box.max[2] : box.min[2],
    ];
    const d = p[0]! * axisN[0] + p[1]! * axisN[1] + p[2]! * axisN[2];
    lo = Math.min(lo, d);
    hi = Math.max(hi, d);
  }
  const t = Math.min(1, Math.max(0, cut.position));
  const d = lo + t * (hi - lo);
  const c = [0, 1, 2].map((k) => (box.min[k]! + box.max[k]!) / 2);
  const cd = c[0]! * axisN[0] + c[1]! * axisN[1] + c[2]! * axisN[2];
  const point: [number, number, number] = [
    c[0]! + (d - cd) * axisN[0],
    c[1]! + (d - cd) * axisN[1],
    c[2]! + (d - cd) * axisN[2],
  ];
  const normal = cutNormal(cut.axis, frame, cut.flip);
  const constant = -(normal[0] * point[0] + normal[1] * point[1] + normal[2] * point[2]);
  return { normal, constant, point };
}

/** True when a structure in these systems is cut. */
export function isCutSystem(cut: CutState, systems: readonly string[]): boolean {
  return cut.active && (cut.systems.length === 0 || systems.some((s) => cut.systems.includes(s)));
}

const AXES: CutAxis[] = ["sagittal", "coronal", "transverse"];

/** URL form: `<axis>:<position>[:f][:<system>.<system>]` ("+" would decode as a space). */
export function encodeCut(cut: CutState): string | undefined {
  if (!cut.active) return undefined;
  const parts = [cut.axis, String(Number(cut.position.toFixed(3)))];
  if (cut.flip) parts.push("f");
  if (cut.systems.length) parts.push(cut.systems.join("."));
  return parts.join(":");
}
export function decodeCut(s: string | null | undefined): CutState | undefined {
  if (!s) return undefined;
  const [axis, pos, ...rest] = s.split(":");
  if (!AXES.includes(axis as CutAxis)) return undefined;
  const position = Number(pos);
  if (!Number.isFinite(position)) return undefined;
  const flip = rest.includes("f");
  const sys = rest.find((r) => r !== "f");
  return {
    active: true,
    axis: axis as CutAxis,
    position: Math.min(1, Math.max(0, position)),
    flip,
    systems: sys ? sys.split(".").filter((x) => /^[a-z0-9-]+$/.test(x)) : [],
  };
}
