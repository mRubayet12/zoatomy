import type { Color } from "three";
import { Matrix4, Plane, Vector3, type BufferGeometry, type Mesh } from "three";
import { INTERSECTED, NOT_INTERSECTED, type MeshBVH } from "three-mesh-bvh";
import { pickGeometry } from "../picking/bvh";

/** Share of the cap colour kept for its outline on the cut face (owner review 7). */
export const CONTOUR_SHADE = 0.62;

const inv = new Matrix4();
const local = new Plane();
const pts = [new Vector3(), new Vector3()];
const tri3 = [new Vector3(), new Vector3(), new Vector3()];
const out = new Vector3();

/**
 * Where a mesh's surface meets the cutting plane, as line segments in world space (owner review 7):
 * the outline of each structure on the cut face. Uses the mesh's picking BVH to visit only triangles
 * that straddle the plane; meshes whose BVH isn't built yet are scanned in full. Appends to
 * `positions` (x, y, z per point, two points per segment) and, when given, `colors` (r, g, b per
 * point).
 */
export function contourOf(
  mesh: Mesh,
  plane: Plane,
  color: Color | null,
  positions: number[],
  colors: number[] | null,
  lift: Vector3,
): number {
  mesh.updateWorldMatrix(true, false);
  inv.copy(mesh.matrixWorld).invert();
  local.copy(plane).applyMatrix4(inv);
  const geo: BufferGeometry = pickGeometry(mesh.geometry);
  const before = positions.length;
  const emit = (a: Vector3, b: Vector3, c: Vector3) => {
    const d = [local.distanceToPoint(a), local.distanceToPoint(b), local.distanceToPoint(c)];
    const v = [a, b, c];
    let n = 0;
    for (let i = 0; i < 3; i++) {
      const j = (i + 1) % 3;
      const di = d[i]!,
        dj = d[j]!;
      if ((di > 0 && dj > 0) || (di < 0 && dj < 0) || di === dj) continue;
      const t = di / (di - dj);
      if (t < 0 || t > 1 || n >= 2) continue;
      pts[n++]!.copy(v[i]!).lerp(v[j]!, t);
    }
    if (n < 2) return;
    for (let k = 0; k < 2; k++) {
      out.copy(pts[k]!).applyMatrix4(mesh.matrixWorld).add(lift);
      positions.push(out.x, out.y, out.z);
      if (colors && color) colors.push(color.r, color.g, color.b);
    }
  };
  const bvh = geo.boundsTree as unknown as MeshBVH | undefined;
  if (bvh) {
    bvh.shapecast({
      intersectsBounds: (box) => (local.intersectsBox(box) ? INTERSECTED : NOT_INTERSECTED),
      intersectsTriangle: (tri) => {
        emit(tri.a, tri.b, tri.c);
        return false;
      },
    });
  } else {
    const p = geo.getAttribute("position");
    const idx = geo.getIndex();
    const n = idx ? idx.count : p.count;
    for (let t = 0; t + 2 < n; t += 3) {
      for (let k = 0; k < 3; k++) tri3[k]!.fromBufferAttribute(p, idx ? idx.getX(t + k) : t + k);
      emit(tri3[0]!, tri3[1]!, tri3[2]!);
    }
  }
  return (positions.length - before) / 6;
}

/**
 * The filled region of one cap group on the plane, for "is this point under that fill?" (owner
 * review 8): its outline segments in plane coordinates, bucketed by row. A point is inside when a
 * ray from it crosses the outline an odd number of times, as the stencil's parity decides.
 */
export class PlaneRegion {
  private segs: Float32Array;
  private rows: Uint32Array[] = [];
  minU = Infinity;
  maxU = -Infinity;
  minV = Infinity;
  maxV = -Infinity;
  private rowH = 1;
  private count = 1;
  constructor(uv: Float32Array) {
    this.segs = uv;
    const n = uv.length / 4;
    for (let i = 0; i < uv.length; i += 2) {
      this.minU = Math.min(this.minU, uv[i]!);
      this.maxU = Math.max(this.maxU, uv[i]!);
      this.minV = Math.min(this.minV, uv[i + 1]!);
      this.maxV = Math.max(this.maxV, uv[i + 1]!);
    }
    const count = (this.count = Math.max(1, Math.min(1024, Math.ceil(n / 6))));
    this.rowH = (this.maxV - this.minV) / count || 1;
    const lists: number[][] = Array.from({ length: count }, () => []);
    for (let s = 0; s < n; s++) {
      const a = uv[s * 4 + 1]!,
        b = uv[s * 4 + 3]!;
      const r0 = this.row(Math.min(a, b)),
        r1 = this.row(Math.max(a, b));
      for (let r = r0; r <= r1; r++) lists[r]!.push(s);
    }
    this.rows = lists.map((l) => Uint32Array.from(l));
  }
  private row(v: number) {
    return Math.min(this.count - 1, Math.max(0, Math.floor((v - this.minV) / this.rowH)));
  }
  /** Whether (u, v) lies within `tol` of the region's outline. */
  near(u: number, v: number, tol: number): boolean {
    if (u < this.minU - tol || u > this.maxU + tol || v < this.minV - tol || v > this.maxV + tol)
      return false;
    const g = this.segs;
    const t2 = tol * tol;
    for (let r = this.row(v - tol), r1 = this.row(v + tol); r <= r1; r++)
      for (const s of this.rows[r] ?? []) {
        const u1 = g[s * 4]!,
          v1 = g[s * 4 + 1]!,
          du = g[s * 4 + 2]! - u1,
          dv = g[s * 4 + 3]! - v1;
        const l2 = du * du + dv * dv;
        const t = l2 > 0 ? Math.max(0, Math.min(1, ((u - u1) * du + (v - v1) * dv) / l2)) : 0;
        const x = u1 + t * du - u,
          y = v1 + t * dv - v;
        if (x * x + y * y <= t2) return true;
      }
    return false;
  }
  contains(u: number, v: number): boolean {
    if (u < this.minU || u > this.maxU || v < this.minV || v > this.maxV) return false;
    const list = this.rows[this.row(v)];
    if (!list) return false;
    let odd = false;
    const g = this.segs;
    for (const s of list) {
      const u1 = g[s * 4]!,
        v1 = g[s * 4 + 1]!,
        u2 = g[s * 4 + 2]!,
        v2 = g[s * 4 + 3]!;
      if (v1 > v === v2 > v) continue;
      const x = u1 + ((v - v1) / (v2 - v1)) * (u2 - u1);
      if (x > u) odd = !odd;
    }
    return odd;
  }
}
