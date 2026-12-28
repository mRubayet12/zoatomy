import type { CompiledCatalog } from "@zoatomy/anatomy-schema";
import { getCatalogIndex } from "./catalogIndex";

const cache = new WeakMap<CompiledCatalog, ReadonlyMap<string, readonly string[]>>();

/**
 * For each structure shown by another system's `alsoShows` (e.g. the eyeballs with the skin,
 * owner review 13): the systems that show it. Memoized per catalog.
 */
export function alsoShownBy(catalog: CompiledCatalog): ReadonlyMap<string, readonly string[]> {
  const hit = cache.get(catalog);
  if (hit) return hit;
  const index = getCatalogIndex(catalog);
  const out = new Map<string, string[]>();
  for (const sys of catalog.manifest.systems)
    for (const node of sys.alsoShows ?? [])
      for (const id of [node, ...index.descendants(node)])
        out.set(id, [...new Set([...(out.get(id) ?? []), sys.id])]);
  cache.set(catalog, out);
  return out;
}
