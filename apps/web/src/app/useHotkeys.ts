import { useEffect } from "react";
import { getCatalogIndex } from "@/data/catalogIndex";
import { useCameraStore } from "@/state/cameraStore";
import { useSelectionStore } from "@/state/selectionStore";
import { useSpeciesStore } from "@/state/speciesStore";
import { useUiStore } from "@/state/uiStore";
import { useLabelsStore } from "@/state/labelsStore";
import { useToolsStore } from "@/state/toolsStore";
import { useVisibilityStore } from "@/state/visibilityStore";
import { SEARCH_INPUT_ID } from "@/features/search/SearchBox";

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

/**
 * Global keyboard shortcuts (CLAUDE.md §3.3, FR-CAM-04/05/06, FR-SEL-05/08/09).
 * View shortcuts come from the species manifest, not from code.
 */
export function useHotkeys() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // A tooltip on the focused control takes Escape to close itself; Escape then still does its
      // app action (owner review 11: on a slow device the tooltip reopened between presses and
      // swallowed every Escape). Dialogs and menus keep Escape for themselves.
      const onlyTooltip =
        e.key === "Escape" &&
        !!document.querySelector("[role='tooltip']") &&
        !document.querySelector("[role='dialog'], [role='menu'], [role='listbox']");
      if (e.defaultPrevented && !onlyTooltip) return;
      // Search: Ctrl/Cmd+K anywhere, "/" when not typing (FR-SRCH-01).
      if ((e.key === "k" || e.key === "K") && (e.metaKey || e.ctrlKey) && !e.altKey) {
        document.getElementById(SEARCH_INPUT_ID)?.focus();
        e.preventDefault();
        return;
      }
      // Back and forward through earlier selections (FR-REL-03): Alt+← / Alt+→.
      if (
        e.altKey &&
        !e.metaKey &&
        !e.ctrlKey &&
        (e.key === "ArrowLeft" || e.key === "ArrowRight") &&
        !isTyping(e.target)
      ) {
        const sel = useSelectionStore.getState();
        if (e.key === "ArrowLeft") sel.back();
        else sel.forward();
        e.preventDefault();
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target)) return;
      if (e.key === "/") {
        document.getElementById(SEARCH_INPUT_ID)?.focus();
        e.preventDefault();
        return;
      }
      // Camera keys when the viewport has focus (§3.3): arrows orbit, Shift+arrows pan, +/- zoom.
      if (e.target instanceof HTMLCanvasElement) {
        const cam = useCameraStore.getState();
        const step = 15;
        const arrows: Record<string, [number, number]> = {
          ArrowLeft: [-1, 0],
          ArrowRight: [1, 0],
          ArrowUp: [0, -1],
          ArrowDown: [0, 1],
        };
        const a = arrows[e.key];
        if (a) {
          if (e.shiftKey) cam.request({ type: "pan", x: a[0] * 0.08, y: -a[1] * 0.08 });
          else cam.request({ type: "orbit", azimuthDeg: -a[0] * step, polarDeg: a[1] * step });
          e.preventDefault();
          return;
        }
        if (e.key === "+" || e.key === "=" || e.key === "-" || e.key === "_") {
          cam.request({ type: "zoom", factor: e.key === "-" || e.key === "_" ? 1 / 1.25 : 1.25 });
          e.preventDefault();
          return;
        }
      }
      if (e.key === "?") {
        useUiStore.getState().setHelpOpen(true);
        e.preventDefault();
        return;
      }
      const catalog = useSpeciesStore.getState().catalog;
      const camera = useCameraStore.getState();
      const sel = useSelectionStore.getState();
      const vis = useVisibilityStore.getState();
      const ui = useUiStore.getState();

      const view = catalog?.manifest.views.find((v) => v.shortcut === e.key);
      if (view) {
        camera.request({ type: "view", viewId: view.id });
      } else if (e.key === "Home" || e.key === "r" || e.key === "R") {
        camera.request({ type: "reset" });
      } else if ((e.key === "f" || e.key === "F") && sel.selectedIds.length) {
        camera.request({ type: "focus", ids: sel.selectedIds });
      } else if (e.key === "Escape") {
        if (sel.selectedIds.length) sel.clear();
        else if (vis.isolation.active) vis.exitIsolation();
        else return;
      } else if (e.key === "[") {
        ui.togglePanel("sidebar");
      } else if (e.key === "]") {
        ui.togglePanel("info");
      } else if (e.key === "H" && e.shiftKey) {
        vis.showAll();
      } else if (e.key === "h" && catalog && sel.selectedIds.length) {
        const index = getCatalogIndex(catalog);
        for (const id of sel.selectedIds) vis.setNodeVisible(id, false, index.descendants(id));
      } else if ((e.key === "x" || e.key === "X") && catalog) {
        useToolsStore.getState().toggleXray();
      } else if ((e.key === "c" || e.key === "C") && !e.metaKey && !e.ctrlKey && catalog) {
        useToolsStore.getState().toggleCut();
      } else if ((e.key === "e" || e.key === "E") && !e.metaKey && !e.ctrlKey && catalog) {
        useToolsStore.getState().toggleExplode();
      } else if (e.key === "L" && e.shiftKey && catalog) {
        useLabelsStore.getState().toggleLatin();
      } else if (e.key === "l" && catalog) {
        useLabelsStore.getState().toggle();
      } else if ((e.key === "i" || e.key === "I") && catalog) {
        if (vis.isolation.active) vis.exitIsolation();
        else if (sel.selectedIds.length) {
          const index = getCatalogIndex(catalog);
          vis.isolate(sel.selectedIds.flatMap((id) => index.leaves(id)));
        }
      } else {
        return;
      }
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
