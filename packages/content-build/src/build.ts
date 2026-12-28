import { createHash } from "node:crypto";
import { copyFile, mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import type { CompiledChunk, SpeciesIndex } from "@zoatomy/anatomy-schema";
import {
  buildSearchIndex,
  compileAttributions,
  compileCatalog,
  compileDescriptions,
} from "./compile.ts";
import { ta2CodeIssues, withoutTa2 } from "./noTa2.ts";
import { ownTree } from "./ownTree.ts";
import { loadBodyRegions, loadMeshManifest, loadRegistry, loadSpecies } from "./load.ts";
import type { Issue } from "./types.ts";
import { validateSpecies } from "./validate.ts";

export interface BuildOptions {
  speciesRoot: string;
  pipelineOut: string;
  registryFile: string;
  outDir: string;
  /** Public URL prefix for generated files, relative to the app base (no leading slash). */
  urlPrefix: string;
  production: boolean;
  /** Only build these species IDs (e.g. CI builds only the fixture, which needs no Blender). */
  only?: string[];
}

export interface BuildResult {
  issues: Issue[];
  species: string[];
}

const hash = (data: string | Uint8Array) =>
  createHash("sha256").update(data).digest("hex").slice(0, 10);

async function writeHashed(
  dir: string,
  base: string,
  ext: string,
  data: string | Uint8Array,
): Promise<string> {
  const name = `${base}.${hash(data)}.${ext}`;
  await writeFile(path.join(dir, name), data);
  return name;
}

export async function buildAll(opts: BuildOptions): Promise<BuildResult> {
  const issues: Issue[] = [];
  const registry = await loadRegistry(opts.registryFile, issues);
  const dirs = (await readdir(opts.speciesRoot, { withFileTypes: true })).filter((d) =>
    d.isDirectory(),
  );

  const loaded = [];
  for (const d of dirs) {
    const dir = path.join(opts.speciesRoot, d.name);
    // A species folder without a manifest yet (e.g. homo-sapiens before Phase 2) is skipped.
    if (!(await stat(path.join(dir, "species.yaml")).catch(() => null))) continue;
    const s = await loadSpecies(dir, issues);
    if (!s) continue;
    // Fixture species never ship (§6.9, §7.8).
    if (opts.production && s.manifest.fixture) continue;
    if (opts.only && !opts.only.includes(s.manifest.id)) continue;
    loaded.push(s);
  }
  if (issues.length || loaded.length === 0) return { issues, species: [] };

  await rm(opts.outDir, { recursive: true, force: true });
  await mkdir(opts.outDir, { recursive: true });
  const index: SpeciesIndex = { schema: 1, species: [] };

  for (const loadedSpecies of loaded) {
    const id = loadedSpecies.manifest.id;
    const regions = await loadBodyRegions(opts.pipelineOut, id);
    // No TA2 codes in the content, none published, the tree ordered by body region (owner
    // review 9; ADR 0041).
    const codes = ta2CodeIssues(loadedSpecies);
    if (codes.length) {
      issues.push(...codes);
      continue;
    }
    const ordered = withoutTa2(loadedSpecies, regions);
    const meshManifest = await loadMeshManifest(
      path.join(opts.pipelineOut, id, "mesh-manifest.json"),
      issues,
    );
    const sourceIssues = validateSpecies({
      species: ordered,
      meshManifest,
      registry,
      production: opts.production,
    });
    issues.push(...sourceIssues.map((i) => ({ ...i, file: i.file ?? ordered.dir })));
    if (sourceIssues.length) continue;
    // Our own tree: system → body region → structure (owner review 10); checked again as built.
    let tree: ReturnType<typeof ownTree>;
    try {
      tree = ownTree(ordered, regions);
    } catch (e) {
      issues.push({ rule: "own-tree", message: String(e), file: ordered.dir });
      continue;
    }
    const species = tree.species;
    const found = validateSpecies({ species, meshManifest, registry, production: opts.production });
    issues.push(...found.map((i) => ({ ...i, file: i.file ?? species.dir })));
    if (found.length) continue;

    const dir = path.join(opts.outDir, "species", id);
    const assetDir = path.join(dir, "assets");
    await mkdir(assetDir, { recursive: true });
    const url = (...parts: string[]) => [opts.urlPrefix, "species", id, ...parts].join("/");

    // Leaves of each system's `alsoShows` nodes (by-system grouping), to mark their chunks.
    const kids = new Map<string, string[]>();
    for (const s of species.structures)
      for (const p of s.parents)
        if (p.grouping === "by-system") kids.set(p.parent, [...(kids.get(p.parent) ?? []), s.id]);
    const leavesOf = (n: string): string[] => (kids.has(n) ? kids.get(n)!.flatMap(leavesOf) : [n]);
    const shownBy = new Map<string, CompiledChunk["systems"]>(); // leaf → systems that also show it
    for (const sys of species.manifest.systems)
      for (const node of sys.alsoShows ?? [])
        for (const leaf of leavesOf(node))
          shownBy.set(leaf, [...(shownBy.get(leaf) ?? []), sys.id]);

    const chunks: CompiledChunk[] = [];
    for (const c of meshManifest?.chunks ?? []) {
      const bytes = await readFile(path.join(opts.pipelineOut, id, c.file));
      const name = `${c.chunkId}.${hash(bytes)}.glb`;
      await copyFile(path.join(opts.pipelineOut, id, c.file), path.join(assetDir, name));
      const decl = species.manifest.assetChunks.find((a) => a.id === c.chunkId)!;
      let lite: CompiledChunk["lite"];
      if (c.lite) {
        const liteBytes = await readFile(path.join(opts.pipelineOut, id, c.lite.file));
        const liteName = `${c.chunkId}.lite.${hash(liteBytes)}.glb`;
        await copyFile(path.join(opts.pipelineOut, id, c.lite.file), path.join(assetDir, liteName));
        lite = { url: url("assets", liteName), bytes: liteBytes.byteLength };
      }
      const alsoFor = [
        ...new Set(c.structures.flatMap((st) => shownBy.get(st.structureId) ?? [])),
      ].filter((sys) => !decl.systems.includes(sys));
      chunks.push({
        id: c.chunkId,
        systems: decl.systems,
        url: url("assets", name),
        bytes: bytes.byteLength,
        ...(lite ? { lite } : {}),
        ...(alsoFor.length ? { alsoFor } : {}),
      });
    }

    const catalog = await writeHashed(
      dir,
      "catalog",
      "json",
      JSON.stringify(compileCatalog(species, chunks, regions)),
    );
    const search = await writeHashed(dir, "search-index", "json", buildSearchIndex(species));
    const descriptions = await writeHashed(
      dir,
      "descriptions",
      "json",
      JSON.stringify(compileDescriptions(species)),
    );
    const meshes = await writeHashed(
      dir,
      "mesh-manifest",
      "json",
      JSON.stringify(meshManifest ?? { schema: 1, speciesId: id, chunks: [] }),
    );
    const attributions = await writeHashed(
      dir,
      "attributions",
      "json",
      JSON.stringify(
        compileAttributions(
          registry,
          (meshManifest?.chunks ?? []).map((c) => ({
            assetIds: c.sourceAssets,
            structureIds: c.structures.map((s) => s.structureId),
          })),
        ),
      ),
    );

    index.species.push({
      id,
      displayName: species.manifest.displayName,
      fixture: species.manifest.fixture,
      catalog: url(catalog),
      searchIndex: url(search),
      meshManifest: url(meshes),
      descriptions: url(descriptions),
      attributions: url(attributions),
    });
  }

  await writeFile(
    path.join(opts.outDir, "species-index.json"),
    JSON.stringify(index, null, 2) + "\n",
  );
  return { issues, species: index.species.map((s) => s.id) };
}
