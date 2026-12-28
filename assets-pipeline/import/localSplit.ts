/**
 * Divides a triangle mesh at a plane, but only near a point: triangles are assigned to a side by
 * their centroid, and two touching triangles on opposite sides are separated only when both lie
 * within `radius` of the point. Everything else follows by connectivity, so a tube that crosses
 * the (infinite) plane again further away stays whole there. Whole triangles; nothing moves.
 * Returns the triangle lists for the near side (against the normal) and the far side.
 */
export function localPlaneSplit(
  positions: ArrayLike<number>,
  indices: ArrayLike<number>,
  point: readonly number[],
  normal: readonly number[],
  radius: number,
): { near: number[]; far: number[] } {
  const nt = indices.length / 3;
  // Weld coincident vertices so seams in the source don't count as cuts.
  const key = new Map<string, number>();
  const vid = new Int32Array(positions.length / 3);
  for (let v = 0; v < vid.length; v++) {
    const k = [0, 1, 2].map((c) => Math.round(positions[v * 3 + c]! * 1e6)).join(",");
    let g = key.get(k);
    if (g === undefined) key.set(k, (g = key.size));
    vid[v] = g;
  }
  const side = new Int8Array(nt);
  const near = new Uint8Array(nt);
  for (let t = 0; t < nt; t++) {
    const c = [0, 1, 2].map(
      (k) =>
        (positions[indices[t * 3]! * 3 + k]! +
          positions[indices[t * 3 + 1]! * 3 + k]! +
          positions[indices[t * 3 + 2]! * 3 + k]!) /
        3,
    );
    const d =
      (c[0]! - point[0]!) * normal[0]! +
      (c[1]! - point[1]!) * normal[1]! +
      (c[2]! - point[2]!) * normal[2]!;
    side[t] = d > 0 ? 1 : -1;
    near[t] = Math.hypot(c[0]! - point[0]!, c[1]! - point[1]!, c[2]! - point[2]!) <= radius ? 1 : 0;
  }
  const parent = Int32Array.from({ length: nt }, (_, i) => i);
  const find = (x: number): number => {
    while (parent[x] !== x) x = parent[x] = parent[parent[x]!]!;
    return x;
  };
  // Triangles sharing an edge are joined, unless the edge is part of the local cut.
  const edges = new Map<string, number>();
  for (let t = 0; t < nt; t++) {
    for (let e = 0; e < 3; e++) {
      const a = vid[indices[t * 3 + e]!]!;
      const b = vid[indices[t * 3 + ((e + 1) % 3)]!]!;
      const k = a < b ? `${a},${b}` : `${b},${a}`;
      const o = edges.get(k);
      if (o === undefined) {
        edges.set(k, t);
        continue;
      }
      if (side[o] !== side[t] && near[o] && near[t]) continue;
      parent[find(o)] = find(t);
    }
  }
  // The far side: every piece holding a near triangle on the normal's side.
  const farRoots = new Set<number>();
  const nearRoots = new Set<number>();
  for (let t = 0; t < nt; t++) if (near[t]) (side[t]! > 0 ? farRoots : nearRoots).add(find(t));
  if (!farRoots.size || !nearRoots.size) {
    let best = Infinity;
    for (let v = 0; v < positions.length; v += 3)
      best = Math.min(
        best,
        Math.hypot(
          positions[v]! - point[0]!,
          positions[v + 1]! - point[1]!,
          positions[v + 2]! - point[2]!,
        ),
      );
    throw new Error(
      `localPlaneSplit: no triangles on both sides within the radius (near ${nearRoots.size}, far ${farRoots.size}; nearest vertex ${(best * 1000).toFixed(1)} mm from the point)`,
    );
  }
  for (const r of farRoots)
    if (nearRoots.has(r)) throw new Error("localPlaneSplit: the cut does not separate the mesh");
  const out = { near: [] as number[], far: [] as number[] };
  for (let t = 0; t < nt; t++)
    (farRoots.has(find(t)) ? out.far : out.near).push(
      indices[t * 3]!,
      indices[t * 3 + 1]!,
      indices[t * 3 + 2]!,
    );
  return out;
}
