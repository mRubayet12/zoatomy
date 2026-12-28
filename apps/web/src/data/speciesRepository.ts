import type {
  Attributions,
  CompiledCatalog,
  DescriptionsBundle,
  SpeciesIndex,
} from "@zoatomy/anatomy-schema";

type SchemaName =
  | "SpeciesIndexSchema"
  | "CompiledCatalogSchema"
  | "DescriptionsBundleSchema"
  | "AttributionsSchema";

/** Resolves a generated-file path against the app's base URL. */
export function assetUrl(path: string): string {
  return new URL(path, new URL(import.meta.env.BASE_URL, window.location.href)).toString();
}

async function fetchJson<T>(path: string, schema: SchemaName): Promise<T> {
  const res = await fetch(assetUrl(path));
  if (!res.ok) throw new Error(`Could not load ${path} (HTTP ${res.status})`);
  const data: unknown = await res.json();
  // Validate content at runtime in development only (CLAUDE.md §4.1); production trusts the
  // build. The dynamic import keeps Zod out of the production bundle entirely.
  if (import.meta.env.DEV) {
    const schemas = await import("@zoatomy/anatomy-schema");
    return schemas[schema].parse(data) as T;
  }
  return data as T;
}

export function loadSpeciesIndex(): Promise<SpeciesIndex> {
  return fetchJson<SpeciesIndex>("generated/species-index.json", "SpeciesIndexSchema");
}

/** Picks the requested species, else the first real species, else the first (fixture) one. */
export function chooseSpecies(index: SpeciesIndex, requested?: string) {
  return (
    index.species.find((s) => s.id === requested) ??
    index.species.find((s) => !s.fixture) ??
    index.species[0]
  );
}

export async function loadSpecies(
  entry: SpeciesIndex["species"][number],
): Promise<{ catalog: CompiledCatalog; descriptions: DescriptionsBundle | null }> {
  const [catalog, descriptions] = await Promise.all([
    fetchJson<CompiledCatalog>(entry.catalog, "CompiledCatalogSchema"),
    // Descriptions are optional extras; a failure here must not block the atlas.
    fetchJson<DescriptionsBundle>(entry.descriptions, "DescriptionsBundleSchema").catch(() => null),
  ]);
  return { catalog, descriptions };
}

/** The species' attributions (generated from the asset registry), for the Attributions page. */
export function loadAttributions(entry: SpeciesIndex["species"][number]): Promise<Attributions> {
  return fetchJson<Attributions>(entry.attributions, "AttributionsSchema");
}
