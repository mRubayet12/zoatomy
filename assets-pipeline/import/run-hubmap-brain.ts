/**
 * Imports the Allen Human Reference Atlas brain from HuBMAP HRA v2.0 (CC BY 4.0; D-10 addendum,
 * ADR 0021). Run with `pnpm assets:import:brain` (after `pnpm assets:import`, which provides the
 * skeleton the brain is registered into).
 *
 * 1. Verifies the pinned download and crosswalk, unpacks the united male model.
 * 2. Takes the Allen brain subtree, bakes world transforms, mirrors left↔right (owner decision).
 * 3. Fits it into our cranial vault: translation + uniform scale (brainFit.ts).
 * 4. Writes a raw GLB + chunk plan for `pnpm assets:build`, the catalog YAML, a stable ID map and
 *    an import summary.
 *
 * Names: each region's own node name in the source (e.g. "Allen_head_of_caudate_L" → "Head of
 * caudate"), which is more specific than the crosswalk label; the crosswalk label (when given)
 * becomes a synonym and its UBERON ID an external ID. Latin names and TA2 codes only from exact
 * English matches in Z-Anatomy's TA2.csv, as for the other systems. Nothing is invented.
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
import { fitIntoVault, type Vec3 } from "./brainFit.ts";
import { regionName } from "./brainNames.ts";
import { parseTa2, slug } from "./zanatomy.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const rel = (p: string) => path.join(ROOT, p);
const SPECIES = "homo-sapiens";

const Config = z.object({
  registryId: z.string(),
  archive: z.object({ path: z.string(), sha256: z.string(), member: z.string() }),
  crosswalk: z.object({ path: z.string(), sha256: z.string() }),
  unpackTo: z.string(),
  brain: z.object({
    root: z.string(),
    crosswalkGroup: z.string(),
    mirrorX: z.boolean(),
    fit: z.object({
      gap: z.number().nonnegative(),
      minClearance: z.number(),
      minDirY: z.number(),
      vaultBones: z.array(z.string()).min(1),
    }),
    parentGroup: z.string(),
    system: z.string(),
    material: z.string(),
    depthLayer: z.string(),
    chunk: z.string(),
    lod: z.object({ ratio: z.number(), maxError: z.number(), minTriangles: z.number().int() }),
    /** Further systems for parts whose node name matches (e.g. the pineal body: endocrine). */
    alsoSystems: z
      .array(z.object({ match: z.string(), systems: z.array(z.string()).min(1) }))
      .optional(),
    /** Short caveats shown in the info panel, keyed by source node name, each with its sources. */
    notes: z
      .array(z.object({ node: z.string(), text: z.string(), sources: z.array(z.string()).min(1) }))
      .optional(),
  }),
});

function verify(file: string, sha256: string, what: string) {
  const got = createHash("sha256").update(readFileSync(file)).digest("hex");
  if (got !== sha256) throw new Error(`${what}: checksum mismatch (${file})`);
}

function crosswalkRows(csv: string, group: string) {
  const out = new Map<string, { label: string; uberon?: string }>();
  for (const line of csv.split(/\r?\n/)) {
    if (!line.startsWith(`${group},`)) continue;
    const c = line.split(",");
    const label = (c[3] ?? "").trim();
    const onto = (c[4] ?? "").trim();
    out.set(c[2]!, {
      label: label === "-" ? "" : label,
      ...(onto.startsWith("UBERON:") ? { uberon: onto } : {}),
    });
  }
  return out;
}

async function main() {
  const cfg = Config.parse(
    parse(readFileSync(rel("assets-pipeline/sources/hubmap-hra.yaml"), "utf8")),
  );
  const b = cfg.brain;
  verify(rel(cfg.archive.path), cfg.archive.sha256, "HuBMAP archive");
  verify(rel(cfg.crosswalk.path), cfg.crosswalk.sha256, "HuBMAP crosswalk");
  const unpack = rel(cfg.unpackTo);
  const glbPath = path.join(unpack, cfg.archive.member);
  if (!existsSync(glbPath)) {
    mkdirSync(unpack, { recursive: true });
    execFileSync("unzip", ["-q", "-o", rel(cfg.archive.path), cfg.archive.member, "-d", unpack]);
  }
  const rawDir = rel(`.cache/raw/${SPECIES}`);
  const skeletal = path.join(rawDir, "skeletal.glb");
  if (!existsSync(skeletal))
    throw new Error("Run `pnpm assets:import` first (needs the skeleton).");

  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);

  // --- Cranial vault points (our skeleton, world coordinates) --------------------------------
  const skel = await io.read(skeletal);
  const vaultPts: number[] = [];
  const wanted = new Set(b.fit.vaultBones);
  for (const n of skel.getRoot().listNodes()) {
    const sn = (n.getExtras() as { sourceName?: string }).sourceName;
    if (!sn || !wanted.has(sn)) continue;
    wanted.delete(sn);
    const wm = n.getWorldMatrix();
    for (const p of n.getMesh()?.listPrimitives() ?? []) {
      const a = p.getAttribute("POSITION")!;
      const v = [0, 0, 0];
      for (let i = 0; i < a.getCount(); i++) {
        a.getElement(i, v);
        vaultPts.push(
          wm[0] * v[0]! + wm[4] * v[1]! + wm[8] * v[2]! + wm[12],
          wm[1] * v[0]! + wm[5] * v[1]! + wm[9] * v[2]! + wm[13],
          wm[2] * v[0]! + wm[6] * v[1]! + wm[10] * v[2]! + wm[14],
        );
      }
    }
  }
  if (wanted.size)
    throw new Error(`Vault bones missing in the skeleton: ${[...wanted].join(", ")}`);

  // --- Brain meshes, baked and mirrored -------------------------------------------------------
  const src = await io.read(glbPath);
  const rootNode = src
    .getRoot()
    .listNodes()
    .find((n) => n.getName() === b.root);
  if (!rootNode) throw new Error(`${b.root} not found in ${cfg.archive.member}`);
  type Part = {
    name: string;
    parent: string;
    positions: Float32Array<ArrayBuffer>;
    normals: Float32Array<ArrayBuffer> | null;
    indices: Uint32Array<ArrayBuffer>;
  };
  const parts: Part[] = [];
  const groupsOrder: string[] = [];
  const mx = b.mirrorX ? -1 : 1;
  const visit = (n: Node, parent: string) => {
    const mesh = n.getMesh();
    if (mesh) {
      const wm = n.getWorldMatrix();
      for (const prim of mesh.listPrimitives()) {
        const pa = prim.getAttribute("POSITION")!;
        const na = prim.getAttribute("NORMAL");
        const idx = prim.getIndices();
        const count = pa.getCount();
        const positions = new Float32Array(count * 3);
        const normals = na ? new Float32Array(count * 3) : null;
        const v = [0, 0, 0];
        for (let i = 0; i < count; i++) {
          pa.getElement(i, v);
          positions[i * 3] = mx * (wm[0] * v[0]! + wm[4] * v[1]! + wm[8] * v[2]! + wm[12]);
          positions[i * 3 + 1] = wm[1] * v[0]! + wm[5] * v[1]! + wm[9] * v[2]! + wm[13];
          positions[i * 3 + 2] = wm[2] * v[0]! + wm[6] * v[1]! + wm[10] * v[2]! + wm[14];
          if (na && normals) {
            na.getElement(i, v);
            // Rotation part only (the source transforms are rigid); renormalized below.
            const x = wm[0] * v[0]! + wm[4] * v[1]! + wm[8] * v[2]!;
            const y = wm[1] * v[0]! + wm[5] * v[1]! + wm[9] * v[2]!;
            const zz = wm[2] * v[0]! + wm[6] * v[1]! + wm[10] * v[2]!;
            const l = Math.hypot(x, y, zz) || 1;
            normals[i * 3] = (mx * x) / l;
            normals[i * 3 + 1] = y / l;
            normals[i * 3 + 2] = zz / l;
          }
        }
        const ind = idx
          ? Uint32Array.from(idx.getArray()!)
          : Uint32Array.from({ length: count }, (_, i) => i);
        // Mirroring flips handedness: reverse winding so faces stay outward.
        if (b.mirrorX)
          for (let i = 0; i < ind.length; i += 3)
            [ind[i + 1], ind[i + 2]] = [ind[i + 2]!, ind[i + 1]!];
        parts.push({ name: n.getName(), parent, positions, normals, indices: ind });
      }
    }
    for (const c of n.listChildren()) {
      if (!c.getMesh() && c.listChildren().length && !groupsOrder.includes(c.getName()))
        groupsOrder.push(c.getName());
      visit(c, c.getMesh() ? parent : c.getName());
    }
  };
  visit(rootNode, b.root);
  if (new Set(parts.map((p) => p.name)).size !== parts.length)
    throw new Error("Brain parts with several primitives are not supported yet.");

  // --- Registration ---------------------------------------------------------------------------
  const all = new Float32Array(parts.reduce((n, p) => n + p.positions.length, 0));
  let o = 0;
  for (const p of parts) {
    all.set(p.positions, o);
    o += p.positions.length;
  }
  const vault = Float32Array.from(vaultPts);
  const vmin: Vec3 = [Infinity, Infinity, Infinity];
  const vmax: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < vault.length; i += 3)
    for (let c = 0; c < 3; c++) {
      vmin[c] = Math.min(vmin[c]!, vault[i + c]!);
      vmax[c] = Math.max(vmax[c]!, vault[i + c]!);
    }
  const start: Vec3 = [(vmin[0] + vmax[0]) / 2, (vmin[1] + vmax[1]) / 2, (vmin[2] + vmax[2]) / 2];
  const fit = fitIntoVault({
    brain: all,
    vault,
    start,
    gap: b.fit.gap,
    iterations: 25,
    minClearance: b.fit.minClearance,
    maxShrink: 0.05,
    minDirY: b.fit.minDirY,
  });
  const centroid: Vec3 = [0, 0, 0];
  const nv = all.length / 3;
  for (let i = 0; i < nv; i++) for (let c = 0; c < 3; c++) centroid[c]! += all[i * 3 + c]! / nv;
  for (const p of parts)
    for (let i = 0; i < p.positions.length; i += 3)
      for (let c = 0; c < 3; c++)
        p.positions[i + c] = fit.translation[c]! + fit.scale * (p.positions[i + c]! - centroid[c]!);
  console.log(
    `  fit: scale ${fit.scale.toFixed(4)}, brain centroid at (${fit.translation.map((v) => v.toFixed(4)).join(", ")}), ` +
      `RMS ${(fit.rms * 1000).toFixed(1)} mm over ${fit.bins} directions, min clearance ${(fit.minClearance * 1000).toFixed(1)} mm, ` +
      `${fit.penetrating} directions inside the bone`,
  );

  // --- Raw GLB for the build ------------------------------------------------------------------
  const out = new Document();
  const buf = out.createBuffer();
  const mat = out.createMaterial("brain_mat");
  const scene = out.createScene("brain");
  for (const p of parts) {
    const prim = out
      .createPrimitive()
      .setMaterial(mat)
      .setAttribute(
        "POSITION",
        out.createAccessor().setType("VEC3").setArray(p.positions).setBuffer(buf),
      )
      .setIndices(out.createAccessor().setType("SCALAR").setArray(p.indices).setBuffer(buf));
    if (p.normals)
      prim.setAttribute(
        "NORMAL",
        out.createAccessor().setType("VEC3").setArray(p.normals).setBuffer(buf),
      );
    scene.addChild(
      out
        .createNode(p.name)
        .setMesh(out.createMesh(p.name).addPrimitive(prim))
        .setExtras({ sourceName: p.name }),
    );
  }
  mkdirSync(rawDir, { recursive: true });
  await io.write(path.join(rawDir, "brain.glb"), out);

  // --- Catalog --------------------------------------------------------------------------------
  const cw = crosswalkRows(readFileSync(rel(cfg.crosswalk.path), "utf8"), b.crosswalkGroup);
  const ta2 = parseTa2(readFileSync(rel("assets-downloads/z-anatomy/TA2.csv"), "utf8"));
  const idMapFile = rel("assets-pipeline/mappings/hubmap-brain-ids.yaml");
  const idMap: Record<string, string> = existsSync(idMapFile)
    ? ((parse(readFileSync(idMapFile, "utf8")) as Record<string, string> | null) ?? {})
    : {};
  // IDs already used by other content files must not be reused.
  const taken = new Set<string>();
  const structDir = rel(`content/species/${SPECIES}/structures`);
  for (const f of readdirSync(structDir))
    if (f !== "brain.yaml")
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

  const sources = ["hubmap-hra-v2"];
  const named = (text: string) => {
    const t = ta2.get(text.toLowerCase());
    return {
      names: { preferred: { en: text }, ...(t?.latin ? { latin: t.latin } : {}) },
      ta2: t?.id,
      sources: t ? [...sources, "ta2-z-anatomy"] : sources,
    };
  };
  type Out = Record<string, unknown>;
  const structures: Out[] = [];
  const ta2Matched: string[] = [];
  const groupId = new Map<string, string>();

  // Brain group (the source root) and its child groups (the hemispheres), names from the crosswalk.
  const groupName = (node: string) => {
    const label = cw.get(node)?.label;
    const text = label ? label.charAt(0).toUpperCase() + label.slice(1) : regionName(node).text;
    return text;
  };
  const addGroup = (node: string, parentId: string, order: number) => {
    const text = groupName(node);
    const side = regionName(node).side;
    const id = idFor(
      `group:${node}`,
      `hs.group.${slug(text.replace(/^(left|right) /i, ""))}${side ? (side === "left" ? ".l" : ".r") : ""}`,
    );
    groupId.set(node, id);
    const n = named(text);
    if (n.ta2) ta2Matched.push(text);
    const uberon = cw.get(node)?.uberon;
    structures.push({
      id,
      kind: "group",
      names: n.names,
      // TA2 codes are not written (owner review 9); the lookup only gives the Latin name.
      ...(uberon ? { externalIds: { uberon } } : {}),
      systems: [b.system],
      ...(side ? { laterality: side } : {}),
      meshStatus: "none",
      parents: [{ grouping: "by-system", parent: parentId, order }],
      sources: n.sources,
      reviewStatus: "draft",
    });
  };
  addGroup(b.root, b.parentGroup, 0);
  groupsOrder.forEach((g, i) => addGroup(g, groupId.get(b.root)!, i + 1));

  const byBase = new Map<string, { left?: string; right?: string }>();
  const plan: { sourceName: string; id: string }[] = [];
  parts.forEach((p, i) => {
    const { text, side } = regionName(p.name);
    const id = idFor(
      `part:${p.name}`,
      `hs.brain.${slug(text)}${side ? (side === "left" ? ".l" : ".r") : ""}`,
    );
    plan.push({ sourceName: p.name, id });
    if (side) {
      const e = byBase.get(text) ?? {};
      e[side] = id;
      byBase.set(text, e);
    }
    const n = named(text);
    if (n.ta2) ta2Matched.push(text);
    const c = cw.get(p.name);
    const synonym =
      c?.label && c.label.toLowerCase() !== text.toLowerCase() && !/^(left|right) /i.test(c.label)
        ? c.label
        : undefined;
    structures.push({
      id,
      kind: "structure",
      // Paired regions say their side, like every other paired structure (owner, 2026-12-24).
      names: {
        ...n.names,
        preferred: { en: side ? `${text} (${side})` : text },
        ...(synonym ? { synonyms: [{ en: synonym }] } : {}),
      },
      ...(c?.uberon ? { externalIds: { uberon: c.uberon } } : {}),
      systems: [b.system],
      laterality: side ?? "midline",
      depthLayer: b.depthLayer,
      material: b.material,
      meshStatus: "present",
      parents: [
        { grouping: "by-system", parent: groupId.get(p.parent) ?? groupId.get(b.root)!, order: i },
      ],
      sources: n.sources,
      reviewStatus: "draft",
    });
  });
  // Left/right pairs.
  for (const s of structures) {
    const { text, side } = regionName(plan.find((pl) => pl.id === s.id)?.sourceName ?? "");
    if (!side) continue;
    const pair = byBase.get(text);
    const other = side === "left" ? pair?.right : pair?.left;
    if (other) s.pairedWith = other;
  }

  for (const a of b.alsoSystems ?? []) {
    const re = new RegExp(a.match);
    const ids = plan.filter((pl) => re.test(pl.sourceName)).map((pl) => pl.id);
    if (!ids.length) throw new Error(`alsoSystems: nothing matches "${a.match}"`);
    for (const s of structures.filter((x) => ids.includes(x.id as string)))
      s.systems = [
        ...(s.systems as string[]),
        ...a.systems.filter((x) => !(s.systems as string[]).includes(x)),
      ];
  }
  for (const note of b.notes ?? []) {
    const id = plan.find((pl) => pl.sourceName === note.node)?.id;
    const s = structures.find((x) => x.id === id);
    if (!s) throw new Error(`Note for unknown brain node "${note.node}"`);
    s.notes = [
      ...((s.notes as unknown[]) ?? []),
      { text: { en: note.text }, sources: note.sources },
    ];
  }

  const header = [
    "# GENERATED by `pnpm assets:import:brain` from HuBMAP HRA v2.0 (Allen Human Reference Atlas brain).",
    "# Do not edit by hand: change assets-pipeline/sources/hubmap-hra.yaml or the importer and re-run.",
    "# Names: the source's own node names (crosswalk labels kept as synonyms, UBERON IDs from the",
    "# crosswalk). Latin names and TA2 codes: exact English matches in Z-Anatomy's TA2.csv only.",
    "# Geometry mirrored left↔right on import (owner decision, 2026-12-19). reviewStatus: draft.",
    "",
  ].join("\n");
  writeFileSync(
    path.join(structDir, "brain.yaml"),
    header + stringify(structures, { lineWidth: 0, aliasDuplicateObjects: false }),
  );
  mkdirSync(path.dirname(idMapFile), { recursive: true });
  writeFileSync(
    idMapFile,
    "# Stable structure IDs for the HuBMAP/Allen brain (CLAUDE.md §7.4): source node → ID. Never reuse an ID.\n" +
      stringify(idMap, { lineWidth: 0 }),
  );
  writeFileSync(
    path.join(rawDir, "brain.chunks.json"),
    JSON.stringify(
      {
        registryId: cfg.registryId,
        partPresets: {},
        fibers: false,
        weldNormals: false,
        lod: b.lod,
        chunks: { [b.chunk]: plan },
      },
      null,
      2,
    ),
  );

  const tris = parts.reduce((n, p) => n + p.indices.length / 3, 0);
  const summary = [
    `# Import summary: ${SPECIES} / brain (HuBMAP HRA v2.0, Allen brain)`,
    "",
    `- Meshes: ${parts.length} (${groupsOrder.length} source groups), ${Math.round(tris).toLocaleString("en")} triangles`,
    `- Mirrored left↔right: ${b.mirrorX ? "yes (owner decision, 2026-12-19)" : "no"}`,
    `- Fit: scale ${fit.scale.toFixed(4)}; brain centroid at (${fit.translation.map((v) => v.toFixed(4)).join(", ")}) m; target gap ${b.fit.gap * 1000} mm, minimum clearance ${b.fit.minClearance * 1000} mm`,
    `- Fit quality: RMS ${(fit.rms * 1000).toFixed(1)} mm over ${fit.bins} directions; min clearance ${(fit.minClearance * 1000).toFixed(1)} mm; ${fit.penetrating} directions inside the bone`,
    `- Crosswalk labels: ${parts.filter((p) => cw.get(p.name)?.label).length}/${parts.length} parts have one (kept as synonyms); UBERON IDs: ${parts.filter((p) => cw.get(p.name)?.uberon).length}`,
    `- TA2 exact matches: ${ta2Matched.length}`,
    "",
  ].join("\n");
  writeFileSync(rel(`assets-pipeline/reports/${SPECIES}.brain.import.summary.md`), summary);
  console.log(
    `Imported brain: ${parts.length} meshes, ${Math.round(tris)} triangles, TA2 ${ta2Matched.length}`,
  );
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
