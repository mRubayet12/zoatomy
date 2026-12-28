/**
 * Smooth shading across separate meshes that share borders (e.g. Z-Anatomy's skin, made of region
 * patches). Each mesh computes its own normals, so a border shows as a seam. For every vertex,
 * this averages the normals of all vertices at the same position (any mesh) that face roughly the
 * same way (cos > minCos), so inner and outer surfaces of a thin shell are never mixed.
 * Positions are matched to `tolerance` meters. Pure, unit-tested; changes `normals` in place.
 */
export function weldNormalsAcross(
  meshes: readonly { positions: ArrayLike<number>; normals: Float32Array }[],
  tolerance = 1e-5,
  minCos = 0.3,
): number {
  const key = (p: ArrayLike<number>, i: number) =>
    `${Math.round(p[i * 3]! / tolerance)},${Math.round(p[i * 3 + 1]! / tolerance)},${Math.round(p[i * 3 + 2]! / tolerance)}`;
  const groups = new Map<string, [number, number][]>();
  meshes.forEach((m, mi) => {
    const n = m.positions.length / 3;
    for (let i = 0; i < n; i++) {
      const k = key(m.positions, i);
      const g = groups.get(k);
      if (g) g.push([mi, i]);
      else groups.set(k, [[mi, i]]);
    }
  });
  // Compute into copies so the result doesn't depend on visiting order.
  const out = meshes.map((m) => Float32Array.from(m.normals));
  let changed = 0;
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    for (const [mi, i] of g) {
      const own = meshes[mi]!.normals;
      const ox = own[i * 3]!;
      const oy = own[i * 3 + 1]!;
      const oz = own[i * 3 + 2]!;
      let sx = 0;
      let sy = 0;
      let sz = 0;
      for (const [mj, j] of g) {
        const nn = meshes[mj]!.normals;
        const x = nn[j * 3]!;
        const y = nn[j * 3 + 1]!;
        const z = nn[j * 3 + 2]!;
        if (x * ox + y * oy + z * oz > minCos) {
          sx += x;
          sy += y;
          sz += z;
        }
      }
      const len = Math.hypot(sx, sy, sz);
      if (len === 0) continue;
      const o = out[mi]!;
      o[i * 3] = sx / len;
      o[i * 3 + 1] = sy / len;
      o[i * 3 + 2] = sz / len;
      changed++;
    }
  }
  meshes.forEach((m, mi) => m.normals.set(out[mi]!));
  return changed;
}

/**
 * Smoother shading for a crumpled surface without moving it (owner review 9: the intervertebral
 * discs looked faceted): each pass replaces every vertex normal by the normalized mean of its own
 * and its neighbours' normals (neighbours along triangle edges; vertices at the same position
 * count as one). Pure, unit-tested; changes `normals` in place.
 */
export function smoothNormalsWithin(
  positions: ArrayLike<number>,
  normals: Float32Array,
  indices: ArrayLike<number> | null,
  passes: number,
  tolerance = 1e-5,
): void {
  const n = positions.length / 3;
  const rep = new Int32Array(n);
  const seen = new Map<string, number>();
  for (let i = 0; i < n; i++) {
    const k = `${Math.round(positions[i * 3]! / tolerance)},${Math.round(positions[i * 3 + 1]! / tolerance)},${Math.round(positions[i * 3 + 2]! / tolerance)}`;
    const r = seen.get(k);
    if (r === undefined) seen.set(k, i);
    rep[i] = r ?? i;
  }
  const nbr: Set<number>[] = Array.from({ length: n }, () => new Set<number>());
  const tri = indices ? indices.length : n;
  for (let t = 0; t + 2 < tri; t += 3) {
    const v = [0, 1, 2].map((j) => rep[indices ? indices[t + j]! : t + j]!);
    for (let a = 0; a < 3; a++)
      for (let b = 0; b < 3; b++) if (a !== b && v[a] !== v[b]) nbr[v[a]!]!.add(v[b]!);
  }
  // Work on one normal per position (the representative), then copy back.
  let cur = new Float32Array(n * 3);
  for (let i = 0; i < n; i++)
    for (let c = 0; c < 3; c++) cur[rep[i]! * 3 + c]! += normals[i * 3 + c]!;
  for (let p = 0; p < passes; p++) {
    const next = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      if (rep[i] !== i) continue;
      let x = cur[i * 3]!;
      let y = cur[i * 3 + 1]!;
      let z = cur[i * 3 + 2]!;
      for (const j of nbr[i]!) {
        x += cur[j * 3]!;
        y += cur[j * 3 + 1]!;
        z += cur[j * 3 + 2]!;
      }
      const l = Math.hypot(x, y, z) || 1;
      next[i * 3] = x / l;
      next[i * 3 + 1] = y / l;
      next[i * 3 + 2] = z / l;
    }
    cur = next;
  }
  if (passes === 0) return;
  for (let i = 0; i < n; i++)
    for (let c = 0; c < 3; c++) normals[i * 3 + c] = cur[rep[i]! * 3 + c]!;
}
