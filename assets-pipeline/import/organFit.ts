/**
 * Placing HuBMAP organs into the Z-Anatomy body (ADR 0022). Pure functions, no I/O.
 *
 * - `areaCentroid`: surface centroid of a triangle soup (area-weighted, so tessellation density
 *   doesn't bias it).
 * - `fitTranslationScale`: least-squares translation + one uniform scale between corresponding
 *   landmark points (no rotation: both models are in anatomical position, and vertebra centroids
 *   lie almost on one line, so they can't fix a rotation).
 * - `solidField`: a voxel solid with a signed distance (meters, negative inside) for a triangle soup
 *   that may be a thin shell or have small holes (closed with a morphological closing).
 * - `refineShift`: the small translation that brings target points (e.g. our intrarenal vessels)
 *   inside a solid, with a penalty on the shift's length.
 * - `smoothstep`: blend weight for parts that bend between two placements (the ureters).
 */

export type Vec3 = [number, number, number];
/** Flat triangle soup: 9 numbers per triangle (3 vertices × xyz). */
export type Triangles = ArrayLike<number>;

export function areaCentroid(t: Triangles): Vec3 {
  let area = 0;
  const c: Vec3 = [0, 0, 0];
  for (let i = 0; i + 8 < t.length; i += 9) {
    const ax = t[i + 3]! - t[i]!,
      ay = t[i + 4]! - t[i + 1]!,
      az = t[i + 5]! - t[i + 2]!;
    const bx = t[i + 6]! - t[i]!,
      by = t[i + 7]! - t[i + 1]!,
      bz = t[i + 8]! - t[i + 2]!;
    const a = Math.hypot(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx) / 2;
    area += a;
    for (let k = 0; k < 3; k++)
      c[k] = c[k]! + (a * (t[i + k]! + t[i + 3 + k]! + t[i + 6 + k]!)) / 3;
  }
  if (area === 0) throw new Error("areaCentroid: no triangles with area");
  return [c[0] / area, c[1] / area, c[2] / area];
}

export type TranslationScale = {
  scale: number;
  /** Centroids of the source and target landmarks: p' = to + scale · (p − from). */
  from: Vec3;
  to: Vec3;
  /** Root-mean-square landmark residual after the fit (meters). */
  rms: number;
  residuals: number[];
};

export function fitTranslationScale(source: Vec3[], target: Vec3[]): TranslationScale {
  if (source.length !== target.length || source.length < 2)
    throw new Error("fitTranslationScale: need at least two corresponding points");
  const n = source.length;
  const mean = (ps: Vec3[]): Vec3 =>
    [0, 1, 2].map((c) => ps.reduce((s, p) => s + p[c]!, 0) / n) as Vec3;
  const from = mean(source),
    to = mean(target);
  let num = 0,
    den = 0;
  for (let i = 0; i < n; i++)
    for (let c = 0; c < 3; c++) {
      num += (source[i]![c]! - from[c]!) * (target[i]![c]! - to[c]!);
      den += (source[i]![c]! - from[c]!) ** 2;
    }
  if (den === 0) throw new Error("fitTranslationScale: source points coincide");
  const scale = num / den;
  const residuals = source.map((p, i) =>
    Math.hypot(
      ...([0, 1, 2].map((c) => to[c]! + scale * (p[c]! - from[c]!) - target[i]![c]!) as Vec3),
    ),
  );
  const rms = Math.sqrt(residuals.reduce((s, r) => s + r * r, 0) / n);
  return { scale, from, to, rms, residuals };
}

export function applyTranslationScale(
  f: Pick<TranslationScale, "scale" | "from" | "to">,
  p: ArrayLike<number>,
): Vec3 {
  return [
    f.to[0] + f.scale * (p[0]! - f.from[0]),
    f.to[1] + f.scale * (p[1]! - f.from[1]),
    f.to[2] + f.scale * (p[2]! - f.from[2]),
  ];
}

export type Field = { min: Vec3; voxel: number; dims: Vec3; sd: Float32Array };

/**
 * Voxelizes the surface, closes gaps up to about 2 × `close` voxels wide (dilate, flood-fill the
 * outside, erode back), and returns a signed distance (chamfer approximation, meters).
 */
export function solidField(
  t: Triangles,
  opts: { voxel?: number; pad?: number; close?: number } = {},
): Field {
  const h = opts.voxel ?? 0.001;
  const close = opts.close ?? 0;
  const pad = Math.max(opts.pad ?? 0.01, (close + 2) * h);
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i + 2 < t.length; i += 3)
    for (let c = 0; c < 3; c++) {
      min[c] = Math.min(min[c]!, t[i + c]!);
      max[c] = Math.max(max[c]!, t[i + c]!);
    }
  if (!Number.isFinite(min[0])) throw new Error("solidField: empty mesh");
  for (let c = 0; c < 3; c++) {
    min[c] = min[c]! - pad;
    max[c] = max[c]! + pad;
  }
  const dims = [0, 1, 2].map((c) => Math.ceil((max[c]! - min[c]!) / h) + 1) as Vec3;
  const [nx, ny, nz] = dims;
  const N = nx * ny * nz;
  if (N > 6e7) throw new Error(`solidField: grid too large (${N} voxels)`);
  const id = (x: number, y: number, z: number) => x + nx * (y + ny * z);

  // 1. Surface voxels: sample each triangle at half-voxel spacing.
  const surf = new Uint8Array(N);
  for (let i = 0; i + 8 < t.length; i += 9) {
    const l = Math.max(
      Math.hypot(t[i + 3]! - t[i]!, t[i + 4]! - t[i + 1]!, t[i + 5]! - t[i + 2]!),
      Math.hypot(t[i + 6]! - t[i]!, t[i + 7]! - t[i + 1]!, t[i + 8]! - t[i + 2]!),
      Math.hypot(t[i + 6]! - t[i + 3]!, t[i + 7]! - t[i + 4]!, t[i + 8]! - t[i + 5]!),
    );
    const k = Math.max(1, Math.ceil(l / (h * 0.5)));
    for (let u = 0; u <= k; u++)
      for (let v = 0; v <= k - u; v++) {
        const w = k - u - v;
        const g = [0, 1, 2].map((c) =>
          Math.round(((t[i + c]! * u + t[i + 3 + c]! * v + t[i + 6 + c]! * w) / k - min[c]!) / h),
        );
        surf[id(g[0]!, g[1]!, g[2]!)] = 1;
      }
  }
  const grow = (mask: Uint8Array, times: number) => {
    for (let it = 0; it < times; it++) {
      const next = mask.slice();
      for (let z = 1; z < nz - 1; z++)
        for (let y = 1; y < ny - 1; y++)
          for (let x = 1; x < nx - 1; x++) {
            const i = id(x, y, z);
            if (mask[i]) continue;
            if (
              mask[i - 1] ||
              mask[i + 1] ||
              mask[i - nx] ||
              mask[i + nx] ||
              mask[i - nx * ny] ||
              mask[i + nx * ny]
            )
              next[i] = 1;
          }
      mask.set(next);
    }
  };
  // 2. Closing: thicken the surface, flood the outside, then grow the outside back.
  grow(surf, close);
  const outside = new Uint8Array(N);
  const queue = new Int32Array(N);
  let head = 0,
    tail = 0;
  outside[0] = 1;
  queue[tail++] = 0;
  while (head < tail) {
    const i = queue[head++]!;
    const x = i % nx,
      y = Math.floor(i / nx) % ny,
      z = Math.floor(i / (nx * ny));
    const visit = (X: number, Y: number, Z: number) => {
      if (X < 0 || Y < 0 || Z < 0 || X >= nx || Y >= ny || Z >= nz) return;
      const j = id(X, Y, Z);
      if (outside[j] || surf[j]) return;
      outside[j] = 1;
      queue[tail++] = j;
    };
    visit(x + 1, y, z);
    visit(x - 1, y, z);
    visit(x, y + 1, z);
    visit(x, y - 1, z);
    visit(x, y, z + 1);
    visit(x, y, z - 1);
  }
  grow(outside, close);

  // 3. Two-pass chamfer distance (26 neighbours) from each side.
  const neighbours: [number, number, number, number][] = [];
  for (let dz = -1; dz <= 1; dz++)
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++)
        if (dx || dy || dz) neighbours.push([dx, dy, dz, Math.hypot(dx, dy, dz)]);
  const before = neighbours.filter(
    ([dx, dy, dz]) => dz < 0 || (dz === 0 && (dy < 0 || (dy === 0 && dx < 0))),
  );
  const after = neighbours.filter((n) => !before.includes(n));
  const distance = (isSeed: (i: number) => boolean) => {
    const d = new Float32Array(N).fill(1e9);
    for (let i = 0; i < N; i++) if (isSeed(i)) d[i] = 0;
    const relax = (x: number, y: number, z: number, nb: typeof neighbours) => {
      const i = id(x, y, z);
      let m = d[i]!;
      for (const [dx, dy, dz, w] of nb) {
        const X = x + dx,
          Y = y + dy,
          Z = z + dz;
        if (X < 0 || Y < 0 || Z < 0 || X >= nx || Y >= ny || Z >= nz) continue;
        const v = d[id(X, Y, Z)]! + w;
        if (v < m) m = v;
      }
      d[i] = m;
    };
    for (let z = 0; z < nz; z++)
      for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) relax(x, y, z, before);
    for (let z = nz - 1; z >= 0; z--)
      for (let y = ny - 1; y >= 0; y--) for (let x = nx - 1; x >= 0; x--) relax(x, y, z, after);
    return d;
  };
  const toInside = distance((i) => !outside[i]);
  const toOutside = distance((i) => outside[i] === 1);
  const sd = new Float32Array(N);
  for (let i = 0; i < N; i++) sd[i] = (outside[i] ? toInside[i]! : -toOutside[i]!) * h;
  return { min, voxel: h, dims, sd };
}

/** Trilinear signed distance; points outside the grid count as `far` (outside). */
export function sampleField(f: Field, p: ArrayLike<number>, far = 0.05): number {
  const g = [0, 1, 2].map((c) => (p[c]! - f.min[c]!) / f.voxel);
  if (g.some((v, c) => v < 0 || v >= f.dims[c]! - 1)) return far;
  const i = g.map(Math.floor),
    t = g.map((v, c) => v - i[c]!);
  const [nx, ny] = f.dims;
  let s = 0;
  for (let dz = 0; dz < 2; dz++)
    for (let dy = 0; dy < 2; dy++)
      for (let dx = 0; dx < 2; dx++) {
        const w = (dx ? t[0]! : 1 - t[0]!) * (dy ? t[1]! : 1 - t[1]!) * (dz ? t[2]! : 1 - t[2]!);
        s += w * f.sd[i[0]! + dx + nx * (i[1]! + dy + ny * (i[2]! + dz))]!;
      }
  return s;
}

/** Volume inside the solid (m³). */
export function fieldVolume(f: Field): number {
  let n = 0;
  for (const v of f.sd) if (v < 0) n++;
  return n * f.voxel ** 3;
}

/**
 * Pattern search for the translation `shift` (applied to the solid) that minimizes
 * mean(max(0, sd + margin)²) over the points, plus `penalty` · |shift|².
 */
export function refineShift(
  f: Field,
  points: Vec3[],
  opts: {
    margin?: number;
    penalty?: number;
    step?: number;
    rounds?: number;
    maxShift?: number;
  } = {},
): { shift: Vec3; inside: number; worstOutside: number } {
  const margin = opts.margin ?? 0.002;
  const penalty = opts.penalty ?? 0.02;
  const maxShift = opts.maxShift ?? 0.02;
  const cost = (s: Vec3) => {
    if (Math.hypot(...s) > maxShift) return Infinity;
    let e = 0;
    for (const p of points) {
      const d = sampleField(f, [p[0] - s[0], p[1] - s[1], p[2] - s[2]]);
      e += Math.max(0, d + margin) ** 2;
    }
    return e / points.length + penalty * (s[0] ** 2 + s[1] ** 2 + s[2] ** 2);
  };
  let x: Vec3 = [0, 0, 0];
  let fx = cost(x);
  let step = opts.step ?? 0.008;
  for (let r = 0; r < (opts.rounds ?? 7); r++) {
    let improved = true;
    while (improved) {
      improved = false;
      for (let k = 0; k < 3; k++)
        for (const sign of [1, -1]) {
          const y: Vec3 = [x[0], x[1], x[2]];
          y[k] = y[k]! + sign * step;
          const fy = cost(y);
          if (fy < fx) {
            x = y;
            fx = fy;
            improved = true;
          }
        }
    }
    step /= 2;
  }
  let inside = 0,
    worstOutside = 0;
  for (const p of points) {
    const d = sampleField(f, [p[0] - x[0], p[1] - x[1], p[2] - x[2]]);
    if (d < 0) inside++;
    else worstOutside = Math.max(worstOutside, d);
  }
  return { shift: x, inside: points.length ? inside / points.length : 1, worstOutside };
}

/** 0 at `from`, 1 at `to` (either order), smooth in between. */
export function smoothstep(value: number, from: number, to: number): number {
  const w = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return w * w * (3 - 2 * w);
}

/**
 * Share of the points that lie deeper than `depth` inside the solid, the deepest one, and the
 * nearest point's signed distance (negative: inside; how close two parts that should meet come).
 */
export function penetration(f: Field, points: ArrayLike<number>, depth = 0.0005) {
  let n = 0,
    inside = 0,
    deepest = 0,
    nearest = Infinity;
  for (let i = 0; i + 2 < points.length; i += 3) {
    n++;
    const d = sampleField(f, [points[i]!, points[i + 1]!, points[i + 2]!]);
    nearest = Math.min(nearest, d);
    if (d < -depth) {
      inside++;
      deepest = Math.max(deepest, -d);
    }
  }
  return { share: n ? inside / n : 0, deepest, nearest };
}
