/**
 * Registration of the HuBMAP/Allen brain into our cranial cavity (ADR 0021). Pure functions.
 *
 * The brain is fitted with a translation and one uniform scale (no rotation: both models are in
 * the standard anatomical position) so that its outer surface sits a fixed gap inside the inner
 * surface of the cranial vault. Correspondence is radial: for a set of directions from the current
 * brain center, the brain's outermost point is matched to the vault's innermost point minus the gap.
 * Only upward and sideways directions are used, where the vault is a clean closed surface (the skull
 * base has foramina, orbits and the sella, and the brainstem passes through the foramen magnum).
 */

export type Vec3 = [number, number, number];

/** Evenly spread unit directions on a sphere (Fibonacci lattice). */
export function sphereDirections(n: number): Vec3[] {
  const out: Vec3[] = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * (i + 0.5)) / n;
    const r = Math.sqrt(1 - y * y);
    const a = golden * i;
    out.push([Math.cos(a) * r, y, Math.sin(a) * r]);
  }
  return out;
}

/** Index of the direction closest to a unit vector (brute force). */
function nearestDirExact(dirs: readonly Vec3[], x: number, y: number, z: number): number {
  let best = 0;
  let bestDot = -Infinity;
  for (let i = 0; i < dirs.length; i++) {
    const d = dirs[i]!;
    const dot = d[0] * x + d[1] * y + d[2] * z;
    if (dot > bestDot) {
      bestDot = dot;
      best = i;
    }
  }
  return best;
}

const LAT = 256;
const LON = 512;
const tables = new WeakMap<readonly Vec3[], Uint16Array>();

/** Nearest direction via a latitude/longitude lookup table (built once per direction set). */
function nearestDir(dirs: readonly Vec3[], x: number, y: number, z: number): number {
  let t = tables.get(dirs);
  if (!t) {
    t = new Uint16Array(LAT * LON);
    for (let i = 0; i < LAT; i++) {
      const yy = 1 - (2 * (i + 0.5)) / LAT;
      const r = Math.sqrt(1 - yy * yy);
      for (let j = 0; j < LON; j++) {
        const a = (2 * Math.PI * (j + 0.5)) / LON;
        t[i * LON + j] = nearestDirExact(dirs, Math.cos(a) * r, yy, Math.sin(a) * r);
      }
    }
    tables.set(dirs, t);
  }
  const i = Math.min(LAT - 1, Math.max(0, Math.floor(((1 - y) / 2) * LAT)));
  let a = Math.atan2(z, x);
  if (a < 0) a += 2 * Math.PI;
  const j = Math.min(LON - 1, Math.floor((a / (2 * Math.PI)) * LON));
  return t[i * LON + j]!;
}

/**
 * Per direction bin, the extreme radius of the points around `center`: the largest ("outer", for
 * the brain surface) or the smallest ("inner", for the inside of the vault). NaN where a bin is
 * empty. Points are flat xyz triples.
 */
export function radialProfile(
  points: Float32Array | readonly number[],
  center: Vec3,
  dirs: readonly Vec3[],
  mode: "outer" | "inner",
): { radius: Float64Array; point: Float64Array } {
  const radius = new Float64Array(dirs.length).fill(NaN);
  const point = new Float64Array(dirs.length * 3);
  for (let i = 0; i < points.length; i += 3) {
    const x = points[i]! - center[0];
    const y = points[i + 1]! - center[1];
    const z = points[i + 2]! - center[2];
    const r = Math.hypot(x, y, z);
    if (r < 1e-6) continue;
    const k = nearestDir(dirs, x / r, y / r, z / r);
    const cur = radius[k]!;
    if (Number.isNaN(cur) || (mode === "outer" ? r > cur : r < cur)) {
      radius[k] = r;
      point[k * 3] = points[i]!;
      point[k * 3 + 1] = points[i + 1]!;
      point[k * 3 + 2] = points[i + 2]!;
    }
  }
  return { radius, point };
}

export interface FitResult {
  scale: number;
  /** Where the brain's centroid lands. */
  translation: Vec3;
  /** Root-mean-square distance between fitted brain surface and target (vault minus gap), meters. */
  rms: number;
  /** Bins where the brain surface ends up outside the vault's inner surface. */
  penetrating: number;
  /** Bins used. */
  bins: number;
  /** Smallest brain-to-vault distance over the bins used, meters (negative = inside the bone). */
  minClearance: number;
}

/** Applies scale about the brain centroid, then moves the centroid to `translation`. */
export function applyFit(p: Vec3, centroid: Vec3, scale: number, translation: Vec3): Vec3 {
  return [
    translation[0] + scale * (p[0] - centroid[0]),
    translation[1] + scale * (p[1] - centroid[1]),
    translation[2] + scale * (p[2] - centroid[2]),
  ];
}

/**
 * Fits the brain (points relative to its own centroid) into the vault. `start` is an initial
 * guess for where the brain centroid goes. Directions with y below `minDirY` are ignored.
 */
export function fitIntoVault(input: {
  brain: Float32Array;
  vault: Float32Array;
  start: Vec3;
  gap: number;
  minDirY?: number;
  directions?: number;
  iterations?: number;
  /**
   * After the least-squares fit, shrink about the centroid (0.25 % steps, at most `maxShrink` in
   * all) until no direction is closer to the bone than this. Keeps the brain out of the bone.
   */
  minClearance?: number;
  maxShrink?: number;
}): FitResult {
  const dirs = sphereDirections(input.directions ?? 800);
  const minDirY = input.minDirY ?? -0.05;
  const used = dirs.map((d) => d[1] >= minDirY);
  const n = input.brain.length / 3;
  const centroid: Vec3 = [0, 0, 0];
  for (let i = 0; i < n; i++)
    for (let c = 0; c < 3; c++) centroid[c]! += input.brain[i * 3 + c]! / n;
  let scale = 1;
  let translation: Vec3 = [...input.start];
  const moved = new Float32Array(input.brain.length);
  const place = () => {
    for (let i = 0; i < n; i++)
      for (let c = 0; c < 3; c++)
        moved[i * 3 + c] = translation[c]! + scale * (input.brain[i * 3 + c]! - centroid[c]!);
  };
  let result: FitResult = {
    scale,
    translation,
    rms: Infinity,
    penetrating: 0,
    bins: 0,
    minClearance: 0,
  };
  for (let it = 0; it < (input.iterations ?? 20); it++) {
    place();
    const b = radialProfile(moved, translation, dirs, "outer");
    const v = radialProfile(input.vault, translation, dirs, "inner");
    // Correspondences: brain outer point (in centroid-relative, unscaled coordinates) → target.
    const src: Vec3[] = [];
    const dst: Vec3[] = [];
    for (let k = 0; k < dirs.length; k++) {
      if (!used[k] || Number.isNaN(b.radius[k]!) || Number.isNaN(v.radius[k]!)) continue;
      // Target along the brain point's own direction (not the bin's), so bin width adds no
      // sideways error.
      const bx = b.point[k * 3]! - translation[0];
      const by = b.point[k * 3 + 1]! - translation[1];
      const bz = b.point[k * 3 + 2]! - translation[2];
      const bl = Math.hypot(bx, by, bz) || 1;
      const target = v.radius[k]! - input.gap;
      dst.push([
        translation[0] + (bx / bl) * target,
        translation[1] + (by / bl) * target,
        translation[2] + (bz / bl) * target,
      ]);
      src.push([
        (b.point[k * 3]! - translation[0]) / scale,
        (b.point[k * 3 + 1]! - translation[1]) / scale,
        (b.point[k * 3 + 2]! - translation[2]) / scale,
      ]);
    }
    if (src.length < 10) break;
    // Least squares for dst ≈ s·src + T.
    const ms: Vec3 = [0, 0, 0];
    const md: Vec3 = [0, 0, 0];
    for (let i = 0; i < src.length; i++)
      for (let c = 0; c < 3; c++) {
        ms[c]! += src[i]![c]! / src.length;
        md[c]! += dst[i]![c]! / src.length;
      }
    let num = 0;
    let den = 0;
    for (let i = 0; i < src.length; i++)
      for (let c = 0; c < 3; c++) {
        num += (src[i]![c]! - ms[c]!) * (dst[i]![c]! - md[c]!);
        den += (src[i]![c]! - ms[c]!) ** 2;
      }
    scale = num / den;
    translation = [md[0] - scale * ms[0], md[1] - scale * ms[1], md[2] - scale * ms[2]];
    // Residuals and clearance at the new pose.
    place();
    const b2 = radialProfile(moved, translation, dirs, "outer");
    const v2 = radialProfile(input.vault, translation, dirs, "inner");
    let sq = 0;
    let bins = 0;
    let penetrating = 0;
    let minClearance = Infinity;
    for (let k = 0; k < dirs.length; k++) {
      if (!used[k] || Number.isNaN(b2.radius[k]!) || Number.isNaN(v2.radius[k]!)) continue;
      const clearance = v2.radius[k]! - b2.radius[k]!;
      sq += (clearance - input.gap) ** 2;
      bins++;
      if (clearance < 0) penetrating++;
      minClearance = Math.min(minClearance, clearance);
    }
    result = {
      scale,
      translation,
      rms: Math.sqrt(sq / Math.max(1, bins)),
      penetrating,
      bins,
      minClearance,
    };
  }
  if (input.minClearance !== undefined) {
    const floor = result.scale * (1 - (input.maxShrink ?? 0.05));
    while (result.minClearance < input.minClearance && scale * 0.9975 >= floor) {
      scale *= 0.9975;
      place();
      result = evaluate(scale, translation);
    }
  }
  return result;

  function evaluate(sc: number, tr: Vec3): FitResult {
    const b2 = radialProfile(moved, tr, dirs, "outer");
    const v2 = radialProfile(input.vault, tr, dirs, "inner");
    let sq = 0;
    let bins = 0;
    let penetrating = 0;
    let minClearance = Infinity;
    for (let k = 0; k < dirs.length; k++) {
      if (!used[k] || Number.isNaN(b2.radius[k]!) || Number.isNaN(v2.radius[k]!)) continue;
      const clearance = v2.radius[k]! - b2.radius[k]!;
      sq += (clearance - input.gap) ** 2;
      bins++;
      if (clearance < 0) penetrating++;
      minClearance = Math.min(minClearance, clearance);
    }
    return {
      scale: sc,
      translation: tr,
      rms: Math.sqrt(sq / Math.max(1, bins)),
      penetrating,
      bins,
      minClearance,
    };
  }
}
