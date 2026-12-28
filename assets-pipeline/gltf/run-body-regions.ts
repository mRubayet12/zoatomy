/**
 * Body regions for the exploded view (owner review 8, ADR 0040). After the chunks are built, gives
 * every structure with a mesh one region of the species' `bodyRegions`:
 * 1. a source group that names the region (e.g. "Anterior compartment of arm"), else
 * 2. the region most of its vertices fall in, each vertex taking the region of its nearest
 *    reference bone, with the trunk split at the diaphragm and the pelvic brim.
 * Also records its share in that region (spanning structures fade in the exploded view) and, for
 * joint parts and teeth, the bones they touch (they move with them).
 * Writes out/<species>/body-regions.json and reports/<species>.body-regions.summary.md.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptDecoder } from "meshoptimizer";
import { BufferGeometry, Float32BufferAttribute, Ray, Vector3, DoubleSide } from "three";
import { MeshBVH } from "three-mesh-bvh";
import { parse } from "yaml";
import { SpeciesManifestSchema, StructureSchema } from "@zoatomy/anatomy-schema";
import {
  brimPlane,
  followBones,
  mainRegion,
  sided,
  trunkRegion,
  type Vec3,
} from "./bodyRegions.ts";

const ROOT = path.resolve(import.meta.dirname, "../..");
const SAMPLES = 240;
const CONTACT = 0.002; // m: a joint part touches a bone within this distance

async function main(speciesId: string) {
  const dir = path.join(ROOT, "content/species", speciesId);
  const manifest = SpeciesManifestSchema.parse(
    parse(readFileSync(path.join(dir, "species.yaml"), "utf8")),
  );
  const cfg = manifest.bodyRegions;
  const outDir = path.join(ROOT, "assets-pipeline/out", speciesId);
  if (!cfg || !existsSync(outDir)) return;
  const structures = readdirSync(path.join(dir, "structures"))
    .filter((f) => f.endsWith(".yaml"))
    .flatMap((f) =>
      (parse(readFileSync(path.join(dir, "structures", f), "utf8")) as unknown[]).map((s) =>
        StructureSchema.parse(s),
      ),
    );
  const byId = new Map(structures.map((s) => [s.id as string, s]));
  const parentsOf = (id: string) => (byId.get(id)?.parents ?? []).map((p) => p.parent as string);
  const paired = new Map(cfg.regions.map((r) => [r.id, r.paired]));
  const leftX = manifest.anatomicalFrame.left[0] >= 0 ? 1 : -1;

  // Region named by a source group (nearest such ancestor wins).
  const groupRegion = new Map<string, string>();
  for (const g of cfg.fromGroups) for (const n of g.nodes) groupRegion.set(n, g.region);
  const fromGroup = (id: string): string | undefined => {
    const seen = new Set<string>();
    let level = [id];
    while (level.length) {
      const next: string[] = [];
      for (const x of level) {
        if (groupRegion.has(x) && x !== id) return groupRegion.get(x);
        for (const p of parentsOf(x))
          if (!seen.has(p)) {
            seen.add(p);
            next.push(p);
          }
      }
      level = next;
    }
    return undefined;
  };

  // --- Geometry of every structure (world space) ------------------------------------------------
  await MeshoptDecoder.ready;
  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ "meshopt.decoder": MeshoptDecoder });
  const geo = new Map<string, { v: Float32Array; idx: Uint32Array }>();
  for (const f of readdirSync(outDir).filter((f) => f.endsWith(".glb") && !f.includes(".lite."))) {
    const doc = await io.read(path.join(outDir, f));
    for (const n of doc.getRoot().listNodes()) {
      const mesh = n.getMesh();
      const id = n.getName();
      if (!mesh || id.includes("~lod") || !byId.has(id)) continue;
      const wm = n.getWorldMatrix();
      const v: number[] = [];
      const idx: number[] = [];
      for (const p of mesh.listPrimitives()) {
        const a = p.getAttribute("POSITION")!;
        const base = v.length / 3;
        const e = [0, 0, 0];
        for (let i = 0; i < a.getCount(); i++) {
          a.getElement(i, e);
          for (let k = 0; k < 3; k++)
            v.push(wm[k]! * e[0]! + wm[4 + k]! * e[1]! + wm[8 + k]! * e[2]! + wm[12 + k]!);
        }
        const ia = p.getIndices()!.getArray()!;
        for (let i = 0; i < ia.length; i++) idx.push(base + ia[i]!);
      }
      const prev = geo.get(id);
      if (prev) {
        const b = prev.v.length / 3;
        geo.set(id, {
          v: Float32Array.from([...prev.v, ...v]),
          idx: Uint32Array.from([...prev.idx, ...idx.map((i) => i + b)]),
        });
      } else geo.set(id, { v: Float32Array.from(v), idx: Uint32Array.from(idx) });
    }
  }

  // --- Reference bones: one BVH, each triangle knows its bone and region ------------------------
  const followRx = cfg.follow.map((f) => ({
    rx: new RegExp(f.pattern),
    max: f.max,
    bones: f.bones ? new RegExp(f.bones) : null,
  }));
  const isFollower = (id: string) => followRx.some((f) => f.rx.test(id));
  const boneRules = cfg.bones.map((b) => ({ region: b.region, rx: new RegExp(b.pattern) }));
  const pos: number[] = [];
  const triBone: string[] = [];
  const triRegion: string[] = [];
  const boneTris: number[] = [];
  for (const [id, g] of geo) {
    const rule = boneRules.find((r) => r.rx.test(id));
    if (!rule) continue;
    const s = byId.get(id)!;
    const cx = g.v.reduce((a, x, i) => (i % 3 === 0 ? a + x : a), 0) / (g.v.length / 3);
    const side =
      s.laterality === "left" ? 1 : s.laterality === "right" ? -1 : cx * leftX >= 0 ? 1 : -1;
    const region = sided(rule.region, paired.get(rule.region) ?? false, side, 1);
    for (let t = 0; t < g.idx.length; t += 3) {
      for (let k = 0; k < 3; k++) {
        const i = g.idx[t + k]!;
        pos.push(g.v[i * 3]!, g.v[i * 3 + 1]!, g.v[i * 3 + 2]!);
      }
      triBone.push(id);
      triRegion.push(region);
      boneTris.push(isFollower(id) ? 0 : 1);
    }
  }
  const boneGeo = new BufferGeometry();
  boneGeo.setAttribute("position", new Float32BufferAttribute(pos, 3));
  const bones = new MeshBVH(boneGeo);
  // The BVH reorders the triangles (through an index it builds): map back to the original ones.
  const order = boneGeo.getIndex()!;
  const tri = (fi: number) => Math.floor(order.getX(fi * 3) / 3);
  const hit = { point: new Vector3(), distance: 0, faceIndex: 0 };

  // --- Trunk landmarks ---------------------------------------------------------------------------
  const t = cfg.trunk;
  let diaphragm: MeshBVH | null = null;
  let brim: ((p: Vec3) => number) | null = null;
  let promontoryZ = -Infinity;
  if (t) {
    const d = geo.get(t.diaphragm);
    if (d) {
      const g = new BufferGeometry();
      g.setAttribute("position", new Float32BufferAttribute(d.v, 3));
      g.setIndex([...d.idx]);
      diaphragm = new MeshBVH(g);
    }
    const sac = geo.get(t.sacrum);
    const sym = geo.get(t.symphysis);
    if (sac && sym) {
      // Promontory: the sacrum's highest point near the midline, its front-most there.
      const pts = (g: { v: Float32Array }) =>
        Array.from(
          { length: g.v.length / 3 },
          (_, i) => [g.v[i * 3]!, g.v[i * 3 + 1]!, g.v[i * 3 + 2]!] as Vec3,
        );
      const mid = pts(sac).filter((p) => Math.abs(p[0]) < 0.01);
      const top = Math.max(...mid.map((p) => p[1]));
      const prom = mid.filter((p) => p[1] > top - 0.006).reduce((a, b) => (b[2] > a[2] ? b : a));
      const symTop = pts(sym).reduce((a, b) => (b[1] > a[1] ? b : a));
      brim = brimPlane(prom, symTop);
      promontoryZ = prom[2];
      console.log(
        `  pelvic brim: promontory (${prom.map((x) => x.toFixed(3)).join(", ")}), symphysis top (${symTop.map((x) => x.toFixed(3)).join(", ")})`,
      );
    }
  }
  const up = new Vector3(0, 1, 0);
  const down = new Vector3(0, -1, 0);
  const ray = new Ray();
  const diaphragmSide = (p: Vector3): "above-point" | "below-point" | null => {
    if (!diaphragm) return null;
    if (diaphragm.raycastFirst(ray.set(p, up), DoubleSide)) return "above-point";
    if (diaphragm.raycastFirst(ray.set(p, down), DoubleSide)) return "below-point";
    return null;
  };

  // --- Each structure ---------------------------------------------------------------------------
  const out: Record<string, { r: string; s: number; f?: string[] }> = {};
  const disagree: string[] = [];
  const p = new Vector3();
  for (const [id, g] of geo) {
    const s = byId.get(id)!;
    const n = g.v.length / 3;
    const step = Math.max(1, Math.floor(n / SAMPLES));
    const votes = new Map<string, number>();
    const touches = new Map<string, number>();
    let samples = 0;
    const follower = isFollower(id);
    // A reference bone is in its own region (teeth also look for the bone they sit in).
    const own = boneRules.find((r) => r.rx.test(id));
    if (own && !follower) {
      const cx = g.v.reduce((a, x, i) => (i % 3 === 0 ? a + x : a), 0) / n;
      const side = s.laterality === "left" ? 1 : s.laterality === "right" ? -1 : cx * leftX;
      out[id] = { r: sided(own.region, paired.get(own.region) ?? false, side, 1), s: 1 };
      continue;
    }
    for (let i = 0; i < n; i += step) {
      p.set(g.v[i * 3]!, g.v[i * 3 + 1]!, g.v[i * 3 + 2]!);
      samples++;
      // Nearest reference bone other than itself (and, for followers, other followers).
      let r: string | undefined;
      let b: string | undefined;
      let dist = Infinity;
      const res = bones.closestPointToPoint(p, hit);
      if (res) {
        r = triRegion[tri(res.faceIndex)];
        b = triBone[tri(res.faceIndex)];
        dist = res.distance;
      }
      if (b === id || (follower && b && isFollower(b))) {
        // Search again without this structure: a coarse fallback, by shapecast over nearby triangles.
        let best = Infinity;
        bones.shapecast({
          intersectsBounds: (box) => box.distanceToPoint(p) < Math.min(best, 0.05),
          intersectsTriangle: (shape, fi) => {
            const ti = tri(fi);
            const bid = triBone[ti]!;
            if (bid === id || (follower && isFollower(bid)) || !boneTris[ti]) return false;
            const q = shape.closestPointToPoint(p, new Vector3());
            const d = q.distanceTo(p);
            if (d < best) {
              best = d;
              r = triRegion[ti];
              b = bid;
            }
            return false;
          },
        });
        dist = best;
      }
      if (!r) continue;
      if (t) {
        const below = !!brim && p.z > promontoryZ - 0.01 && brim([p.x, p.y, p.z]) < 0;
        // The diaphragm itself takes its nearest bone's region (it would test against itself).
        r = trunkRegion(r, t, id === t.diaphragm ? null : diaphragmSide(p), below);
      }
      votes.set(r, (votes.get(r) ?? 0) + 1);
      if (follower && b && dist <= CONTACT && !isFollower(b))
        touches.set(b, (touches.get(b) ?? 0) + 1);
    }
    const vote = mainRegion(votes);
    let region = vote.region;
    if (own) {
      const cx = g.v.reduce((a, x, i) => (i % 3 === 0 ? a + x : a), 0) / n;
      region = sided(
        own.region,
        paired.get(own.region) ?? false,
        s.laterality === "right" ? -1 : s.laterality === "left" ? 1 : cx * leftX,
        1,
      );
    }
    const named = own ? undefined : fromGroup(id);
    if (named) {
      const cx = g.v.reduce((a, x, i) => (i % 3 === 0 ? a + x : a), 0) / n;
      const side = s.laterality === "left" ? 1 : s.laterality === "right" ? -1 : cx * leftX;
      const fromSource = sided(named, paired.get(named) ?? false, side, 1);
      if (fromSource !== region)
        disagree.push(
          `${id}: source group says ${fromSource}, its vertices ${region} (${Math.round(vote.share * 100)} %)`,
        );
      region = fromSource;
    }
    const share = (votes.get(region) ?? 0) / Math.max(1, samples);
    const rule = follower ? followRx.find((x) => x.rx.test(id))! : null;
    const f = rule
      ? followBones(
          rule.bones ? new Map([...touches].filter(([b]) => rule.bones!.test(b))) : touches,
          samples,
          rule.max ?? 4,
        )
      : [];
    out[id] = { r: region, s: Math.round(share * 100) / 100, ...(f.length ? { f } : {}) };
  }

  writeFileSync(
    path.join(outDir, "body-regions.json"),
    JSON.stringify({ schema: 1, speciesId, structures: out }) + "\n",
  );
  // --- Report --------------------------------------------------------------------------------------
  const counts = new Map<string, number>();
  for (const v of Object.values(out)) counts.set(v.r, (counts.get(v.r) ?? 0) + 1);
  const spans = Object.entries(out)
    .filter(([, v]) => v.s < cfg.spanShare)
    .sort((a, b) => a[1].s - b[1].s);
  const noFollow = Object.entries(out).filter(([id, v]) => isFollower(id) && !v.f?.length);
  const lines = [
    `# Body regions: ${speciesId}`,
    "",
    "Generated by `gltf/run-body-regions.ts` (owner review 8, ADR 0040). Method: a source group that",
    "names the region; else the region of the reference bones nearest to most of the structure's",
    "vertices, with the trunk split at the diaphragm and the pelvic brim.",
    "",
    `- Structures with a region: ${Object.keys(out).length}`,
    ...[...counts].sort().map(([r, c]) => `  - ${r}: ${c}`),
    `- Spanning (under ${Math.round(cfg.spanShare * 100)} % in their main region; they fade in the exploded view): ${spans.length}`,
    `- Source group and vertices disagree (the source group is used): ${disagree.length}`,
    `- Joint parts or teeth touching no bone within ${CONTACT * 1000} mm: ${noFollow.length}`,
    "",
    "## Uncertain: spanning structures",
    "",
    ...spans.map(([id, v]) => `- ${id}: ${v.r}, ${Math.round(v.s * 100)} %`),
    "",
    "## Uncertain: source group and vertices disagree",
    "",
    ...disagree.map((d) => `- ${d}`),
    "",
    "## Joint parts or teeth touching no bone",
    "",
    ...noFollow.map(([id, v]) => `- ${id} (${v.r})`),
    "",
  ];
  writeFileSync(
    path.join(ROOT, "assets-pipeline/reports", `${speciesId}.body-regions.summary.md`),
    lines.join("\n"),
  );
  console.log(
    `Body regions for ${speciesId}: ${Object.keys(out).length} structures, ${spans.length} spanning, ${disagree.length} source/vertex disagreements, ${noFollow.length} followers without a bone`,
  );
}

for (const id of readdirSync(path.join(ROOT, "content/species")).filter((d) => !d.startsWith("_")))
  await main(id);
