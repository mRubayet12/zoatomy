import { useEffect } from "react";
import { encodeUrlState } from "@/lib/urlState";
import { useCameraStore } from "@/state/cameraStore";
import { useSelectionStore } from "@/state/selectionStore";
import { useSpeciesStore } from "@/state/speciesStore";
import { encodeCut } from "@/lib/cut";
import { useLabelsStore } from "@/state/labelsStore";
import { useToolsStore } from "@/state/toolsStore";
import { useVisibilityStore } from "@/state/visibilityStore";

/**
 * Keeps the URL in sync with the shareable view state, debounced 300 ms (CLAUDE.md §4.6). A run
 * of changes can't hold the write off for longer than `MAX_WAIT_MS` after the first of them.
 */
export const DEBOUNCE_MS = 300;
export const MAX_WAIT_MS = 1000;

/** Delay for the next write: `DEBOUNCE_MS` after this change, capped by the pending run's start. */
export function writeDelay(now: number, pendingSince: number | null): number {
  if (pendingSince === null) return DEBOUNCE_MS;
  return Math.max(0, Math.min(DEBOUNCE_MS, pendingSince + MAX_WAIT_MS - now));
}

export function useUrlSync() {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let pendingSince: number | null = null;
    const write = () => {
      pendingSince = null;
      const { activeSpeciesId, catalog } = useSpeciesStore.getState();
      if (!activeSpeciesId || !catalog) return;
      const vis = useVisibilityStore.getState();
      // Omit `sys` while every system is as the manifest starts it.
      const allDefault = catalog.manifest.systems.every((s) => {
        const st = vis.systems[s.id];
        return !!st && st.visible === (s.defaultVisible ?? true) && st.opacity >= 1;
      });
      const query = encodeUrlState({
        speciesId: activeSpeciesId,
        selected: useSelectionStore.getState().selectedIds,
        ...(allDefault
          ? {}
          : {
              systems: catalog.manifest.systems
                .filter((s) => vis.systems[s.id]?.visible)
                .map((s) => ({ id: s.id, opacity: vis.systems[s.id]?.opacity ?? 1 })),
            }),
        isolate: vis.isolation.active,
        xray: useToolsStore.getState().xray,
        ...(encodeCut(useToolsStore.getState().cut)
          ? { cut: encodeCut(useToolsStore.getState().cut)! }
          : {}),
        ...(useToolsStore.getState().explode.amount > 0
          ? { explode: useToolsStore.getState().explode }
          : {}),
        labels: useLabelsStore.getState().enabled,
        latin: useLabelsStore.getState().enabled && useLabelsStore.getState().latin,
        ...(useCameraStore.getState().pose ? { camera: useCameraStore.getState().pose! } : {}),
      });
      if (query !== window.location.search) {
        window.history.replaceState(
          null,
          "",
          `${window.location.pathname}${query}${window.location.hash}`,
        );
      }
    };
    const schedule = () => {
      const now = performance.now();
      clearTimeout(timer);
      timer = setTimeout(write, writeDelay(now, pendingSince));
      pendingSince ??= now;
    };
    const unsubs = [
      useSelectionStore.subscribe(schedule),
      useVisibilityStore.subscribe(schedule),
      useSpeciesStore.subscribe(schedule),
      useToolsStore.subscribe(schedule),
      useLabelsStore.subscribe((s, p) => {
        if (s.enabled !== p.enabled || s.latin !== p.latin) schedule();
      }),
      useCameraStore.subscribe((s, p) => {
        if (s.pose !== p.pose) schedule();
      }),
    ];
    return () => {
      clearTimeout(timer);
      unsubs.forEach((u) => u());
    };
  }, []);
}
