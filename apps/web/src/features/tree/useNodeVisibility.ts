import { useCallback } from "react";
import { alsoShownBy } from "@/data/alsoShown";
import type { CatalogIndex } from "@/data/catalogIndex";
import { resolveVisibility } from "@/state/resolveVisibility";
import { useVisibilityStore } from "@/state/visibilityStore";

/**
 * Visibility of any hierarchy node for the UI: a group counts as visible if any of its
 * mesh-bearing leaves is visible. Toggling a system root toggles the system itself. A region has
 * no mesh of its own, so its settings act on the meshes it is part of.
 */
export function useNodeVisibility(index: CatalogIndex | null) {
  const systems = useVisibilityStore((s) => s.systems);
  const overrides = useVisibilityStore((s) => s.overrides);
  const isolation = useVisibilityStore((s) => s.isolation);
  const setNodeVisible = useVisibilityStore((s) => s.setNodeVisible);
  const setSystemVisible = useVisibilityStore((s) => s.setSystemVisible);
  const setNodeOpacity = useVisibilityStore((s) => s.setNodeOpacity);
  const setSystemOpacity = useVisibilityStore((s) => s.setSystemOpacity);

  const isVisible = useCallback(
    (id: string): boolean => {
      if (!index) return false;
      const leaves = index.leaves(id);
      const check = (leafId: string) => {
        const s = index.get(leafId);
        return s
          ? resolveVisibility({
              structureId: leafId,
              systems: s.systems,
              ancestors: index.ancestors(leafId),
              systemState: systems,
              overrides,
              isolation,
              shownBy: alsoShownBy(index.catalog).get(leafId) ?? [],
            }).visible
          : false;
      };
      // Nodes without meshes (e.g. planned structures) follow their own resolved state.
      return leaves.length ? leaves.some(check) : check(id);
    },
    [index, systems, overrides, isolation],
  );

  /** The nodes a setting on `id` applies to: a region's hosts, otherwise the node itself. */
  const targets = useCallback(
    (id: string): readonly string[] => index?.get(id)?.region?.of ?? [id],
    [index],
  );

  const setVisible = useCallback(
    (id: string, visible: boolean) => {
      if (!index) return;
      const system = index.catalog.manifest.systems.find((s) => s.rootNode === id);
      if (system) setSystemVisible(system.id, visible);
      else for (const t of targets(id)) setNodeVisible(t, visible, index.descendants(t));
    },
    [index, targets, setNodeVisible, setSystemVisible],
  );

  /** Effective opacity setting of a node: its own or nearest ancestor's override, else its system's. */
  const opacityOf = useCallback(
    (id: string): number => {
      if (!index) return 1;
      id = targets(id)[0] ?? id;
      for (const c of [id, ...index.ancestors(id)]) {
        const o = overrides[c]?.opacity;
        if (o !== undefined) return o;
      }
      const own = index.get(id)?.systems ?? [];
      return own.reduce((m, sys) => Math.max(m, systems[sys]?.opacity ?? 1), 0) || 1;
    },
    [index, targets, overrides, systems],
  );

  /** True when the node has its own opacity setting (so it can be reset). */
  const hasOwnOpacity = useCallback(
    (id: string) => targets(id).some((t) => overrides[t]?.opacity !== undefined),
    [targets, overrides],
  );

  /** Sets a node's opacity (FR-SYS-05); `null` resets it. A system root sets the system's opacity. */
  const setOpacity = useCallback(
    (id: string, opacity: number | null) => {
      if (!index) return;
      const system = index.catalog.manifest.systems.find((s) => s.rootNode === id);
      if (system) setSystemOpacity(system.id, opacity ?? 1);
      else for (const t of targets(id)) setNodeOpacity(t, opacity, index.descendants(t));
    },
    [index, targets, setNodeOpacity, setSystemOpacity],
  );

  return { isVisible, setVisible, opacityOf, hasOwnOpacity, setOpacity };
}
