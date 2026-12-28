import { useCallback, useMemo } from "react";
import { getCatalogIndex } from "@/data/catalogIndex";
import { useCameraStore } from "@/state/cameraStore";
import { useSelectionStore } from "@/state/selectionStore";
import { useSpeciesStore } from "@/state/speciesStore";
import { useNodeVisibility } from "../tree/useNodeVisibility";

/**
 * "Go to a structure": make it visible if hidden, select it (the tree reveals it), and focus the
 * camera on it (FR-SRCH-04, FR-REL-03).
 */
export function useGoTo() {
  const catalog = useSpeciesStore((s) => s.catalog);
  const index = useMemo(() => (catalog ? getCatalogIndex(catalog) : null), [catalog]);
  const { isVisible, setVisible } = useNodeVisibility(index);
  return useCallback(
    (id: string) => {
      if (!index?.get(id)) return;
      if (index.leaves(id).length && !isVisible(id)) setVisible(id, true);
      useSelectionStore.getState().select([id]);
      if (index.leaves(id).length) useCameraStore.getState().request({ type: "focus", ids: [id] });
    },
    [index, isVisible, setVisible],
  );
}
