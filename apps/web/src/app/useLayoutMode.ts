import { useEffect } from "react";
import { useSelectionStore } from "@/state/selectionStore";
import { layoutFor, useUiStore } from "@/state/uiStore";

/**
 * Keeps the layout mode in step with the window width (CLAUDE.md §3.2), and on tablet and phone
 * opens the information panel (phone: the sheet at "peek") when a structure becomes selected,
 * as the docked panel does on desktop (FR-SEL-04).
 */
export function useLayoutMode(): void {
  useEffect(() => {
    const apply = () => useUiStore.getState().setLayout(layoutFor(window.innerWidth));
    apply();
    window.addEventListener("resize", apply);
    const unsub = useSelectionStore.subscribe((s, prev) => {
      const ui = useUiStore.getState();
      if (ui.layout === "desktop") return;
      if (s.selectedIds.length > 0 && s.selectedIds !== prev.selectedIds && !ui.infoOpen) {
        if (ui.layout === "phone") ui.setSheet("peek");
        ui.setPanelOpen("info", true);
      }
    });
    return () => {
      window.removeEventListener("resize", apply);
      unsub();
    };
  }, []);
}
