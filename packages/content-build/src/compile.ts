import { compareNames } from "./numberOrder.ts";
import MiniSearch from "minisearch";
import {
  SEARCH_FIELDS,
  SEARCH_STORE_FIELDS,
  normalizeSearchTerm,
  type Attributions,
  type CompiledCatalog,
  type CompiledChunk,
  type DescriptionsBundle,
  type RegistryAsset,
  type Relation,
  type SearchDocument,
  type StructureId,
} from "@zoatomy/anatomy-schema";
import type { SpeciesSource } from "./types.ts";

/** Builds per-grouping roots and ordered child lists. */
export function buildGroupings(species: SpeciesSource): CompiledCatalog["groupings"] {
  const out: CompiledCatalog["groupings"] = {};
  for (const g of species.manifest.groupings) {
    const children: Record<string, { id: StructureId; order: number; idx: number }[]> = {};
    const hasParent = new Set<string>();
    species.structures.forEach((s, idx) => {
      for (const p of s.parents) {
        if (p.grouping !== g.id) continue;
        hasParent.add(s.id);
        (children[p.parent] ??= []).push({
          id: s.id,
          order: p.order ?? Number.MAX_SAFE_INTEGER,
          idx,
        });
      }
    });
    const sorted: Record<string, StructureId[]> = {};
    for (const [parent, list] of Object.entries(children)) {
      sorted[parent] = list.sort((a, b) => a.order - b.order || a.idx - b.idx).map((c) => c.id);
    }
    // Roots: structures that have children or are system roots in this grouping, but no parent.
    const systemRoots = new Set<string>(species.manifest.systems.map((s) => s.rootNode));
    const roots = species.structures
      .filter(
        (s) =>
          !hasParent.has(s.id) &&
          (sorted[s.id] !== undefined || (g.default && systemRoots.has(s.id))),
      )
      .map((s) => s.id);
    if (g.default) {
      // In the default grouping, order roots like the systems list in the manifest.
      const order = species.manifest.systems.map((s) => s.rootNode as string);
      roots.sort((a, b) => rank(order, a) - rank(order, b));
    }
    out[g.id] = { roots, children: sorted };
  }
  return out;
}

function rank(order: string[], id: string): number {
  const i = order.indexOf(id);
  return i === -1 ? order.length : i;
}

/** Symmetric relation types are stored once in content and expanded both ways here (§7.5). */
export function expandRelations(species: SpeciesSource): Relation[] {
  const symmetric = new Set<string>(
    species.manifest.relationTypes.filter((r) => r.symmetric).map((r) => r.id),
  );
  const out: Relation[] = [];
  const seen = new Set<string>();
  const push = (r: Relation) => {
    const key = `${r.from}|${r.type}|${r.to}`;
    if (!seen.has(key)) {
      seen.add(key);
      out.push(r);
    }
  };
  for (const r of species.relations) {
    push(r);
    if (symmetric.has(r.type)) push({ ...r, from: r.to, to: r.from });
  }
  // The info panel lists them in this order: by the related structure's name in number order
  // (owner review 12: ribs first to ninth, not alphabetically), then by the other end's name.
  const name = new Map<string, string>(species.structures.map((s) => [s.id, s.names.preferred.en]));
  const n = (id: string) => name.get(id) ?? id;
  return out.sort((a, b) => compareNames(n(a.to), n(b.to)) || compareNames(n(a.from), n(b.from)));
}

export function compileCatalog(
  species: SpeciesSource,
  chunks: CompiledChunk[],
  bodyRegions?: CompiledCatalog["bodyRegions"],
): CompiledCatalog {
  const { assetChunks: _chunks, ...manifest } = species.manifest;
  return {
    schema: 1,
    speciesId: species.manifest.id,
    manifest,
    chunks,
    structures: species.structures,
    relations: expandRelations(species),
    groupings: buildGroupings(species),
    sources: species.sources,
    ...(bodyRegions ? { bodyRegions } : {}),
  };
}

export function buildSearchIndex(species: SpeciesSource): string {
  const ms = new MiniSearch<SearchDocument>({
    fields: [...SEARCH_FIELDS],
    storeFields: [...SEARCH_STORE_FIELDS],
    processTerm: normalizeSearchTerm,
  });
  ms.addAll(
    species.structures.map((s) => ({
      id: s.id,
      name: s.names.preferred.en,
      latin: s.names.latin ?? "",
      synonyms: (s.names.synonyms ?? []).map((t) => t.en).join(" | "),
      systems: s.systems,
      laterality: s.laterality ?? "",
    })),
  );
  return JSON.stringify(ms);
}

export function compileDescriptions(species: SpeciesSource): DescriptionsBundle {
  const descriptions: DescriptionsBundle["descriptions"] = {};
  for (const d of species.descriptions) {
    descriptions[d.structureId] = {
      structureId: d.structureId as StructureId,
      paragraphs: d.paragraphs,
      sources: d.sources,
      ...(d.license !== undefined ? { license: d.license } : {}),
    };
  }
  return { schema: 1, descriptions };
}

export function compileAttributions(
  registry: RegistryAsset[],
  chunkAssets: { assetIds: readonly string[]; structureIds: StructureId[] }[],
): Attributions {
  const byAsset = new Map<string, Set<StructureId>>();
  for (const c of chunkAssets) {
    for (const a of c.assetIds) {
      const set = byAsset.get(a) ?? new Set();
      c.structureIds.forEach((id) => set.add(id));
      byAsset.set(a, set);
    }
  }
  return {
    schema: 1,
    assets: registry
      .filter((a) => byAsset.has(a.id))
      .map((a) => ({
        id: a.id,
        ...(a.title !== undefined ? { title: a.title } : {}),
        author: a.author,
        ...(a.url !== undefined ? { url: a.url } : {}),
        attribution: a.attribution,
        license: a.license,
        ...(a.licenseUrl !== undefined ? { licenseUrl: a.licenseUrl } : {}),
        shareAlike: a.shareAlike,
        ...(a.adaptedLicense !== undefined ? { adaptedLicense: a.adaptedLicense } : {}),
        ...(a.adaptedLicenseUrl !== undefined ? { adaptedLicenseUrl: a.adaptedLicenseUrl } : {}),
        source: a.source,
        modifications: a.modifications,
        structures: [...(byAsset.get(a.id) ?? [])],
      })),
  };
}
