import type { CatalogIndex } from "@/data/catalogIndex";

export interface TreeRow {
  /** Unique per row: the path from the root, because a node can appear under several parents (DAG). */
  key: string;
  id: string;
  depth: number;
  hasChildren: boolean;
  expanded: boolean;
  parentKey: string | null;
}

export const rowKey = (path: readonly string[]) => path.join("/");

/** Visible rows of the tree for the given expanded row keys, depth first. */
export function flattenTree(
  index: CatalogIndex,
  expanded: ReadonlySet<string>,
  grouping = index.defaultGrouping,
): TreeRow[] {
  const rows: TreeRow[] = [];
  const walk = (id: string, path: string[], depth: number, parentKey: string | null) => {
    const p = [...path, id];
    const key = rowKey(p);
    const kids = index.children(id, grouping);
    const isOpen = expanded.has(key);
    rows.push({ key, id, depth, hasChildren: kids.length > 0, expanded: isOpen, parentKey });
    if (isOpen) for (const k of kids) if (!path.includes(k)) walk(k, p, depth + 1, key);
  };
  for (const r of index.roots(grouping)) walk(r, [], 0, null);
  return rows;
}

/** Row keys to expand so a structure's first path is visible (FR-SEL-04). */
export function keysToReveal(
  index: CatalogIndex,
  id: string,
  grouping = index.defaultGrouping,
): string[] {
  const path = index.path(id, grouping);
  return path.slice(0, -1).map((_, i) => rowKey(path.slice(0, i + 1)));
}
