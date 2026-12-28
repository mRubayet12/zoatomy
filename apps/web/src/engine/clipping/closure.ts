import { BufferAttribute, BufferGeometry, Matrix4, Vector3, type Mesh } from "three";

/** How one structure was closed for its cross-section fill (ADR 0035, owner review 7). */
export interface Closure {
  /** Stencil-only geometry in the first mesh's local space; null when it can't be closed. */
  geometry: BufferGeometry | null;
  /** Open edges before anything was done (after merging exactly coincident vertices). */
  openBefore: number;
  /** Boundary vertices merged because another lay within the weld distance (seams, cracks). */
  welded: number;
  /** Holes closed with a fan, and the largest one's size (m, bounding-box diagonal). */
  filled: number;
  largestFilled: number;
  /** Open edges left (0 when the geometry closes). */
  openAfter: number;
  /** Holes left open: edge count, size (m), and the gap between the ends of an open chain (m). */
  left: { edges: number; size: number; gap: number }[];
}

export interface ClosureOptions {
  /** Boundary vertices closer than this (m) are merged. */
  weld: number;
  /** Holes up to this size (m) are closed with a fan from their centre. */
  maxHole: number;
}

export const CLOSURE_DEFAULTS: ClosureOptions = { weld: 0.001, maxHole: 0.025 };

const tmp = new Vector3();
const toFirst = new Matrix4();

/**
 * Closes a structure's surface for the cut fill only (the drawn mesh is untouched): boundary
 * vertices within `weld` of each other are merged (duplicate vertices along seams, hairline cracks),
 * then each remaining hole up to `maxHole` across gets a fan of triangles from its centre (holes that
 * touch at a vertex are split into separate loops).
 * All of the structure's meshes (e.g. a muscle and its tendon) are combined, so a seam between them
 * is not a hole. Returns null geometry when holes remain (the caller uses the flat fallback).
 */
export function closeForCap(
  meshes: readonly Mesh[],
  opts: ClosureOptions = CLOSURE_DEFAULTS,
): Closure {
  const first = meshes[0]!;
  first.updateWorldMatrix(true, false);
  const inv = first.matrixWorld.clone().invert();
  // World units per local unit (quantized chunks scale positions in the node matrix).
  const scale = new Vector3().setFromMatrixScale(first.matrixWorld);
  const unit = Math.max(scale.x, scale.y, scale.z) || 1;
  const pos: number[] = [];
  const idx: number[] = [];
  for (const m of meshes) {
    m.updateWorldMatrix(true, false);
    toFirst.multiplyMatrices(inv, m.matrixWorld);
    const g = m.geometry;
    const p = g.getAttribute("position");
    const base = pos.length / 3;
    for (let i = 0; i < p.count; i++) {
      tmp.fromBufferAttribute(p, i).applyMatrix4(toFirst);
      pos.push(tmp.x, tmp.y, tmp.z);
    }
    const index = g.getIndex();
    if (index) for (let i = 0; i < index.count; i++) idx.push(base + index.getX(i));
    else for (let i = 0; i < p.count; i++) idx.push(base + i);
  }
  const n = pos.length / 3;

  // 1. Exactly coincident vertices share an id (seams of normals or UVs).
  const id = new Int32Array(n);
  {
    const key = new Map<string, number>();
    const q = 1e-6 / unit;
    for (let v = 0; v < n; v++) {
      const k = `${Math.round(pos[v * 3]! / q)},${Math.round(pos[v * 3 + 1]! / q)},${Math.round(pos[v * 3 + 2]! / q)}`;
      let g = key.get(k);
      if (g === undefined) key.set(k, (g = v));
      id[v] = g;
    }
  }
  const boundary = (ids: Int32Array) => {
    const count = new Map<number, number>();
    for (let t = 0; t + 2 < idx.length; t += 3) {
      const a = ids[idx[t]!]!,
        b = ids[idx[t + 1]!]!,
        c = ids[idx[t + 2]!]!;
      if (a === b || b === c || a === c) continue;
      for (const [x, y] of [
        [a, b],
        [b, c],
        [c, a],
      ] as const) {
        const k = x < y ? x * n + y : y * n + x;
        count.set(k, (count.get(k) ?? 0) + 1);
      }
    }
    const edges: [number, number][] = [];
    // Odd counts: a free edge (1) or one shared by three faces (3) is open for the stencil parity.
    for (const [k, c] of count) if (c % 2 === 1) edges.push([Math.floor(k / n), k % n]);
    return edges;
  };
  const openBefore = boundary(id).length;
  const result: Closure = {
    geometry: null,
    openBefore,
    welded: 0,
    filled: 0,
    largestFilled: 0,
    openAfter: openBefore,
    left: [],
  };
  if (!openBefore) return result;

  // 2. Merge boundary vertices within the weld distance (union-find over a spatial hash).
  const edges0 = boundary(id);
  const bverts = [...new Set(edges0.flat())];
  const parent = new Map<number, number>(bverts.map((v) => [v, v]));
  const find = (v: number): number => {
    let r = v;
    while (parent.get(r) !== r) r = parent.get(r)!;
    parent.set(v, r);
    return r;
  };
  const cell = opts.weld / unit;
  const grid = new Map<string, number[]>();
  const cellOf = (v: number) => [0, 1, 2].map((c) => Math.floor(pos[v * 3 + c]! / cell));
  for (const v of bverts) {
    const k = cellOf(v).join(",");
    (grid.get(k) ?? grid.set(k, []).get(k)!).push(v);
  }
  for (const v of bverts) {
    const [x, y, z] = cellOf(v) as [number, number, number];
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++)
        for (let dz = -1; dz <= 1; dz++)
          for (const u of grid.get(`${x + dx},${y + dy},${z + dz}`) ?? []) {
            if (u <= v) continue;
            const d = Math.hypot(
              pos[u * 3]! - pos[v * 3]!,
              pos[u * 3 + 1]! - pos[v * 3 + 1]!,
              pos[u * 3 + 2]! - pos[v * 3 + 2]!,
            );
            if (d > cell) continue;
            const a = find(u),
              b = find(v);
            if (a !== b) {
              parent.set(a, b);
              result.welded++;
            }
          }
  }
  const ids = Int32Array.from(id, (g) => (parent.has(g) ? find(g) : g));
  const edges = boundary(ids);

  // 3. Remaining holes, as loops of boundary edges: each edge used once; at a vertex shared by
  //    two holes (a pinch), the walk takes any unused edge, so pinched holes split into loops.
  const adj = new Map<number, number[]>();
  for (const [a, b] of edges) {
    (adj.get(a) ?? adj.set(a, []).get(a)!).push(b);
    (adj.get(b) ?? adj.set(b, []).get(b)!).push(a);
  }
  const used = new Set<number>();
  const ekey = (a: number, b: number) => (a < b ? a * n + b : b * n + a);
  const fans: number[] = [];
  const extra: number[] = [];
  let left = 0;
  for (const [a0, b0] of edges) {
    if (used.has(ekey(a0, b0))) continue;
    used.add(ekey(a0, b0));
    const loop = [a0];
    let cur = b0;
    let closedLoop = false;
    for (let guard = 0; guard < edges.length; guard++) {
      if (cur === a0) {
        closedLoop = true;
        break;
      }
      loop.push(cur);
      const next = (adj.get(cur) ?? []).find((x) => !used.has(ekey(cur, x)));
      if (next === undefined) break;
      used.add(ekey(cur, next));
      cur = next;
    }
    const lo = [Infinity, Infinity, Infinity];
    const hi = [-Infinity, -Infinity, -Infinity];
    const c = [0, 0, 0];
    for (const v of loop)
      for (let k = 0; k < 3; k++) {
        lo[k] = Math.min(lo[k]!, pos[v * 3 + k]!);
        hi[k] = Math.max(hi[k]!, pos[v * 3 + k]!);
        c[k]! += pos[v * 3 + k]! / loop.length;
      }
    const size = Math.hypot(hi[0]! - lo[0]!, hi[1]! - lo[1]!, hi[2]! - lo[2]!) * unit;
    // An open chain ends where boundary meets a non-manifold edge (three faces on one edge). If its
    // ends are within the weld distance, or it is short (≤ 8 edges, e.g. a hole closed on one side by
    // such an edge), it is fanned like a loop.
    const gap = closedLoop
      ? 0
      : Math.hypot(
          pos[a0 * 3]! - pos[cur * 3]!,
          pos[a0 * 3 + 1]! - pos[cur * 3 + 1]!,
          pos[a0 * 3 + 2]! - pos[cur * 3 + 2]!,
        ) * unit;
    const chainOk = closedLoop || gap <= 2 * opts.weld || loop.length <= 9;
    if (!chainOk || loop.length < 3 || size > opts.maxHole) {
      left += loop.length;
      result.left.push({ edges: closedLoop ? loop.length : loop.length - 1, size, gap });
      continue;
    }
    const centre = n + extra.length / 3;
    extra.push(c[0]!, c[1]!, c[2]!);
    for (let i = 0; i < loop.length; i++) fans.push(centre, loop[i]!, loop[(i + 1) % loop.length]!);
    result.filled++;
    result.largestFilled = Math.max(result.largestFilled, size);
  }
  result.openAfter = left;
  if (left) return result;

  // 4. The stencil geometry: merged positions, the mesh's triangles, and the fans.
  const out = new Float32Array(pos.length + extra.length);
  for (let v = 0; v < n; v++) {
    const r = ids[v]!;
    out[v * 3] = pos[r * 3]!;
    out[v * 3 + 1] = pos[r * 3 + 1]!;
    out[v * 3 + 2] = pos[r * 3 + 2]!;
  }
  out.set(extra, pos.length);
  const tris: number[] = [];
  for (let t = 0; t + 2 < idx.length; t += 3) {
    const a = ids[idx[t]!]!,
      b = ids[idx[t + 1]!]!,
      c2 = ids[idx[t + 2]!]!;
    if (a === b || b === c2 || a === c2) continue;
    tris.push(idx[t]!, idx[t + 1]!, idx[t + 2]!);
  }
  tris.push(...fans);
  const geo = new BufferGeometry();
  geo.setAttribute("position", new BufferAttribute(out, 3));
  geo.setIndex(tris);
  geo.computeBoundingSphere();
  result.geometry = geo;
  return result;
}
