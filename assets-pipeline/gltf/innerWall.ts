import type { Document } from "@gltf-transform/core";
import { bodySolid } from "../import/bodySolid.ts";

/** Which meshes get the `_INNER` attribute, and which mesh encloses the body (ADR 0036). */
export interface InnerWall {
  /** Source name of the mesh whose sheet encloses the body (e.g. "Skin"). */
  body: string;
  /** Source names of the meshes to mark (the body mesh and other skin pieces, e.g. auricles). */
  meshes: string[];
}

/** How far along its normal a vertex is tested (beyond the 2.5 mm voxels and the 3 mm sheet). */
const PROBE = 0.004;
/** How far behind (through the 3 mm sheet, past the voxel closing) the outside is looked for. */
const BEHIND = 0.008;

/**
 * Marks inner-wall vertices of the fused skin (owner review 7, ADR 0036): the skin is a sheet with
 * an outer and an inner surface; a vertex whose normal points into the body (the point 4 mm along
 * its normal lies inside the body solid, and the point 8 mm behind it outside) gets `_INNER` = 1,
 * others 0. The app lifts only the outer
 * wall's depth, so looking into a cross-section the inner wall never hides what lies against it.
 * Node transforms are identity in the raw export (world positions).
 */
export function markInnerWall(doc: Document, spec: InnerWall): { inner: number; total: number } {
  const nodes = doc.getRoot().listNodes();
  const name = (n: (typeof nodes)[number]) =>
    String((n.getExtras() as { sourceName?: unknown }).sourceName ?? "");
  const body = nodes.find((n) => name(n) === spec.body && n.getMesh());
  if (!body) throw new Error(`innerWall: body mesh "${spec.body}" not in this chunk`);
  const soup: number[] = [];
  const v = [0, 0, 0];
  for (const p of body.getMesh()!.listPrimitives()) {
    const pos = p.getAttribute("POSITION")!;
    const idx = p.getIndices()?.getArray();
    const count = idx ? idx.length : pos.getCount();
    for (let i = 0; i < count; i++) {
      pos.getElement(idx ? idx[i]! : i, v);
      soup.push(v[0]!, v[1]!, v[2]!);
    }
  }
  const solid = bodySolid(soup);
  let inner = 0;
  let total = 0;
  const nrm = [0, 0, 0];
  const q = [0, 0, 0];
  for (const n of nodes) {
    if (!spec.meshes.includes(name(n)) || !n.getMesh()) continue;
    for (const p of n.getMesh()!.listPrimitives()) {
      const pos = p.getAttribute("POSITION")!;
      const normal = p.getAttribute("NORMAL");
      if (!normal) throw new Error(`innerWall: "${name(n)}" has no normals`);
      const out = new Float32Array(pos.getCount());
      for (let i = 0; i < pos.getCount(); i++) {
        pos.getElement(i, v);
        normal.getElement(i, nrm);
        // Inner wall: the body lies ahead along the normal and the outside behind it (through the
        // sheet). Testing ahead alone also marked outer skin in folds (under the jaw, where the
        // point ahead lies in the chin; owner review 10).
        for (let c = 0; c < 3; c++) q[c] = v[c]! + nrm[c]! * PROBE;
        const ahead = solid.sample(q) <= 0;
        for (let c = 0; c < 3; c++) q[c] = v[c]! - nrm[c]! * BEHIND;
        const behind = solid.sample(q) <= 0;
        out[i] = ahead && !behind ? 1 : 0;
        inner += out[i]!;
        total++;
      }
      const acc = doc.createAccessor().setType("SCALAR").setArray(out).setBuffer(pos.getBuffer());
      p.setAttribute("_INNER", acc);
    }
  }
  console.log(`  inner wall: ${inner} of ${total} skin vertices`);
  return { inner, total };
}
