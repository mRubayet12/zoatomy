import type { CompiledCatalog, Structure } from "@zoatomy/anatomy-schema";

/**
 * Read-only lookups over a compiled catalog: by ID, children, ancestors, leaves, paths.
 * Built once per catalog and cached. Works for any species (no hard-coded anatomy).
 */
export interface CatalogIndex {
  catalog: CompiledCatalog;
  defaultGrouping: string;
  get: (id: string) => Structure | undefined;
  roots: (grouping?: string) => readonly string[];
  children: (id: string, grouping?: string) => readonly string[];
  /** All ancestors in a grouping, nearest first (breadth-first over a DAG). */
  ancestors: (id: string, grouping?: string) => readonly string[];
  /** The first path from a root to this node (for breadcrumbs and tree reveal). */
  path: (id: string, grouping?: string) => readonly string[];
  /** All descendants (any depth). */
  descendants: (id: string, grouping?: string) => readonly string[];
  /**
   * The node itself if it is a mesh-bearing structure; for a region, the meshes it is part of;
   * otherwise its mesh-bearing descendants.
   */
  leaves: (id: string, grouping?: string) => readonly string[];
  systemName: (systemId: string) => string | undefined;
}

const cache = new WeakMap<CompiledCatalog, CatalogIndex>();

export function getCatalogIndex(catalog: CompiledCatalog): CatalogIndex {
  const hit = cache.get(catalog);
  if (hit) return hit;
  const idx = buildIndex(catalog);
  cache.set(catalog, idx);
  return idx;
}

function buildIndex(catalog: CompiledCatalog): CatalogIndex {
  const byId = new Map(catalog.structures.map((s) => [s.id as string, s]));
  const defaultGrouping =
    catalog.manifest.groupings.find((g) => g.default)?.id ??
    catalog.manifest.groupings[0]?.id ??
    "";
  const parentsOf = new Map<string, Map<string, string[]>>();
  for (const s of catalog.structures) {
    for (const p of s.parents) {
      let g = parentsOf.get(p.grouping);
      if (!g) parentsOf.set(p.grouping, (g = new Map()));
      g.set(s.id, [...(g.get(s.id) ?? []), p.parent]);
    }
  }
  const memo = <T>() => new Map<string, T>();
  const ancestorsMemo = memo<string[]>();
  const pathMemo = memo<string[]>();
  const descMemo = memo<string[]>();

  const children = (id: string, grouping = defaultGrouping) =>
    catalog.groupings[grouping]?.children[id] ?? [];

  const ancestors = (id: string, grouping = defaultGrouping) => {
    const key = `${grouping}|${id}`;
    const hit = ancestorsMemo.get(key);
    if (hit) return hit;
    const out: string[] = [];
    const seen = new Set<string>([id]);
    let frontier = [id];
    while (frontier.length) {
      const next: string[] = [];
      for (const n of frontier) {
        for (const p of parentsOf.get(grouping)?.get(n) ?? []) {
          if (seen.has(p)) continue;
          seen.add(p);
          out.push(p);
          next.push(p);
        }
      }
      frontier = next;
    }
    ancestorsMemo.set(key, out);
    return out;
  };

  const path = (id: string, grouping = defaultGrouping) => {
    const key = `${grouping}|${id}`;
    const hit = pathMemo.get(key);
    if (hit) return hit;
    const out = [id];
    const seen = new Set([id]);
    let cur = id;
    for (;;) {
      const p = parentsOf.get(grouping)?.get(cur)?.[0];
      if (!p || seen.has(p)) break;
      out.unshift(p);
      seen.add(p);
      cur = p;
    }
    pathMemo.set(key, out);
    return out;
  };

  const descendants = (id: string, grouping = defaultGrouping) => {
    const key = `${grouping}|${id}`;
    const hit = descMemo.get(key);
    if (hit) return hit;
    const out: string[] = [];
    const seen = new Set<string>();
    const stack = [...children(id, grouping)];
    while (stack.length) {
      const n = stack.pop()!;
      if (seen.has(n)) continue;
      seen.add(n);
      out.push(n);
      stack.push(...children(n, grouping));
    }
    descMemo.set(key, out);
    return out;
  };

  const isLeaf = (id: string) => byId.get(id)?.meshStatus === "present";

  return {
    catalog,
    defaultGrouping,
    get: (id) => byId.get(id),
    roots: (grouping = defaultGrouping) => catalog.groupings[grouping]?.roots ?? [],
    children,
    ancestors,
    path,
    descendants,
    leaves: (id, grouping = defaultGrouping) => {
      if (isLeaf(id)) return [id];
      const region = byId.get(id)?.region;
      if (region) return region.of as readonly string[];
      return descendants(id, grouping).filter(isLeaf);
    },
    systemName: (systemId) => catalog.manifest.systems.find((s) => s.id === systemId)?.name.en,
  };
}
