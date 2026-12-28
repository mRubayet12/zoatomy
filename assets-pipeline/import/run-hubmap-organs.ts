/**
 * Imports HuBMAP HRA v2.0 organ sets (CC BY 4.0; D-10, ADR 0022) into the Z-Anatomy body.
 * Run with `pnpm assets:import:organs [set…]` after `pnpm assets:import` (which provides the
 * skeleton, vessels and muscles the organs are placed against). Settings: `organSets` in
 * `sources/hubmap-hra.yaml`.
 *
 * Per set:
 * 1. Verifies the pinned download and crosswalk, takes the set's source subtree, bakes world
 *    transforms.
 * 2. Places each part with a translation + uniform scale fitted on landmark bones (HuBMAP's own
 *    skeleton → ours), per rigid group; optionally a small shift per group so target structures of
 *    ours lie inside (organFit.ts); parts that span two groups (the ureters) bend smoothly.
 * 3. Measures clearance against neighbouring bones and muscles (reported, not corrected).
 * 4. Writes a raw GLB + chunk plan for `pnpm assets:build`, the catalog YAML, a stable ID map and an
 *    import summary.
 *
 * Names: the source's node names (groups: the crosswalk label when there is one), a few documented
 * overrides in the config, crosswalk labels as synonyms, UBERON IDs from the crosswalk. Latin names
 * and TA2 codes only from exact English matches in Z-Anatomy's TA2.csv. Nothing is invented.
 */
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Document, NodeIO, type Node } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { parse, stringify } from "yaml";
import { z } from "zod";
import {
  applyTranslationScale,
  areaCentroid,
  fieldVolume,
  fitTranslationScale,
  penetration,
  refineShift,
  sampleField,
  smoothstep,
  solidField,
  type TranslationScale,
  type Vec3,
} from "./organFit.ts";
import { organPartName, sideless } from "./organNames.ts";
import { simplifyToCap } from "../gltf/lod.ts";
import { localPlaneSplit } from "./localSplit.ts";
import { parseTa2, slug } from "./zanatomy.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const rel = (p: string) => path.join(ROOT, p);
const SPECIES = "homo-sapiens";
const mm = (m: number) => (m * 1000).toFixed(1);

const OrganSet = z.object({
  root: z.string(),
  system: z.string(),
  /** The set's root becomes this system root group… */
  rootId: z.string().optional(),
  /** …or the set joins an existing group (e.g. a system imported from Z-Anatomy), without its root. */
  parent: z.string().optional(),
  /** Source subtrees left out (by node name), with the reason. */
  excludeNodes: z.array(z.object({ node: z.string(), reason: z.string() })).default([]),
  /** Part names from the node name (default) or from the crosswalk label when there is one. */
  partNames: z.enum(["node", "crosswalk"]).default("node"),
  idPrefix: z.string(),
  chunk: z.string(),
  depthLayer: z.string(),
  lod: z.object({ ratio: z.number(), maxError: z.number(), minTriangles: z.number().int() }),
  names: z.record(z.string(), z.string()).default({}),
  materials: z.array(z.object({ match: z.string(), preset: z.string() })).min(1),
  /**
   * Further systems for some nodes (regex on the source node name, groups included), so a shared
   * structure belongs to both systems instead of being duplicated (e.g. the male urethra).
   */
  /**
   * Parts with more triangles than this are simplified on import (meshoptimizer, borders locked),
   * e.g. HuBMAP's over-tessellated prostatic utricle and ducts (owner, 2026-12-24).
   */
  maxPartTriangles: z.number().int().positive().optional(),
  /**
   * Parts divided by a plane after placement: whole triangles beyond it (centroid on the normal's
   * side) become a separate part, `name`. No vertex moves and nothing is added (owner, 2026-12-24).
   */
  /**
   * Nodes whose source side labels contradict their position (`<node>_L` lies on the subject's
   * right): their _L and _R suffixes are swapped as they are read, so names, laterality, IDs and
   * exclusions follow the body. Each entry needs a reason (in the import summary).
   */
  swapSides: z.array(z.object({ node: z.string(), reason: z.string() })).optional(),
  /** Parts hung directly under an existing structure (any source), by final part name. */
  parentIds: z.record(z.string(), z.string()).optional(),
  splitParts: z
    .array(
      z.object({
        node: z.string(),
        point: z.tuple([z.number(), z.number(), z.number()]),
        normal: z.tuple([z.number(), z.number(), z.number()]),
        name: z.string(),
        /** New name for the part that stays on the near side (e.g. the other side's copy). */
        keepName: z.string().optional(),
        /** Leave the far part out entirely (the reason goes in the import summary). */
        drop: z.string().optional(),
        /** Cut only within this distance of `point`; the rest follows by connectivity (for
         * tubes that cross the infinite plane again further away; localSplit.ts). */
        radius: z.number().positive().optional(),
      }),
    )
    .optional(),
  /**
   * Parts made of disconnected pieces, one per side: the piece with the larger mean x (the
   * subject's left) becomes `left`, the other `right`. Nothing moves or is added.
   */
  splitIslands: z
    .array(z.object({ node: z.string(), left: z.string(), right: z.string() }))
    .optional(),
  /** Extra synonyms by part name (with a cited source in the structure's sources). */
  synonyms: z
    .array(z.object({ node: z.string(), add: z.array(z.string()).min(1), source: z.string() }))
    .optional(),
  /** Short caveats shown in the info panel, keyed by source node name, each with its sources. */
  notes: z
    .array(z.object({ node: z.string(), text: z.string(), sources: z.array(z.string()).min(1) }))
    .optional(),
  alsoSystems: z
    .array(z.object({ match: z.string(), systems: z.array(z.string()).min(1) }))
    .optional(),
  placement: z.object({
    frames: z.record(z.string(), z.array(z.tuple([z.string(), z.string()])).min(2)),
    groups: z
      .array(
        z.object({
          id: z.string(),
          /**
           * One frame, or two blended by height: `from` at and above the area centroid of the
           * `top` landmark (a source node), `to` at and below `bottom`, smooth in between.
           */
          frame: z.union([
            z.string(),
            z.object({ from: z.string(), to: z.string(), top: z.string(), bottom: z.string() }),
          ]),
          nodes: z.array(z.string()).min(1),
          refine: z
            .object({
              solid: z.array(z.string()).min(1),
              close: z.number().int().nonnegative(),
              targets: z.object({ system: z.string(), names: z.array(z.string()).min(1) }),
              margin: z.number(),
              maxShift: z.number().positive(),
            })
            .optional(),
          // A fixed translation in metres, used instead of `refine` (owner review 12: the targets
          // the kidneys were fitted to are no longer imported; the shift they gave is kept).
          shift: z.tuple([z.number(), z.number(), z.number()]).optional(),
        }),
      )
      .min(1),
    blends: z
      .array(
        z.object({
          node: z.string(),
          from: z.string(),
          to: z.string(),
          topOf: z.string(),
          bottomOf: z.string(),
        }),
      )
      .default([]),
    clearance: z
      .array(
        z.object({
          group: z.string().optional(),
          blend: z.string().optional(),
          /** Only the parts under these source nodes (with `group`). */
          nodes: z.array(z.string()).optional(),
          /** Label in the report (default: the group or blend). */
          label: z.string().optional(),
          neighbours: z.record(z.string(), z.array(z.string())),
        }),
      )
      .default([]),
  }),
});
const Config = z.object({
  registryId: z.string(),
  archive: z.object({ path: z.string(), sha256: z.string(), member: z.string() }),
  crosswalk: z.object({ path: z.string(), sha256: z.string() }),
  unpackTo: z.string(),
  organSets: z.record(z.string(), OrganSet),
});
type OrganSetConfig = z.infer<typeof OrganSet>;

function verify(file: string, sha256: string, what: string) {
  if (!existsSync(file)) throw new Error(`${what}: missing ${file}`);
  const got = createHash("sha256").update(readFileSync(file)).digest("hex");
  if (got !== sha256) throw new Error(`${what}: checksum mismatch (${file})`);
}

/** Every crosswalk row, by source node name (rows outside organ groups have "-" as the group). */
function crosswalkByNode(csv: string) {
  const out = new Map<string, { label: string; uberon?: string }>();
  for (const line of csv.split(/\r?\n/)) {
    const c = line.split(",");
    const node = (c[2] ?? "").trim();
    if (!/^VH_[MF]_/.test(node) || out.has(node)) continue;
    const label = (c[3] ?? "").trim();
    const onto = (c[4] ?? "").trim();
    out.set(node, {
      label: label === "-" ? "" : label,
      ...(onto.startsWith("UBERON:") ? { uberon: onto } : {}),
    });
  }
  return out;
}

/** World-space triangle soup of the nodes whose (source) name passes `test`. */
function triangles(doc: Document, test: (name: string) => boolean, map?: (p: Vec3) => Vec3) {
  const out: number[] = [];
  for (const n of doc.getRoot().listNodes()) {
    const name = (n.getExtras() as { sourceName?: string }).sourceName ?? n.getName();
    if (!n.getMesh() || !test(name)) continue;
    const wm = n.getWorldMatrix();
    for (const p of n.getMesh()!.listPrimitives()) {
      const a = p.getAttribute("POSITION")!;
      const idx = p.getIndices()?.getArray();
      const v = [0, 0, 0];
      const world = (i: number) => {
        a.getElement(i, v);
        const w: Vec3 = [
          wm[0] * v[0]! + wm[4] * v[1]! + wm[8] * v[2]! + wm[12],
          wm[1] * v[0]! + wm[5] * v[1]! + wm[9] * v[2]! + wm[13],
          wm[2] * v[0]! + wm[6] * v[1]! + wm[10] * v[2]! + wm[14],
        ];
        return map ? map(w) : w;
      };
      const count = idx ? idx.length : a.getCount();
      for (let t = 0; t < count; t++) out.push(...world(idx ? idx[t]! : t));
    }
  }
  return Float64Array.from(out);
}

/** Area-weighted vertex normals (for parts whose shape changed). */
function vertexNormals(pos: Float32Array, ind: Uint32Array) {
  const n = new Float32Array(pos.length);
  for (let t = 0; t < ind.length; t += 3) {
    const [a, b, c] = [ind[t]! * 3, ind[t + 1]! * 3, ind[t + 2]! * 3];
    const ux = pos[b]! - pos[a]!,
      uy = pos[b + 1]! - pos[a + 1]!,
      uz = pos[b + 2]! - pos[a + 2]!;
    const vx = pos[c]! - pos[a]!,
      vy = pos[c + 1]! - pos[a + 1]!,
      vz = pos[c + 2]! - pos[a + 2]!;
    const nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    for (const i of [a, b, c]) {
      n[i] = n[i]! + nx;
      n[i + 1] = n[i + 1]! + ny;
      n[i + 2] = n[i + 2]! + nz;
    }
  }
  for (let i = 0; i < n.length; i += 3) {
    const l = Math.hypot(n[i]!, n[i + 1]!, n[i + 2]!) || 1;
    n[i] = n[i]! / l;
    n[i + 1] = n[i + 1]! / l;
    n[i + 2] = n[i + 2]! / l;
  }
  return n;
}

type Part = {
  name: string;
  /** Source node name of the group it sits in. */
  parent: string;
  side?: "left" | "right";
  positions: Float32Array<ArrayBuffer>;
  normals: Float32Array<ArrayBuffer> | null;
  indices: Uint32Array<ArrayBuffer>;
  /** Ancestor chain (source node names), nearest first. */
  ancestors: string[];
};
type Group = { name: string; parent: string | null; side?: "left" | "right" };

async function importSet(
  setId: string,
  set: OrganSetConfig,
  cfg: z.infer<typeof Config>,
  io: NodeIO,
  src: Document,
) {
  const rawDir = rel(`.cache/raw/${SPECIES}`);
  // Output files are "hubmap-<set>.*", so a set can share its system with a Z-Anatomy import
  // (which writes "<system>.*"). Neighbours in other sets are referred to the same way.
  const base = `hubmap-${setId}`;
  const rawDoc = new Map<string, Document>();
  const raw = async (system: string) => {
    if (!rawDoc.has(system)) {
      const f = path.join(rawDir, `${system}.glb`);
      if (!existsSync(f))
        throw new Error(`Missing ${f}: run \`pnpm assets:import\` first (needs ${system}).`);
      rawDoc.set(system, await io.read(f));
    }
    return rawDoc.get(system)!;
  };
  const skeletal = await raw("skeletal");

  // --- Source subtree: groups and baked parts ------------------------------------------------
  const rootNode = src
    .getRoot()
    .listNodes()
    .find((n) => n.getName() === set.root);
  if (!rootNode) throw new Error(`${set.root} not found in ${cfg.archive.member}`);
  const groups: Group[] = [];
  const parts: Part[] = [];
  const excluded = new Set(set.excludeNodes.map((e) => e.node));
  const swapped = new Set((set.swapSides ?? []).map((x) => x.node));
  const nameOf = (n: Node) => {
    const name = n.getName();
    const m = /^(.*)_([LR])$/.exec(name);
    return m && swapped.has(m[1]!) ? `${m[1]}_${m[2] === "L" ? "R" : "L"}` : name;
  };
  if (Boolean(set.rootId) === Boolean(set.parent))
    throw new Error(`${setId}: give exactly one of rootId and parent`);
  const sideOf = (name: string, inherited?: "left" | "right") =>
    organPartName(name, inherited ? { inheritedSide: inherited } : {}).side;
  const visit = (
    n: Node,
    group: string,
    side: "left" | "right" | undefined,
    ancestors: string[],
  ) => {
    const mesh = n.getMesh();
    if (mesh) {
      const prims = mesh.listPrimitives();
      if (prims.length !== 1)
        throw new Error(
          `${n.getName()}: parts with ${prims.length} primitives aren't supported yet.`,
        );
      const prim = prims[0]!;
      const wm = n.getWorldMatrix();
      const pa = prim.getAttribute("POSITION")!;
      const na = prim.getAttribute("NORMAL");
      const count = pa.getCount();
      const positions = new Float32Array(count * 3);
      const normals = na ? new Float32Array(count * 3) : null;
      const v = [0, 0, 0];
      for (let i = 0; i < count; i++) {
        pa.getElement(i, v);
        for (let c = 0; c < 3; c++)
          positions[i * 3 + c] =
            wm[c]! * v[0]! + wm[4 + c]! * v[1]! + wm[8 + c]! * v[2]! + wm[12 + c]!;
        if (na && normals) {
          na.getElement(i, v);
          // Rotation part only (the source transforms are rigid); renormalized.
          const r = [0, 1, 2].map((c) => wm[c]! * v[0]! + wm[4 + c]! * v[1]! + wm[8 + c]! * v[2]!);
          const l = Math.hypot(r[0]!, r[1]!, r[2]!) || 1;
          for (let c = 0; c < 3; c++) normals[i * 3 + c] = r[c]! / l;
        }
      }
      const idx = prim.getIndices();
      const indices = idx
        ? Uint32Array.from(idx.getArray()!)
        : Uint32Array.from({ length: count }, (_, i) => i);
      const ownSide = sideOf(nameOf(n), side);
      parts.push({
        name: nameOf(n),
        parent: group,
        ...(ownSide ? { side: ownSide } : {}),
        positions,
        normals,
        indices,
        ancestors,
      });
    }
    // Children of a mesh node sit beside it (in its group), as in the brain import.
    const container = mesh ? group : n.getName();
    const containerSide = mesh ? side : sideOf(n.getName(), side);
    for (const c of n.listChildren()) {
      if (excluded.has(nameOf(c))) continue;
      const isGroup = !c.getMesh() && c.listChildren().length > 0;
      if (isGroup) {
        const gs = sideOf(c.getName(), containerSide);
        groups.push({ name: c.getName(), parent: container, ...(gs ? { side: gs } : {}) });
      }
      visit(
        c,
        isGroup ? c.getName() : container,
        isGroup ? sideOf(c.getName(), containerSide) : containerSide,
        [c.getName(), ...ancestors],
      );
    }
  };
  groups.push({ name: set.root, parent: null });
  visit(rootNode, set.root, undefined, [set.root]);
  if (new Set(parts.map((p) => p.name)).size !== parts.length)
    throw new Error("Duplicate part names in the source subtree.");

  // --- Simplification of over-tessellated parts ----------------------------------------------
  if (set.maxPartTriangles) {
    const cap = set.maxPartTriangles;
    for (const p of parts) {
      const tris = p.indices.length / 3;
      if (tris <= cap) continue;
      const r = await simplifyToCap(p.positions, p.indices, cap);
      const pos = new Float32Array(r.remap.length * 3);
      const nor = p.normals ? new Float32Array(r.remap.length * 3) : null;
      r.remap.forEach((old, i) => {
        for (let c = 0; c < 3; c++) {
          pos[i * 3 + c] = p.positions[old * 3 + c]!;
          if (nor) nor[i * 3 + c] = p.normals![old * 3 + c]!;
        }
      });
      console.log(
        `  simplified ${p.name}: ${tris} -> ${r.indices.length / 3} triangles (error ${(r.error * 1000).toFixed(2)} mm)`,
      );
      p.positions = pos;
      p.normals = nor;
      p.indices = Uint32Array.from(r.indices);
    }
  }

  // --- Placement ----------------------------------------------------------------------------
  const P = set.placement;
  const frames = new Map<string, TranslationScale>();
  for (const [id, pairs] of Object.entries(P.frames)) {
    const from: Vec3[] = [],
      to: Vec3[] = [];
    for (const [hub, ours] of pairs) {
      const re = new RegExp(`^(?:${hub})$`);
      const h = triangles(src, (n) => re.test(n));
      const o = triangles(skeletal, (n) => n === ours);
      if (!h.length) throw new Error(`Landmark ${hub} not found in HuBMAP`);
      if (!o.length) throw new Error(`Landmark ${ours} not found in our skeleton`);
      from.push(areaCentroid(h));
      to.push(areaCentroid(o));
    }
    frames.set(id, fitTranslationScale(from, to));
  }
  const partByName = new Map(parts.map((p) => [p.name, p]));
  const groupOf = new Map<string, OrganSetConfig["placement"]["groups"][number]>();
  const blendOf = new Map(P.blends.map((b) => [b.node, b]));
  for (const p of parts) {
    if (blendOf.has(p.name)) continue;
    const g = P.groups.find((g) => [p.name, ...p.ancestors].some((a) => g.nodes.includes(a)));
    if (!g) throw new Error(`${p.name}: not covered by any placement group or blend`);
    groupOf.set(p.name, g);
  }
  const shifts = new Map<string, Vec3>();
  const refineReport: string[] = [];
  const landmarkY = (node: string) => {
    const t = triangles(src, (n) => n === node);
    if (!t.length) throw new Error(`Blend landmark ${node} not found in HuBMAP`);
    return areaCentroid(t)[1];
  };
  const blendedGroups = new Set(
    P.groups.filter((g) => typeof g.frame !== "string").map((g) => g.id),
  );
  const placeIn = (gid: string) => {
    const g = P.groups.find((x) => x.id === gid);
    if (!g) throw new Error(`Unknown placement group ${gid}`);
    const frame = (id: string) => {
      const f = frames.get(id);
      if (!f) throw new Error(`${gid}: unknown frame ${id}`);
      return f;
    };
    const s = shifts.get(gid) ?? [0, 0, 0];
    if (typeof g.frame === "string") {
      const f = frame(g.frame);
      return (p: ArrayLike<number>): Vec3 => {
        const q = applyTranslationScale(f, p);
        return [q[0] + s[0], q[1] + s[1], q[2] + s[2]];
      };
    }
    const fa = frame(g.frame.from),
      fb = frame(g.frame.to);
    const top = landmarkY(g.frame.top),
      bottom = landmarkY(g.frame.bottom);
    if (top <= bottom) throw new Error(`${gid}: frame blend top must be above bottom`);
    return (p: ArrayLike<number>): Vec3 => {
      const w = smoothstep(p[1]!, top, bottom);
      const u = applyTranslationScale(fa, p),
        v = applyTranslationScale(fb, p);
      return [0, 1, 2].map((c) => u[c]! + w * (v[c]! - u[c]!) + s[c]!) as Vec3;
    };
  };
  for (const g of P.groups) {
    if (g.shift) {
      if (g.refine) throw new Error(`${g.id}: give either refine or shift, not both`);
      shifts.set(g.id, g.shift);
      refineReport.push(`- ${g.id}: fixed shift (${g.shift.map(mm).join(", ")}) mm`);
      continue;
    }
    if (!g.refine) continue;
    const r = g.refine;
    const place = placeIn(g.id);
    const solidTris = triangles(src, (n) => r.solid.includes(n), place);
    if (!solidTris.length) throw new Error(`${g.id}: refine solid not found`);
    const field = solidField(solidTris, { voxel: 0.001, close: r.close });
    const targetDoc = await raw(r.targets.system);
    const tt = triangles(targetDoc, (n) => r.targets.names.includes(n));
    if (!tt.length)
      throw new Error(`${g.id}: refine targets not found (${r.targets.names.join(", ")})`);
    const pts: Vec3[] = [];
    for (let i = 0; i + 2 < tt.length; i += 27) pts.push([tt[i]!, tt[i + 1]!, tt[i + 2]!]);
    const before = pts.filter((p) => sampleField(field, p) < 0).length / pts.length;
    const res = refineShift(field, pts, { margin: r.margin, maxShift: r.maxShift });
    shifts.set(g.id, res.shift);
    refineReport.push(
      `- ${g.id}: solid ${(fieldVolume(field) * 1e6).toFixed(0)} cm³; shift (${res.shift.map(mm).join(", ")}) mm; ` +
        `${r.targets.names.join(" + ")} inside: ${(before * 100).toFixed(0)} % before, ${(res.inside * 100).toFixed(0)} % after ` +
        `(${pts.length} sample points; worst outside ${mm(res.worstOutside)} mm)`,
    );
  }
  const yRange = (names: (n: string) => boolean) => {
    let lo = Infinity,
      hi = -Infinity;
    for (const p of parts)
      if (names(p.name))
        for (let i = 1; i < p.positions.length; i += 3) {
          lo = Math.min(lo, p.positions[i]!);
          hi = Math.max(hi, p.positions[i]!);
        }
    return { lo, hi };
  };
  const placers = new Map<string, (p: ArrayLike<number>) => Vec3>();
  for (const p of parts) {
    const b = blendOf.get(p.name);
    if (!b) {
      placers.set(p.name, placeIn(groupOf.get(p.name)!.id));
      continue;
    }
    const top = yRange((n) => n === b.topOf).lo;
    const bottom = yRange(
      (n) => n === b.bottomOf || (partByName.get(n)?.ancestors.includes(b.bottomOf) ?? false),
    ).hi;
    if (!Number.isFinite(top) || !Number.isFinite(bottom) || top <= bottom)
      throw new Error(`${p.name}: bad blend heights (top ${top}, bottom ${bottom})`);
    const a = placeIn(b.from),
      c = placeIn(b.to);
    placers.set(p.name, (q) => {
      const w = smoothstep(q[1]!, top, bottom);
      const u = a(q),
        v = c(q);
      return [u[0] + w * (v[0] - u[0]), u[1] + w * (v[1] - u[1]), u[2] + w * (v[2] - u[2])];
    });
  }
  for (const p of parts) {
    const f = placers.get(p.name)!;
    for (let i = 0; i < p.positions.length; i += 3) {
      const q = f([p.positions[i]!, p.positions[i + 1]!, p.positions[i + 2]!]);
      p.positions[i] = q[0];
      p.positions[i + 1] = q[1];
      p.positions[i + 2] = q[2];
    }
    // Translation + uniform scale keeps normals; bent parts get fresh ones.
    if (blendOf.has(p.name) || blendedGroups.has(groupOf.get(p.name)?.id ?? "") || !p.normals)
      p.normals = vertexNormals(p.positions, p.indices);
  }

  // --- Plane splits (whole triangles; nothing moves) -------------------------------------------
  for (const sp of set.splitParts ?? []) {
    const p = parts.find((x) => x.name === sp.node);
    if (!p) throw new Error(`splitParts: no part ${sp.node}`);
    let keep: number[] = [];
    let beyond: number[] = [];
    if (sp.radius) {
      const r = localPlaneSplit(p.positions, p.indices, sp.point, sp.normal, sp.radius);
      keep = r.near;
      beyond = r.far;
    } else
      for (let t = 0; t < p.indices.length; t += 3) {
        let d = 0;
        for (let k = 0; k < 3; k++) {
          const v = p.indices[t + k]! * 3;
          for (let c = 0; c < 3; c++)
            d += ((p.positions[v + c]! - sp.point[c]!) * sp.normal[c]!) / 3;
        }
        (d > 0 ? beyond : keep).push(p.indices[t]!, p.indices[t + 1]!, p.indices[t + 2]!);
      }
    if (!beyond.length || !keep.length) throw new Error(`splitParts: ${sp.node} is not divided`);
    p.indices = Uint32Array.from(keep);
    if (!sp.drop) parts.push({ ...p, name: sp.name, indices: Uint32Array.from(beyond) });
    if (sp.keepName) p.name = sp.keepName;
    console.log(
      `  split ${sp.node}: ${keep.length / 3} triangles kept, ${beyond.length / 3} -> ${sp.name}`,
    );
  }

  // --- Island splits (one disconnected piece per side) ----------------------------------------
  for (const si of set.splitIslands ?? []) {
    const i = parts.findIndex((x) => x.name === si.node);
    if (i < 0) throw new Error(`splitIslands: no part ${si.node}`);
    const p = parts[i]!;
    const n = p.positions.length / 3;
    const key = new Map<string, number>();
    const vid = new Int32Array(n);
    for (let v = 0; v < n; v++) {
      const k = [0, 1, 2].map((c) => Math.round(p.positions[v * 3 + c]! * 1e6)).join(",");
      let g = key.get(k);
      if (g === undefined) key.set(k, (g = key.size));
      vid[v] = g;
    }
    const parent = Array.from({ length: key.size }, (_, j) => j);
    const find = (x: number): number => (parent[x] === x ? x : (parent[x] = find(parent[x]!)));
    for (let t = 0; t < p.indices.length; t += 3) {
      const [a, b, c] = [vid[p.indices[t]!]!, vid[p.indices[t + 1]!]!, vid[p.indices[t + 2]!]!];
      parent[find(a)] = find(b);
      parent[find(b)] = find(c);
    }
    const comps = new Map<number, { tris: number[]; sx: number; nv: number }>();
    for (let t = 0; t < p.indices.length; t += 3) {
      const r = find(vid[p.indices[t]!]!);
      const c = comps.get(r) ?? { tris: [], sx: 0, nv: 0 };
      for (let k = 0; k < 3; k++) {
        c.tris.push(p.indices[t + k]!);
        c.sx += p.positions[p.indices[t + k]! * 3]!;
        c.nv++;
      }
      comps.set(r, c);
    }
    const sorted = [...comps.values()].sort((a, b) => b.tris.length - a.tris.length);
    if (sorted.length !== 2)
      throw new Error(`splitIslands: ${si.node} has ${sorted.length} pieces, not 2`);
    const [l, r] = sorted.sort((a, b) => b.sx / b.nv - a.sx / a.nv);
    parts.splice(
      i,
      1,
      { ...p, name: si.left, indices: Uint32Array.from(l!.tris) },
      { ...p, name: si.right, indices: Uint32Array.from(r!.tris) },
    );
    console.log(
      `  islands ${si.node}: ${l!.tris.length / 3} -> ${si.left}, ${r!.tris.length / 3} -> ${si.right}`,
    );
  }

  // --- Clearance (reported) -----------------------------------------------------------------
  const clearance: string[] = [];
  const fieldCache = new Map<string, ReturnType<typeof solidField>>();
  for (const c of P.clearance) {
    const label = c.label ?? c.group ?? c.blend ?? "?";
    const members = parts.filter(
      (p) =>
        (c.blend ? p.name === c.blend : groupOf.get(p.name)?.id === c.group) &&
        (!c.nodes || [p.name, ...p.ancestors].some((a) => c.nodes!.includes(a))),
    );
    if (!members.length) throw new Error(`Clearance "${label}": no parts`);
    const pts: number[] = [];
    for (const p of members)
      for (let i = 0; i < p.positions.length; i += 9)
        pts.push(p.positions[i]!, p.positions[i + 1]!, p.positions[i + 2]!);
    for (const [system, names] of Object.entries(c.neighbours)) {
      const doc = await raw(system);
      for (const name of names) {
        const key = `${system}/${name}`;
        if (!fieldCache.has(key)) {
          const t = triangles(doc, (n) => n === name);
          if (!t.length) throw new Error(`Clearance neighbour not found: ${key}`);
          fieldCache.set(key, solidField(t, { voxel: 0.001 }));
        }
        const r = penetration(fieldCache.get(key)!, pts);
        clearance.push(
          `| ${label} | ${name} | ${(r.share * 100).toFixed(1)} % | ${r.share ? mm(r.deepest) : "0"} mm | ${mm(r.nearest)} mm |`,
        );
      }
    }
  }

  // --- Raw GLB for the build ----------------------------------------------------------------
  const out = new Document();
  const buf = out.createBuffer();
  const mat = out.createMaterial(`${setId}_mat`);
  const scene = out.createScene(setId);
  for (const p of parts) {
    const prim = out
      .createPrimitive()
      .setMaterial(mat)
      .setAttribute(
        "POSITION",
        out.createAccessor().setType("VEC3").setArray(p.positions).setBuffer(buf),
      )
      .setAttribute(
        "NORMAL",
        out.createAccessor().setType("VEC3").setArray(p.normals!).setBuffer(buf),
      )
      .setIndices(out.createAccessor().setType("SCALAR").setArray(p.indices).setBuffer(buf));
    scene.addChild(
      out
        .createNode(p.name)
        .setMesh(out.createMesh(p.name).addPrimitive(prim))
        .setExtras({ sourceName: p.name }),
    );
  }
  mkdirSync(rawDir, { recursive: true });
  await io.write(path.join(rawDir, `${base}.glb`), out);

  // --- Catalog ------------------------------------------------------------------------------
  const cw = crosswalkByNode(readFileSync(rel(cfg.crosswalk.path), "utf8"));
  const ta2 = parseTa2(readFileSync(rel("assets-downloads/z-anatomy/TA2.csv"), "utf8"));
  const idMapFile = rel(`assets-pipeline/mappings/hubmap-${setId}-ids.yaml`);
  const idMap: Record<string, string> = existsSync(idMapFile)
    ? ((parse(readFileSync(idMapFile, "utf8")) as Record<string, string> | null) ?? {})
    : {};
  const structDir = rel(`content/species/${SPECIES}/structures`);
  const ownFile = `${base}.yaml`;
  const taken = new Set<string>();
  for (const f of readdirSync(structDir))
    if (f !== ownFile)
      for (const m of readFileSync(path.join(structDir, f), "utf8").matchAll(/^- id: (\S+)$/gm))
        taken.add(m[1]!);
  const used = new Set(Object.values(idMap));
  const idFor = (key: string, proposed: string) => {
    if (idMap[key]) return idMap[key];
    let id = proposed;
    for (let n = 2; taken.has(id) || used.has(id); n++) id = `${proposed}-${n}`;
    idMap[key] = id;
    used.add(id);
    return id;
  };
  const sfx = (side?: "left" | "right") => (side ? (side === "left" ? ".l" : ".r") : "");
  const sources = ["hubmap-hra-v2"];
  const ta2Matched: string[] = [];
  // Sided entries carry the side in their name, as the Z-Anatomy systems do ("Femur (left)",
  // FR-NAV-06), unless the name already starts with it ("Left kidney"). TA2 matches the bare name.
  const named = (text: string, side?: "left" | "right") => {
    const t = ta2.get(text.toLowerCase());
    if (t) ta2Matched.push(text);
    const shown = side && !/^(left|right) /i.test(text) ? `${text} (${side})` : text;
    return {
      names: { preferred: { en: shown }, ...(t?.latin ? { latin: t.latin } : {}) },
      ta2: t?.id,
      sources: t ? [...sources, "ta2-z-anatomy"] : sources,
    };
  };
  // TA2 codes are not written (owner review 9); the lookup only gives the Latin name.
  const externalIds = (_ta2Id?: string, uberon?: string) =>
    uberon ? { externalIds: { uberon } } : {};
  const systemsFor = (node: string) => [
    set.system,
    ...(set.alsoSystems ?? [])
      .filter((a) => new RegExp(a.match).test(node))
      .flatMap((a) => a.systems)
      .filter((sys) => sys !== set.system),
  ];
  const synonymFor = (node: string, text: string) => {
    const label = cw.get(node)?.label;
    // Not when the label only repeats the name ("Renal papilla" for "Renal papilla a" or "Renal papillae").
    return label &&
      !text.toLowerCase().startsWith(label.toLowerCase()) &&
      !/^(left|right) /i.test(label)
      ? { synonyms: [{ en: label.charAt(0).toUpperCase() + label.slice(1) }] }
      : {};
  };

  type Out = Record<string, unknown>;
  const structures: Out[] = [];
  const groupId = new Map<string, string>();
  // Groups left with nothing in them (their parts excluded or hung elsewhere) are not emitted.
  const parentIds = set.parentIds ?? {};
  for (const name of Object.keys(parentIds))
    if (!parts.some((p) => p.name === name)) throw new Error(`parentIds: no part ${name}`);
  for (let pruned = true; pruned;) {
    pruned = false;
    for (let i = groups.length - 1; i >= 0; i--) {
      const g = groups[i]!;
      if (g.parent === null) continue;
      const used =
        parts.some((p) => p.parent === g.name && !(p.name in parentIds)) ||
        groups.some((c) => c.parent === g.name);
      if (!used) {
        groups.splice(i, 1);
        pruned = true;
      }
    }
  }
  groups.forEach((g, i) => {
    // Joining an existing group: the set's own root isn't emitted.
    if (g.parent === null && set.parent) {
      groupId.set(g.name, set.parent);
      return;
    }
    // Override, else the crosswalk label, else the node name.
    const hasOverride = g.name in set.names || sideless(g.name) in set.names;
    const label = cw.get(g.name)?.label;
    const text =
      hasOverride || !label
        ? organPartName(g.name, { overrides: set.names }).text
        : label.charAt(0).toUpperCase() + label.slice(1);
    const id =
      g.parent === null
        ? set.rootId!
        : idFor(
            `group:${g.name}`,
            `hs.group.${slug(text.replace(/^(left|right) /i, ""))}${sfx(g.side)}`,
          );
    groupId.set(g.name, id);
    const n = named(text, g.side);
    structures.push({
      id,
      kind: "group",
      names: { ...n.names, ...synonymFor(g.name, text) },
      ...externalIds(n.ta2, cw.get(g.name)?.uberon),
      systems: systemsFor(g.name),
      ...(g.side ? { laterality: g.side } : {}),
      meshStatus: "none",
      parents:
        g.parent === null
          ? []
          : [{ grouping: "by-system", parent: groupId.get(g.parent)!, order: i }],
      sources: n.sources,
      reviewStatus: "draft",
    });
  });
  const rules = set.materials.map((m) => ({ re: new RegExp(m.match), preset: m.preset }));
  const plan: { sourceName: string; id: string }[] = [];
  const pairs = new Map<string, { left?: string; right?: string }>();
  const partEntries: { id: string; text: string; side?: string; lettered: boolean }[] = [];
  parts.forEach((p, i) => {
    const pn = organPartName(p.name, {
      overrides: set.names,
      ...(p.side ? { inheritedSide: p.side } : {}),
    });
    // With partNames "crosswalk": the crosswalk label when there is one (not for lettered parts,
    // whose labels are the generic name, nor where the config overrides the name).
    const label = cw.get(p.name)?.label;
    const overridden = p.name in set.names || sideless(p.name) in set.names;
    const text =
      set.partNames === "crosswalk" && label && !overridden && !pn.lettered
        ? label.charAt(0).toUpperCase() + label.slice(1)
        : pn.text;
    const id = idFor(`part:${p.name}`, `${set.idPrefix}.${slug(text)}${sfx(pn.side)}`);
    plan.push({ sourceName: p.name, id });
    const preset = rules.find((r) => r.re.test(p.name))?.preset;
    if (!preset) throw new Error(`${p.name}: no material rule matches`);
    if (pn.side && !pn.lettered) {
      const e = pairs.get(text) ?? {};
      e[pn.side] = id;
      pairs.set(text, e);
    }
    partEntries.push({
      id,
      text,
      ...(pn.side ? { side: pn.side } : {}),
      lettered: pn.lettered,
    });
    const n = named(text, pn.side);
    structures.push({
      id,
      kind: "structure",
      names: { ...n.names, ...synonymFor(p.name, text) },
      ...externalIds(n.ta2, cw.get(p.name)?.uberon),
      systems: systemsFor(p.name),
      laterality: pn.side ?? "midline",
      depthLayer: set.depthLayer,
      material: preset,
      meshStatus: "present",
      parents: [
        { grouping: "by-system", parent: parentIds[p.name] ?? groupId.get(p.parent)!, order: i },
      ],
      sources: n.sources,
      reviewStatus: "draft",
    });
  });
  for (const syn of set.synonyms ?? []) {
    const ids = parts
      .map((p, i) =>
        p.name === syn.node || sideless(p.name) === syn.node ? partEntries[i]?.id : undefined,
      )
      .filter(Boolean);
    if (!ids.length) throw new Error(`Synonym for unknown part "${syn.node}"`);
    for (const s of structures.filter((x) => ids.includes(x.id as string))) {
      const side = s.laterality === "left" ? " (left)" : s.laterality === "right" ? " (right)" : "";
      const names = s.names as { synonyms?: { en: string }[] };
      names.synonyms = [...(names.synonyms ?? []), ...syn.add.map((en) => ({ en: en + side }))];
      const src = s.sources as string[];
      if (!src.includes(syn.source)) s.sources = [...src, syn.source];
    }
  }
  for (const note of set.notes ?? []) {
    const i = parts.findIndex((p) => p.name === note.node);
    // A part, else a group node (e.g. a whole kidney).
    const id = i >= 0 ? partEntries[i]?.id : groupId.get(note.node);
    const s = id ? structures.find((x) => x.id === id) : undefined;
    if (!s) throw new Error(`Note for unknown part "${note.node}"`);
    s.notes = [
      ...((s.notes as unknown[]) ?? []),
      { text: { en: note.text }, sources: note.sources },
    ];
  }
  for (const e of partEntries) {
    if (!e.side || e.lettered) continue;
    const pair = pairs.get(e.text);
    const other = e.side === "left" ? pair?.right : pair?.left;
    if (other) structures.find((s) => s.id === e.id)!.pairedWith = other;
  }

  const header = [
    `# GENERATED by \`pnpm assets:import:organs ${setId}\` from HuBMAP HRA v2.0 (male "united" model).`,
    "# Do not edit by hand: change assets-pipeline/sources/hubmap-hra.yaml or the importer and re-run.",
    "# Names: the source's node names (groups: crosswalk labels), overrides listed in the config,",
    "# crosswalk labels as synonyms, UBERON IDs from the crosswalk. Latin names and TA2 codes: exact",
    "# English matches in Z-Anatomy's TA2.csv only. Placed into the Z-Anatomy body (ADR 0022). Draft.",
    "",
  ].join("\n");
  writeFileSync(
    path.join(structDir, ownFile),
    header + stringify(structures, { lineWidth: 0, aliasDuplicateObjects: false }),
  );
  mkdirSync(path.dirname(idMapFile), { recursive: true });
  writeFileSync(
    idMapFile,
    `# Stable structure IDs for the HuBMAP ${setId} set (CLAUDE.md §7.4): source node → ID. Never reuse an ID.\n` +
      stringify(idMap, { lineWidth: 0 }),
  );
  writeFileSync(
    path.join(rawDir, `${base}.chunks.json`),
    JSON.stringify(
      {
        registryId: cfg.registryId,
        partPresets: {},
        fibers: false,
        weldNormals: false,
        lod: set.lod,
        chunks: { [set.chunk]: plan },
      },
      null,
      2,
    ),
  );

  const tris = parts.reduce((n, p) => n + p.indices.length / 3, 0);
  const frameLines = [...frames].map(
    ([id, f]) =>
      `- Frame \`${id}\`: scale ${f.scale.toFixed(4)}, landmark RMS ${mm(f.rms)} mm (worst ${mm(Math.max(...f.residuals))} mm) over ${f.residuals.length} bones`,
  );
  const summary = [
    `# Import summary: ${SPECIES} / ${setId} (HuBMAP HRA v2.0)`,
    "",
    `- Source subtree: \`${set.root}\`: ${parts.length} meshes in ${groups.length} groups, ${Math.round(tris).toLocaleString("en")} triangles`,
    ...frameLines,
    ...refineReport,
    ...P.blends.map((b) => `- Bent between \`${b.from}\` and \`${b.to}\`: ${b.node}`),
    ...set.excludeNodes.map((e) => `- Left out: \`${e.node}\` (${e.reason})`),
    ...(set.swapSides ?? []).map(
      (x) => `- Sides swapped: \`${x.node}_L\` ↔ \`${x.node}_R\` (${x.reason})`,
    ),
    ...(set.splitParts ?? [])
      .filter((sp) => sp.drop)
      .map((sp) => `- Left out: the part of \`${sp.node}\` beyond its split plane (${sp.drop})`),
    `- Crosswalk labels: ${parts.filter((p) => cw.get(p.name)?.label).length}/${parts.length} parts; UBERON IDs: ${[...parts.map((p) => p.name), ...groups.map((g) => g.name)].filter((n) => cw.get(n)?.uberon).length}`,
    `- TA2 exact matches: ${ta2Matched.length} (${[...new Set(ta2Matched)].join(", ")})`,
    "",
    "## Clearance (share of the organ's vertices more than 0.5 mm inside a neighbour; nearest vertex)",
    "",
    "| Organ | Neighbour | Inside | Deepest | Nearest (negative: inside) |",
    "| ----- | --------- | ------ | ------- | -------------------------- |",
    ...clearance,
    "",
  ].join("\n");
  writeFileSync(rel(`assets-pipeline/reports/${SPECIES}.${base}.import.summary.md`), summary);
  console.log(summary);
}

async function main() {
  const cfg = Config.parse(
    parse(readFileSync(rel("assets-pipeline/sources/hubmap-hra.yaml"), "utf8")),
  );
  verify(rel(cfg.archive.path), cfg.archive.sha256, "HuBMAP archive");
  verify(rel(cfg.crosswalk.path), cfg.crosswalk.sha256, "HuBMAP crosswalk");
  const unpack = rel(cfg.unpackTo);
  const glbPath = path.join(unpack, cfg.archive.member);
  if (!existsSync(glbPath)) {
    mkdirSync(unpack, { recursive: true });
    execFileSync("unzip", ["-q", "-o", rel(cfg.archive.path), cfg.archive.member, "-d", unpack]);
  }
  const wanted = process.argv.slice(2).filter((a) => !a.startsWith("-"));
  const sets = wanted.length ? wanted : Object.keys(cfg.organSets);
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
  const src = await io.read(glbPath);
  for (const id of sets) {
    const set = cfg.organSets[id];
    if (!set)
      throw new Error(`Unknown organ set ${id} (have: ${Object.keys(cfg.organSets).join(", ")})`);
    console.log(`Importing organ set ${id}…`);
    await importSet(id, set, cfg, io, src);
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
