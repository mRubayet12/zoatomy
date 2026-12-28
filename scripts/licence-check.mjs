#!/usr/bin/env node
/**
 * pnpm licence:check — the licence self-check before launch (CLAUDE.md §9 Phase 5, owner review
 * 10). Run after a production build (`pnpm build:production`). Every file in apps/web/dist is put
 * in a class with its licence and where it is credited; then:
 *
 * - each 3D chunk's source assets are in the registry with a licence, licence URL, author and credit
 *   line, none dev-only or still under evaluation, and each is listed on the Attributions page;
 * - every source cited by a structure, note, relation or description is on the Attributions page
 *   (the catalog's source list) and states a licence, except our own generated ones;
 * - each description states its licence and links its source;
 * - the third-party notices (npm packages and the Inter font) ship with the site;
 * - nothing in the build is unaccounted for.
 *
 * Writes docs/licence-check.md and exits 1 on any failure. Approval (approvedBy/approvedOn) is the
 * owner's: it is reported, not failed.
 */
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
// The YAML parser the asset pipeline already uses (no new dependency).
const { parse } = createRequire(path.join(root, "assets-pipeline/package.json"))("yaml");
const dist = path.join(root, "apps/web/dist");
if (!existsSync(dist)) {
  console.error("No build: run `pnpm build:production` first.");
  process.exit(1);
}
const walk = (d) =>
  readdirSync(d).flatMap((n) => {
    const p = path.join(d, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
const files = walk(dist).map((p) => path.relative(dist, p).split(path.sep).join("/"));
const registry = parse(
  readFileSync(path.join(root, "assets-pipeline/registry/assets.yaml"), "utf8"),
);
const regById = new Map(registry.map((a) => [a.id, a]));

const failures = [];
const notes = [];
const classes = new Map(); // class → { files, bytes, licence, credit }
const put = (cls, f, licence, credit) => {
  const c = classes.get(cls) ?? { files: 0, bytes: 0, licences: new Set(), credit };
  c.files++;
  c.bytes += statSync(path.join(dist, f)).size;
  for (const l of licence.split(", ")) c.licences.add(l);
  classes.set(cls, c);
};
const read = (f) => JSON.parse(readFileSync(path.join(dist, f), "utf8"));

// Species bundles: which hashed file is what.
const index = read("generated/species-index.json");
const known = new Set([
  "index.html",
  "404.html",
  "favicon.svg",
  "apple-touch-icon.png",
  "_headers",
  "generated/species-index.json",
  "third-party-notices.txt",
]);
const glbChunk = new Map(); // dist path → { species, chunkId }
const speciesFiles = new Map();
for (const sp of index.species) {
  const strip = (u) => u.replace(/^\//, "");
  const catalog = read(strip(sp.catalog));
  const manifest = read(strip(sp.meshManifest));
  const attributions = read(strip(sp.attributions));
  const descriptions = read(strip(sp.descriptions));
  speciesFiles.set(sp.id, { catalog, manifest, attributions, descriptions });
  for (const u of [sp.catalog, sp.searchIndex, sp.meshManifest, sp.descriptions, sp.attributions])
    known.add(strip(u));
  for (const c of catalog.chunks) {
    glbChunk.set(strip(c.url), { species: sp.id, chunkId: c.id });
    if (c.lite) glbChunk.set(strip(c.lite.url), { species: sp.id, chunkId: c.id });
  }
}

for (const f of files) {
  if (f.endsWith(".map")) {
    failures.push(`${f}: a source map is published (the source stays private)`);
    continue;
  }
  if (glbChunk.has(f)) {
    const { species, chunkId } = glbChunk.get(f);
    const { manifest, attributions } = speciesFiles.get(species);
    const chunk = manifest.chunks.find((c) => c.chunkId === chunkId);
    if (!chunk) {
      failures.push(`${f}: chunk ${chunkId} not in the mesh manifest`);
      continue;
    }
    const lic = new Set();
    for (const id of chunk.sourceAssets) {
      const a = regById.get(id);
      if (!a) {
        failures.push(`${f}: source asset ${id} not in the registry`);
        continue;
      }
      for (const k of ["license", "licenseUrl", "author", "attribution", "modifications"])
        if (!a[k]) failures.push(`${f}: registry entry ${id} has no ${k}`);
      if (a.devOnly && species !== "fixture-species")
        failures.push(`${f}: ${id} is dev-only (§6.9)`);
      if (a.status === "evaluation") failures.push(`${f}: ${id} is still under evaluation`);
      if (a.nonCommercial) notes.push(`${id} is non-commercial (allowed, D-01; flagged)`);
      if (!attributions.assets.some((x) => x.id === id))
        failures.push(`${f}: ${id} is not on the Attributions page`);
      lic.add(
        a.adaptedLicense && a.adaptedLicense !== a.license
          ? `${a.license} (ours: ${a.adaptedLicense})`
          : a.license,
      );
    }
    put(
      species === "fixture-species" ? "3D models (test fixture)" : "3D models",
      f,
      [...lic].join(", "),
      "Attributions page (3D models)",
    );
  } else if (/^assets\/.*\.(js|css)$/.test(f)) {
    put(
      "App code and bundled open-source packages",
      f,
      "App code: GPL-3.0-only; packages: MIT, ISC, BSD, Apache-2.0, Zlib, 0BSD",
      "third-party-notices.txt (linked from the Attributions page)",
    );
  } else if (f === "og-image.jpg") {
    // A picture of the Z-Anatomy model: an adaptation (CC BY-SA), credit printed on it.
    put(
      "Sharing preview image",
      f,
      "CC-BY-SA-4.0 (from the Z-Anatomy model)",
      "printed on the image",
    );
  } else if (/^assets\/inter-.*\.woff2$/.test(f)) {
    put("Inter font", f, "OFL-1.1", "third-party-notices.txt");
  } else if (known.has(f)) {
    put(
      f.startsWith("generated/")
        ? "Anatomy data (names, tree, relations, descriptions)"
        : "Site files",
      f,
      f.startsWith("generated/") ? "per source, see below" : "ours",
      f.startsWith("generated/")
        ? "Attributions page (names, terms and notes); info panel sources"
        : "—",
    );
  } else {
    failures.push(`${f}: not accounted for by the licence check`);
  }
}

// Notices: shipped, and naming the font.
const noticesPath = path.join(dist, "third-party-notices.txt");
if (!existsSync(noticesPath)) failures.push("third-party-notices.txt is not in the build");
else if (!readFileSync(noticesPath, "utf8").includes("@fontsource-variable/inter"))
  failures.push("third-party-notices.txt does not list the Inter font");

// Sources: everything cited is on the Attributions page and states its licence.
for (const [sp, { catalog, descriptions }] of speciesFiles) {
  const listed = new Map(catalog.sources.map((s) => [s.id, s]));
  const cited = new Set();
  for (const s of catalog.structures) {
    s.sources.forEach((x) => cited.add(x));
    for (const n of s.notes ?? []) n.sources.forEach((x) => cited.add(x));
  }
  for (const r of catalog.relations) r.sources.forEach((x) => cited.add(x));
  for (const d of Object.values(descriptions.descriptions)) {
    d.sources.forEach((x) => cited.add(x));
    if (!d.license) failures.push(`${sp}: description of ${d.structureId} states no licence`);
    if (!d.sources.some((x) => listed.get(x)?.url))
      failures.push(`${sp}: description of ${d.structureId} links no source`);
  }
  for (const id of cited) {
    const s = listed.get(id);
    if (!s) failures.push(`${sp}: source ${id} is cited but not on the Attributions page`);
    else if (!s.license && s.kind !== "generated")
      failures.push(`${sp}: source ${id} states no licence`);
  }
  const unused = [...listed.keys()].filter((id) => !cited.has(id));
  if (unused.length) notes.push(`${sp}: sources listed but not cited: ${unused.join(", ")}`);
}

// Approvals are the owner's (pre-launch checklist).
const used = new Set(
  [...speciesFiles.values()].flatMap(({ manifest }) =>
    manifest.chunks.flatMap((c) => c.sourceAssets),
  ),
);
const pending = [...used].filter((id) => {
  const a = regById.get(id);
  return a && !(a.approvedBy && a.approvedOn) && !a.devOnly;
});

const mb = (b) => `${(b / 1048576).toFixed(1)} MB`;
const lines = [
  "# Licence self-check",
  "",
  `Generated by \`pnpm licence:check\` on ${new Date().toISOString().slice(0, 10)} from \`apps/web/dist\` (${files.length} files). Not legal advice.`,
  "",
  "| What | Files | Size | Licence | Credited in |",
  "| --- | ---: | ---: | --- | --- |",
  ...[...classes].map(
    ([k, c]) =>
      `| ${k} | ${c.files} | ${mb(c.bytes)} | ${[...c.licences].join(", ")} | ${c.credit} |`,
  ),
  "",
  `## Result: ${failures.length ? `${failures.length} failure(s)` : "every shipped file is accounted for"}`,
  "",
  ...(failures.length ? failures.map((f) => `- ${f}`) : ["- No failures."]),
  "",
  "## For the owner",
  "",
  pending.length
    ? `- Not yet approved in the registry (approvedBy/approvedOn are yours to set, pre-launch checklist): ${pending.join(", ")}.`
    : "- Every asset in use is approved.",
  ...notes.map((n) => `- ${n}`),
  "",
];
writeFileSync(path.join(root, "docs/licence-check.md"), lines.join("\n"));
console.log(lines.join("\n"));
process.exit(failures.length ? 1 : 0);
