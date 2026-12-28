import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { parse } from "yaml";
import { z } from "zod";
import { existsSync } from "node:fs";
import {
  CompiledCatalogSchema,
  MeshManifestSchema,
  RegistryFileSchema,
  RelationSchema,
  SourcesFileSchema,
  SpeciesManifestSchema,
  StructureSchema,
  type CompiledCatalog,
  type MeshManifest,
  type RegistryAsset,
} from "@zoatomy/anatomy-schema";
import type { DescriptionSource, Issue, SpeciesSource } from "./types.ts";

async function exists(p: string): Promise<boolean> {
  try {
    await readdir(p);
    return true;
  } catch {
    return false;
  }
}

async function yamlFiles(dir: string): Promise<string[]> {
  if (!(await exists(dir))) return [];
  return (await readdir(dir))
    .filter((f) => f.endsWith(".yaml") || f.endsWith(".yml"))
    .sort()
    .map((f) => path.join(dir, f));
}

function formatZod(err: z.ZodError): string {
  return err.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`).join("; ");
}

/** Parse with a schema; on failure record an issue and return null. */
function check<T>(schema: z.ZodType<T>, data: unknown, file: string, issues: Issue[]): T | null {
  const r = schema.safeParse(data);
  if (r.success) return r.data;
  issues.push({ rule: "schema", file, message: formatZod(r.error) });
  return null;
}

async function readYaml(file: string, issues: Issue[]): Promise<unknown> {
  try {
    return parse(await readFile(file, "utf8")) as unknown;
  } catch (e) {
    issues.push({ rule: "yaml", file, message: e instanceof Error ? e.message : String(e) });
    return null;
  }
}

const FrontMatter = z.object({
  structureId: z.string(),
  sources: z.array(z.string()).min(1),
  license: z.string().optional(),
});

export function parseDescription(
  text: string,
  file: string,
  issues: Issue[],
): DescriptionSource | null {
  const m = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(text);
  if (!m) {
    issues.push({ rule: "description-front-matter", file, message: "Missing YAML front matter" });
    return null;
  }
  const fm = check(FrontMatter, parse(m[1] ?? ""), file, issues);
  if (!fm) return null;
  const paragraphs = (m[2] ?? "")
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  return { ...fm, paragraphs, file };
}

export async function loadSpecies(dir: string, issues: Issue[]): Promise<SpeciesSource | null> {
  const manifestFile = path.join(dir, "species.yaml");
  const manifest = check(
    SpeciesManifestSchema,
    await readYaml(manifestFile, issues),
    manifestFile,
    issues,
  );

  const structures = [];
  for (const file of await yamlFiles(path.join(dir, "structures"))) {
    const list = check(z.array(z.unknown()), await readYaml(file, issues), file, issues) ?? [];
    for (const [i, item] of list.entries()) {
      const s = check(StructureSchema, item, `${file} [${i}]`, issues);
      if (s) structures.push(s);
    }
  }

  const relations = [];
  for (const file of await yamlFiles(path.join(dir, "relations"))) {
    const list = check(z.array(RelationSchema), (await readYaml(file, issues)) ?? [], file, issues);
    if (list) relations.push(...list);
  }

  const sourcesFile = path.join(dir, "sources.yaml");
  const sources =
    check(SourcesFileSchema, await readYaml(sourcesFile, issues), sourcesFile, issues) ?? [];

  const descriptions: DescriptionSource[] = [];
  const descDir = path.join(dir, "descriptions");
  if (await exists(descDir)) {
    for (const f of (await readdir(descDir)).filter((f) => f.endsWith(".md")).sort()) {
      const file = path.join(descDir, f);
      const d = parseDescription(await readFile(file, "utf8"), file, issues);
      if (d) descriptions.push(d);
    }
  }

  if (!manifest) return null;
  return { dir, manifest, structures, relations, sources, descriptions };
}

export async function loadMeshManifest(
  file: string,
  issues: Issue[],
): Promise<MeshManifest | null> {
  let raw: string;
  try {
    raw = await readFile(file, "utf8");
  } catch {
    return null;
  }
  return check(MeshManifestSchema, JSON.parse(raw), file, issues);
}

export async function loadRegistry(file: string, issues: Issue[]): Promise<RegistryAsset[]> {
  return check(RegistryFileSchema, await readYaml(file, issues), file, issues) ?? [];
}

/**
 * Body regions from the asset pipeline (exploded view, ADR 0040), when it wrote them: structure ID
 * → region, share inside it, bones it moves with. Missing for species without `bodyRegions`.
 */
export async function loadBodyRegions(
  pipelineOut: string,
  speciesId: string,
): Promise<CompiledCatalog["bodyRegions"]> {
  const file = path.join(pipelineOut, speciesId, "body-regions.json");
  if (!existsSync(file)) return undefined;
  const raw = JSON.parse(await readFile(file, "utf8")) as { structures: unknown };
  return CompiledCatalogSchema.shape.bodyRegions.parse(raw.structures);
}
