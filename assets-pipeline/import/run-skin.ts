/**
 * What crosses the skin (owner review 7, 2026-12-25): for every mesh of every other system, how far
 * its vertices reach outside the skin surface (Z-Anatomy's fused skin and the auricles). Reads the
 * raw exports in .cache/raw (needs the imports; not run in CI). Prints a table and writes
 * reports/<species>.skin.summary.md. Nothing is moved: the app hides these crossings with a display
 * effect while the skin is opaque (ADR 0036).
 *
 * Method: the body as a voxel solid (2.5 mm voxels, outside flooded; the openings beside the
 * auricles blocked for the measurement); a vertex outside it is outside the skin, by its exact distance to the nearest skin
 * triangle (BVH). Within two voxels of the sheet, a vertex is outside when it lies on the outer side
 * of the nearest triangle and that triangle is on the outer surface (just beyond it is outside the solid).
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { NodeIO, type Node } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { BufferAttribute, BufferGeometry, Triangle, Vector3 } from "three";
import { MeshBVH } from "three-mesh-bvh";
import { bodySolid } from "./bodySolid.ts";

const species = "homo-sapiens";
const root = path.resolve(import.meta.dirname, "../..");
const rawDir = path.join(root, ".cache/raw", species);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const SKIN = /^(Skin|Auricle\.(l|r))$/;
/** Crossings at or below this depth are not listed (default: list everything outside). */
const MIN_DEPTH = Number(process.env.SKIN_MIN_DEPTH ?? 0);

type Part = { name: string; exp: string; positions: Float32Array; index: Uint32Array };
async function load(exp: string): Promise<Part[]> {
  const file = path.join(rawDir, `${exp}.glb`);
  if (!existsSync(file)) return [];
  const doc = await io.read(file);
  const out: Part[] = [];
  for (const n of doc.getRoot().listNodes() as Node[]) {
    if (!n.getMesh()) continue;
    const name = String((n.getExtras() as { sourceName?: string }).sourceName ?? n.getName());
    const w = n.getWorldMatrix();
    const pos: number[] = [];
    const idx: number[] = [];
    for (const p of n.getMesh()!.listPrimitives()) {
      const a = p.getAttribute("POSITION")!;
      const base = pos.length / 3;
      const e = [0, 0, 0];
      for (let i = 0; i < a.getCount(); i++) {
        a.getElement(i, e);
        for (let c = 0; c < 3; c++)
          pos.push(w[c]! * e[0]! + w[4 + c]! * e[1]! + w[8 + c]! * e[2]! + w[12 + c]!);
      }
      const ia = p.getIndices()?.getArray();
      if (ia) for (const i of ia) idx.push(base + i);
      else for (let i = 0; i < a.getCount(); i++) idx.push(base + i);
    }
    out.push({ name, exp, positions: Float32Array.from(pos), index: Uint32Array.from(idx) });
  }
  return out;
}

const skinParts = (await load("integumentary")).filter((p) => SKIN.test(p.name));
if (!skinParts.length)
  throw new Error("No skin in the integumentary export: run the imports first");
const all: number[] = [];
const allIdx: number[] = [];
for (const p of skinParts) {
  const base = all.length / 3;
  for (const x of p.positions) all.push(x);
  for (const i of p.index) allIdx.push(base + i);
}
const g = new BufferGeometry();
g.setAttribute("position", new BufferAttribute(Float32Array.from(all), 3));
g.setIndex(new BufferAttribute(Uint32Array.from(allIdx), 1));
const bvh = new MeshBVH(g);
const tri = new Triangle();
const normal = new Vector3();
const hit = { point: new Vector3(), distance: 0, faceIndex: 0 };
const pa = g.getAttribute("position");
const ix = g.getIndex()!;
const solid = bodySolid(soupOf(g));
const H = solid.voxel;
function soupOf(geo: BufferGeometry): number[] {
  const out: number[] = [];
  const p = geo.getAttribute("position");
  const i = geo.getIndex()!;
  for (let k = 0; k < i.count; k++)
    out.push(p.getX(i.getX(k)), p.getY(i.getX(k)), p.getZ(i.getX(k)));
  return out;
}
const pt = [0, 0, 0];
/** Distance outside the skin (> 0), or -1 inside. */
function signed(v: Vector3): number {
  pt[0] = v.x;
  pt[1] = v.y;
  pt[2] = v.z;
  const d = solid.sample(pt);
  if (d <= -2 * H) return -1;
  if (d > 0) {
    bvh.closestPointToPoint(v, hit);
    return hit.distance;
  }
  // Near the sheet: on the outer side of an outer face.
  return nearSheet(v);
}
function nearSheet(v: Vector3): number {
  // Beyond 20 mm from the skin: not a crossing (null means nothing within the threshold).
  if (!bvh.closestPointToPoint(v, hit, 0, 0.02)) return -1;
  const f = hit.faceIndex * 3;
  tri.setFromAttributeAndIndices(pa, ix.getX(f), ix.getX(f + 1), ix.getX(f + 2));
  tri.getNormal(normal);
  // The skin is a sheet with an outer and an inner surface (fused from 3 mm tiles, ADR 0012): the
  // nearest face is on the outer surface when the point just beyond it is outside the solid.
  const beyond = hit.point.clone().addScaledVector(normal, 2 * H);
  if (solid.sample([beyond.x, beyond.y, beyond.z]) <= 0) return -1;
  return Math.sign(normal.dot(v.clone().sub(hit.point))) * hit.distance;
}

const ids = new Map<string, string>();
type Row = {
  exp: string;
  name: string;
  id: string;
  depth: number;
  outside: number;
  total: number;
  at: Vector3;
};
const rows: Row[] = [];
const exports = [
  "skeletal",
  "joints",
  "muscular",
  "cardiovascular",
  "nervous",
  "brain",
  "respiratory",
  "digestive",
  "reproductive",
  "endocrine",
  "lymphatic",
  "hubmap-urinary",
  "hubmap-prostate",
];
for (const exp of exports) {
  const plan = path.join(rawDir, `${exp}.chunks.json`);
  if (existsSync(plan)) {
    const c = JSON.parse(readFileSync(plan, "utf8")) as {
      chunks?: Record<string, { sourceName: string; id: string }[]>;
    };
    for (const l of Object.values(c.chunks ?? {}))
      for (const e of l) ids.set(`${exp}:${e.sourceName}`, e.id);
  }
  for (const p of await load(exp)) {
    const id = ids.get(`${exp}:${p.name}`);
    if (!id) continue; // not shipped (excluded or replaced)
    let depth = 0;
    let outside = 0;
    const at = new Vector3();
    const v = new Vector3();
    const n = p.positions.length / 3;
    for (let i = 0; i < n; i++) {
      v.fromArray(p.positions, i * 3);
      const d = signed(v);
      if (d > MIN_DEPTH) {
        outside++;
        at.add(v);
        depth = Math.max(depth, d);
      }
    }
    if (!outside) continue;
    rows.push({
      exp,
      name: p.name,
      id,
      depth,
      outside,
      total: n,
      at: at.divideScalar(outside),
    });
  }
}
rows.sort((a, b) => b.depth - a.depth);

const where = (v: Vector3) => {
  const side = Math.abs(v.x) < 0.02 ? "midline" : v.x > 0 ? "left" : "right";
  return `y ${v.y.toFixed(2)} m, ${side}`;
};
const lines = [
  `# What crosses the skin: ${species}`,
  "",
  "Generated by `pnpm assets:check:skin` (owner review 7, ADR 0036). Vertices of shipped meshes of",
  "every other system that lie outside the skin surface (fused skin and auricles), by exact distance",
  "to the nearest skin triangle. Nothing is moved: while the skin is opaque the app hides these",
  `crossings with a display effect. Crossings under ${MIN_DEPTH * 1000} mm are not listed.`,
  "",
  `${rows.length} meshes cross the skin; the deepest reaches ${((rows[0]?.depth ?? 0) * 1000).toFixed(1)} mm out.`,
  "",
  "| Structure | Source export | Deepest outside | Vertices outside | Where (centre of the crossing) |",
  "| --- | --- | --- | --- | --- |",
  ...rows.map(
    (r) =>
      `| ${r.name} (\`${r.id}\`) | ${r.exp} | ${(r.depth * 1000).toFixed(2)} mm | ${r.outside} of ${r.total} | ${where(r.at)} |`,
  ),
  "",
];
writeFileSync(
  path.join(root, `assets-pipeline/reports/${species}.skin.summary.md`),
  lines.join("\n"),
);
console.log(lines.slice(7).join("\n"));
