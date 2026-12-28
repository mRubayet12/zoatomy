/** Geometry for named regions (parts of meshes without a mesh of their own, ADR 0024). Pure. */

export type Vec3 = [number, number, number];

/**
 * Where two meshes meet: the vertices of each that lie within `contact` of the other mesh's
 * vertices. Returns their centroid and the radius that covers them plus `margin`, or null when
 * the meshes don't come that close. Vertex lists are flat xyz arrays in model space.
 */
export function contactSphere(
  a: ArrayLike<number>,
  b: ArrayLike<number>,
  opts: { contact?: number; margin?: number; onlyA?: boolean } = {},
): { center: Vec3; radius: number; points: number } | null {
  const contact = opts.contact ?? 0.005;
  const margin = opts.margin ?? 0.01;
  const near = (from: ArrayLike<number>, to: ArrayLike<number>) => {
    const cell = (v: number) => Math.floor(v / contact);
    const grid = new Map<string, number[]>();
    for (let i = 0; i + 2 < to.length; i += 3) {
      const k = `${cell(to[i]!)},${cell(to[i + 1]!)},${cell(to[i + 2]!)}`;
      const list = grid.get(k);
      if (list) list.push(i);
      else grid.set(k, [i]);
    }
    const out: number[] = [];
    for (let i = 0; i + 2 < from.length; i += 3) {
      const [x, y, z] = [from[i]!, from[i + 1]!, from[i + 2]!];
      let hit = false;
      for (let dx = -1; dx <= 1 && !hit; dx++)
        for (let dy = -1; dy <= 1 && !hit; dy++)
          for (let dz = -1; dz <= 1 && !hit; dz++)
            for (const j of grid.get(`${cell(x) + dx},${cell(y) + dy},${cell(z) + dz}`) ?? [])
              if (Math.hypot(to[j]! - x, to[j + 1]! - y, to[j + 2]! - z) <= contact) {
                hit = true;
                break;
              }
      if (hit) out.push(x, y, z);
    }
    return out;
  };
  // onlyA: the region lies on `a` alone (e.g. the skin over the testes), so only its vertices count.
  const pts = opts.onlyA ? near(a, b) : [...near(a, b), ...near(b, a)];
  const n = pts.length / 3;
  if (!n) return null;
  const c: Vec3 = [0, 0, 0];
  for (let i = 0; i < pts.length; i += 3)
    for (let k = 0; k < 3; k++) c[k] = c[k]! + pts[i + k]! / n;
  let r = 0;
  for (let i = 0; i < pts.length; i += 3)
    r = Math.max(r, Math.hypot(pts[i]! - c[0], pts[i + 1]! - c[1], pts[i + 2]! - c[2]));
  return { center: c, radius: r + margin, points: n };
}
