import type { LayerState, NodeOverride } from "./resolveVisibility";

/**
 * Which systems need their chunks loaded now (FR-SYS-07). A system is needed when it is shown,
 * when a node of it is explicitly shown (e.g. a search result in a hidden system, FR-SRCH-04), or
 * when one of its structures is selected or isolated. Pure, so it is unit-tested.
 */
export function neededSystems(input: {
  systems: Readonly<Record<string, LayerState>>;
  overrides: Readonly<Record<string, NodeOverride>>;
  selectedIds: readonly string[];
  isolatedIds: Iterable<string>;
  systemsOf: (structureId: string) => readonly string[] | undefined;
}): Set<string> {
  const out = new Set<string>();
  for (const [id, s] of Object.entries(input.systems)) if (s.visible && s.opacity > 0) out.add(id);
  const add = (structureId: string) => {
    for (const sys of input.systemsOf(structureId) ?? []) out.add(sys);
  };
  for (const [id, o] of Object.entries(input.overrides)) if (o.visible) add(id);
  input.selectedIds.forEach(add);
  for (const id of input.isolatedIds) add(id);
  return out;
}

/**
 * Chunks to load: those with at least one needed system, and those holding structures a needed
 * system also shows (`alsoFor`, e.g. the eyeballs' chunk with the skin).
 */
export function neededChunks<
  C extends { id: string; systems: readonly string[]; alsoFor?: readonly string[] | undefined },
>(chunks: readonly C[], systems: ReadonlySet<string>): C[] {
  return chunks.filter(
    (c) => c.systems.some((s) => systems.has(s)) || !!c.alsoFor?.some((s) => systems.has(s)),
  );
}
