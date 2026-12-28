/**
 * Checks that tubes meant to run inside another structure stay inside it (or clear of an
 * obstacle), from sources/containment.yaml (owner, 2026-12-24; ADR 0030). Reads the raw exports
 * in .cache/raw (so it needs the imports; it does not run in CI). Prints a table and writes
 * reports/<species>.containment.summary.md. Exits 1 on a new failure, or one worse than its
 * recorded known limitation (owner, 2026-12-24).
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { NodeIO, type Document } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { parse } from "yaml";
import { z } from "zod";
import { containment } from "./containment.ts";
import { solidField } from "./organFit.ts";

const root = path.resolve(import.meta.dirname, "../..");
const Sel = z.object({
  export: z.string(),
  names: z.array(z.string()).optional(),
  pattern: z.string().optional(),
  close: z.number().int().optional(),
});
const Allow = z.object({ share: z.number(), depth: z.number() });
const Config = z.object({
  species: z.string(),
  defaults: z.object({ voxel: z.number(), allow: Allow }),
  checks: z.array(
    z.object({
      name: z.string(),
      tube: Sel,
      inside: Sel.optional(),
      clear: Sel.optional(),
      voxel: z.number().optional(),
      allow: Allow.optional(),
      /** An accepted failure (owner, 2026-12-24): the check fails only if it gets worse than this. */
      known: z.object({ share: z.number(), depth: z.number(), reason: z.string() }).optional(),
    }),
  ),
});

const cfg = Config.parse(
  parse(readFileSync(path.join(root, "assets-pipeline/sources/containment.yaml"), "utf8")),
);
const rawDir = path.join(root, ".cache/raw", cfg.species);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const docs = new Map<string, Document>();

async function soup(sel: z.infer<typeof Sel>): Promise<Float64Array> {
  const file = path.join(rawDir, `${sel.export}.glb`);
  if (!existsSync(file)) throw new Error(`${file} missing: run the imports first`);
  if (!docs.has(file)) docs.set(file, await io.read(file));
  const rx = sel.pattern ? new RegExp(sel.pattern) : null;
  const want = new Set(sel.names ?? []);
  const out: number[] = [];
  const found = new Set<string>();
  for (const n of docs.get(file)!.getRoot().listNodes()) {
    const name = String((n.getExtras() as { sourceName?: string }).sourceName ?? n.getName());
    if (!n.getMesh() || !(want.has(name) || rx?.test(name))) continue;
    found.add(name);
    const w = n.getWorldMatrix();
    for (const p of n.getMesh()!.listPrimitives()) {
      const a = p.getAttribute("POSITION")!;
      const idx = p.getIndices()?.getArray();
      const count = idx ? idx.length : a.getCount();
      const e = [0, 0, 0];
      for (let i = 0; i < count; i++) {
        a.getElement(idx ? idx[i]! : i, e);
        for (let c = 0; c < 3; c++)
          out.push(w[c]! * e[0]! + w[4 + c]! * e[1]! + w[8 + c]! * e[2]! + w[12 + c]!);
      }
    }
  }
  const missing = [...want].filter((n) => !found.has(n));
  if (missing.length || !found.size)
    throw new Error(`${sel.export}: not found: ${missing.join(", ") || sel.pattern}`);
  return Float64Array.from(out);
}

const rows: string[] = [];
let unknownFailures = 0;
for (const c of cfg.checks) {
  const voxel = c.voxel ?? cfg.defaults.voxel;
  const allow = c.allow ?? cfg.defaults.allow;
  const other = c.inside ?? c.clear;
  if (!other || (c.inside && c.clear)) throw new Error(`${c.name}: give one of inside and clear`);
  const tube = solidField(await soup(c.tube), { voxel });
  const field = solidField(await soup(other), {
    voxel,
    pad: 0.03,
    ...(other.close ? { close: other.close } : {}),
  });
  const r = containment(tube, field, { clear: Boolean(c.clear) });
  const pass = r.share <= allow.share && r.depth <= allow.depth;
  // Known limitations: a little measurement slack (half a percentage point, half a millimetre).
  const withinKnown =
    !!c.known && r.share <= c.known.share + 0.005 && r.depth <= c.known.depth + 0.0005;
  if (!pass && !withinKnown) unknownFailures++;
  const verdict = pass
    ? "pass"
    : withinKnown
      ? "known limitation"
      : c.known
        ? "**worse than the known limitation**"
        : "**new failure**";
  const what = c.clear ? "inside the obstacle" : "outside";
  const where = r.badY ? `y ${r.badY[0].toFixed(3)}–${r.badY[1].toFixed(3)} m` : "—";
  rows.push(
    `| ${c.name} | ${(100 * r.share).toFixed(1)} % ${what} | ${(r.depth * 1000).toFixed(1)} mm | ${where} | ${(100 * allow.share).toFixed(0)} %, ${(allow.depth * 1000).toFixed(1)} mm | ${verdict}${c.known ? `: ${c.known.reason}` : ""} |`,
  );
  console.log(
    `${pass ? "PASS" : withinKnown ? "KNOWN" : "FAIL"}  ${c.name}: ${(100 * r.share).toFixed(1)} % ${what}, deepest ${(r.depth * 1000).toFixed(1)} mm, at ${where} (voxel ${voxel * 1000} mm, ${r.voxels} tube voxels)`,
  );
}
const report = [
  `# Containment checks: ${cfg.species}`,
  "",
  "Tubes that must run inside another structure, or clear of one (sources/containment.yaml, ADR 0030).",
  "Share of the tube's volume more than 0.5 mm outside its container (or inside the obstacle), and",
  "the deepest point. Measured on the raw exports, before simplification.",
  "",
  "| Check | Share | Deepest | Where (height) | Allowed | Result |",
  "| ----- | ----- | ------- | -------------- | ------- | ------ |",
  ...rows,
  "",
].join("\n");
writeFileSync(
  path.join(root, `assets-pipeline/reports/${cfg.species}.containment.summary.md`),
  report,
);
if (unknownFailures) {
  console.error(
    `${unknownFailures} containment check(s) failed: new, or worse than the known limitation.`,
  );
  process.exit(1);
}
