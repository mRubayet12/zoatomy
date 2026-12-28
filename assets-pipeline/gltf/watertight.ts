import type { Node } from "@gltf-transform/core";

/**
 * Open (boundary) edges of a node's mesh after welding coincident vertices (10 µm). 0 means the
 * mesh is closed, so a cross-section can be capped with the stencil method (ADR 0035).
 */
export function openEdges(node: Node): number {
  const key = new Map<string, number>();
  const edges = new Map<string, number>();
  const v = [0, 0, 0];
  for (const prim of node.getMesh()?.listPrimitives() ?? []) {
    const pos = prim.getAttribute("POSITION");
    if (!pos) continue;
    const ids: number[] = [];
    for (let i = 0; i < pos.getCount(); i++) {
      pos.getElement(i, v);
      const k = `${Math.round(v[0]! * 1e5)},${Math.round(v[1]! * 1e5)},${Math.round(v[2]! * 1e5)}`;
      let g = key.get(k);
      if (g === undefined) key.set(k, (g = key.size));
      ids.push(g);
    }
    const idx = prim.getIndices()?.getArray();
    const n = idx ? idx.length : pos.getCount();
    for (let t = 0; t + 2 < n; t += 3) {
      const tri = [0, 1, 2].map((k) => ids[idx ? idx[t + k]! : t + k]!);
      for (let k = 0; k < 3; k++) {
        const a = tri[k]!,
          b = tri[(k + 1) % 3]!;
        const kk = a < b ? `${a},${b}` : `${b},${a}`;
        edges.set(kk, (edges.get(kk) ?? 0) + 1);
      }
    }
  }
  let open = 0;
  for (const c of edges.values()) if (c === 1) open++;
  return open;
}
