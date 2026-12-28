/**
 * Placement checks (sources/placement.yaml; owner review 2026-12-24, ADR 0030): for each subject,
 * how deep it goes into each closed neighbour and how far it floats from the nearest neighbour.
 * Reads the raw exports in .cache/raw (needs the imports; not run in CI). Prints a table and writes
 * reports/<species>.placement.summary.md and reports/<species>.placement.json (for screenshots).
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { NodeIO, type Document, type Node } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import {
  Box3,
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  Ray,
  Raycaster,
  Vector3,
} from "three";
import { MeshBVH } from "three-mesh-bvh";
import { parse } from "yaml";
import { z } from "zod";

const root = path.resolve(import.meta.dirname, "../..");
const Sel = z.object({ export: z.string(), pattern: z.string() });
const Config = z.object({
  species: z.string(),
  threshold: z.number(),
  checks: z.array(
    z.object({
      name: z.string(),
      combine: z.string().optional(),
      subjects: Sel,
      neighbours: z.array(Sel),
    }),
  ),
});
const cfg = Config.parse(
  parse(readFileSync(path.join(root, "assets-pipeline/sources/placement.yaml"), "utf8")),
);
const rawDir = path.join(root, ".cache/raw", cfg.species);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);

type Part = {
  name: string;
  export: string;
  positions: Float32Array;
  index: Uint32Array;
  box: Box3;
  closed: boolean;
  bvh?: MeshBVH;
  mesh?: Mesh;
};
const parts = new Map<string, Part[]>();
async function load(exp: string): Promise<Part[]> {
  if (parts.has(exp)) return parts.get(exp)!;
  const file = path.join(rawDir, `${exp}.glb`);
  if (!existsSync(file)) throw new Error(`${file} missing: run the imports first`);
  const doc: Document = await io.read(file);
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
    const positions = Float32Array.from(pos);
    const box = new Box3();
    for (let i = 0; i < positions.length; i += 3)
      box.expandByPoint(new Vector3(positions[i], positions[i + 1], positions[i + 2]));
    out.push({
      name,
      export: exp,
      positions,
      index: Uint32Array.from(idx),
      box,
      closed: openEdges(positions, idx) === 0,
    });
  }
  parts.set(exp, out);
  return out;
}
/** Open edges after welding coincident vertices (0 = closed). */
function openEdges(p: Float32Array, idx: number[]): number {
  const key = new Map<string, number>();
  const id = (v: number) => {
    const k = `${Math.round(p[v * 3]! * 1e5)},${Math.round(p[v * 3 + 1]! * 1e5)},${Math.round(p[v * 3 + 2]! * 1e5)}`;
    let g = key.get(k);
    if (g === undefined) key.set(k, (g = key.size));
    return g;
  };
  const e = new Map<string, number>();
  for (let t = 0; t < idx.length; t += 3) {
    const v = [id(idx[t]!), id(idx[t + 1]!), id(idx[t + 2]!)];
    for (let k = 0; k < 3; k++) {
      const a = v[k]!,
        b = v[(k + 1) % 3]!;
      const kk = a < b ? `${a},${b}` : `${b},${a}`;
      e.set(kk, (e.get(kk) ?? 0) + 1);
    }
  }
  let n = 0;
  for (const c of e.values()) if (c === 1) n++;
  return n;
}
function prepare(p: Part) {
  if (p.bvh) return;
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(p.positions, 3));
  g.setIndex(new BufferAttribute(p.index, 1));
  p.bvh = new MeshBVH(g);
  p.mesh = new Mesh(g, new MeshBasicMaterial({ side: DoubleSide }));
  p.mesh.geometry.boundsTree = p.bvh;
}
const rc = new Raycaster();
const dirs = [
  new Vector3(1, 0.013, 0.007).normalize(),
  new Vector3(-0.011, 1, 0.017).normalize(),
  new Vector3(0.019, -0.007, 1).normalize(),
];
/** Inside a closed part: majority of three ray-parity tests. */
function inside(p: Part, v: Vector3): boolean {
  let votes = 0;
  for (const d of dirs) {
    rc.ray = new Ray(v, d);
    rc.firstHitOnly = false;
    const hits = p.bvh!.raycast(rc.ray, DoubleSide);
    if (hits.length % 2 === 1) votes++;
  }
  return votes >= 2;
}
const target = { point: new Vector3(), distance: 0, faceIndex: 0 };
function distance(p: Part, v: Vector3): number {
  p.bvh!.closestPointToPoint(v, target);
  return target.distance;
}

type Row = {
  check: string;
  subject: string;
  ids: string[];
  overlap: { with: string; withId?: string | undefined; depth: number; share: number } | null;
  gap: number;
  nearest: string;
};
const rows: Row[] = [];
const idOf = new Map<string, string>();
for (const exp of [
  "skeletal",
  "muscular",
  "hubmap-urinary",
  "digestive",
  "lymphatic",
  "endocrine",
  "hubmap-prostate",
]) {
  const f = path.join(rawDir, `${exp}.chunks.json`);
  if (!existsSync(f)) continue;
  const c = JSON.parse(readFileSync(f, "utf8")) as
    | { chunks: Record<string, { sourceName: string; id: string }[]> }
    | { plan?: { sourceName: string; id: string }[] };
  const lists = "chunks" in c ? Object.values(c.chunks) : [];
  for (const l of lists) for (const e of l) idOf.set(`${exp}:${e.sourceName}`, e.id);
}

for (const check of cfg.checks) {
  const subjectParts = (await load(check.subjects.export)).filter((p) =>
    new RegExp(check.subjects.pattern).test(p.name),
  );
  const groups = check.combine
    ? [{ name: check.combine, members: subjectParts }]
    : subjectParts.map((p) => ({ name: p.name, members: [p] }));
  const neighbourPool: Part[] = [];
  for (const n of check.neighbours)
    neighbourPool.push(...(await load(n.export)).filter((p) => new RegExp(n.pattern).test(p.name)));
  for (const g of groups) {
    const mine = new Set(g.members);
    const box = new Box3();
    g.members.forEach((m) => box.union(m.box));
    const near = neighbourPool.filter(
      (p) =>
        !mine.has(p) &&
        p.box.clone().expandByScalar(0.03).intersectsBox(box) &&
        !(check.subjects.export === p.export && subjectParts.includes(p) && check.combine),
    );
    near.forEach(prepare);
    // Sample up to 1500 subject vertices.
    const verts: Vector3[] = [];
    for (const m of g.members) {
      const step = Math.max(1, Math.floor(m.positions.length / 3 / (1500 / g.members.length)));
      for (let i = 0; i < m.positions.length / 3; i += step)
        verts.push(new Vector3(m.positions[i * 3], m.positions[i * 3 + 1], m.positions[i * 3 + 2]));
    }
    let worst: Row["overlap"] = null;
    for (const p of near.filter((x) => x.closed)) {
      if (!p.box.clone().expandByScalar(0.001).intersectsBox(box)) continue;
      let n = 0,
        depth = 0;
      for (const v of verts) {
        if (!p.box.containsPoint(v) || !inside(p, v)) continue;
        n++;
        depth = Math.max(depth, distance(p, v));
      }
      if (n && (!worst || depth > worst.depth))
        worst = {
          with: `${p.name} (${p.export})`,
          withId: idOf.get(`${p.export}:${p.name}`),
          depth,
          share: n / verts.length,
        };
    }
    let gap = Infinity,
      nearest = "—";
    for (const p of near) {
      for (const v of verts) {
        const d = distance(p, v);
        if (d < gap) {
          gap = d;
          nearest = `${p.name} (${p.export})`;
        }
        if (gap < 1e-4) break;
      }
    }
    const ids = g.members
      .map((m) => idOf.get(`${m.export}:${m.name}`))
      .filter((x): x is string => !!x);
    rows.push({ check: check.name, subject: g.name, ids, overlap: worst, gap, nearest });
  }
}

const t = cfg.threshold;
const flagged = rows.filter((r) => (r.overlap && r.overlap.depth > t) || r.gap > t);
const mm = (v: number) =>
  Number.isFinite(v) ? `${(v * 1000).toFixed(1)} mm` : "no neighbour within 3 cm";
console.log(`${rows.length} structures checked; ${flagged.length} over ${t * 1000} mm`);
for (const r of flagged)
  console.log(
    `  ${r.check}: ${r.subject}: ${r.overlap && r.overlap.depth > t ? `into ${r.overlap.with} by ${mm(r.overlap.depth)} (${(100 * r.overlap.share).toFixed(1)} % of vertices)` : ""}${r.gap > t ? `floats ${mm(r.gap)} from ${r.nearest}` : ""}`,
  );
const lines = [
  `# Placement checks: ${cfg.species}`,
  "",
  `Structures that should touch their neighbours without going into them (sources/placement.yaml, ADR 0030). Listed: anything going more than ${t * 1000} mm into a closed neighbour, or floating more than ${t * 1000} mm from the nearest one. Measured on the raw exports.`,
  "",
  ...cfg.checks.map(
    (c) =>
      `- ${c.name}: ${rows.filter((r) => r.check === c.name).length} checked, ${flagged.filter((r) => r.check === c.name).length} listed`,
  ),
  "",
  "| Check | Structure | Goes into | Depth | Share | Floats (gap to nearest) | Nearest |",
  "| ----- | --------- | --------- | ----- | ----- | ----------------------- | ------- |",
  ...flagged.map(
    (r) =>
      `| ${r.check} | ${r.subject} | ${r.overlap && r.overlap.depth > t ? r.overlap.with : "—"} | ${r.overlap && r.overlap.depth > t ? mm(r.overlap.depth) : "—"} | ${r.overlap && r.overlap.depth > t ? `${(100 * r.overlap.share).toFixed(1)} %` : "—"} | ${r.gap > t ? mm(r.gap) : "—"} | ${r.nearest} |`,
  ),
  "",
];
writeFileSync(
  path.join(root, `assets-pipeline/reports/${cfg.species}.placement.summary.md`),
  lines.join("\n"),
);
writeFileSync(
  path.join(root, `assets-pipeline/reports/${cfg.species}.placement.json`),
  JSON.stringify({ threshold: t, rows }, null, 1),
);
