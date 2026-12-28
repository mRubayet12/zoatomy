import { create } from "zustand";

/** Selections kept for back/forward (FR-REL-03). */
const HISTORY_MAX = 100;

interface SelectionState {
  /** Selected structure or group IDs, as chosen by the user (groups expand to leaves in the engine). */
  selectedIds: string[];
  hoveredId: string | null;
  /** What set the hover: the pointer over the 3D view, or a search-result preview. */
  hoverSource: "pointer" | "preview" | null;
  /** Past selections (non-empty ones), oldest first, and where we are in them (FR-REL-03). */
  history: string[][];
  historyIndex: number;
  select: (ids: string[]) => void;
  /** Adds the ID to the selection, or removes it if it is selected (Ctrl/Cmd+click, FR-SEL-06). */
  toggle: (id: string) => void;
  clear: () => void;
  /** Back and forward through earlier selections (Alt+← / Alt+→). */
  back: () => void;
  forward: () => void;
  setHovered: (id: string | null, source?: "pointer" | "preview") => void;
}

const same = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((x, i) => x === b[i]);

export const useSelectionStore = create<SelectionState>()((set, get) => {
  /** Selects and records the selection in the history (dropping anything ahead of it). */
  const record = (ids: string[]) =>
    set((s) => {
      const selectedIds = [...new Set(ids)];
      if (!selectedIds.length) return { selectedIds };
      const current = s.history[s.historyIndex];
      if (current && same(current, selectedIds)) return { selectedIds };
      const history = [...s.history.slice(0, s.historyIndex + 1), selectedIds].slice(-HISTORY_MAX);
      return { selectedIds, history, historyIndex: history.length - 1 };
    });
  return {
    selectedIds: [],
    hoveredId: null,
    hoverSource: null,
    history: [],
    historyIndex: -1,
    select: (ids) => record(ids),
    toggle: (id) => {
      const cur = get().selectedIds;
      record(cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]);
    },
    clear: () => set({ selectedIds: [] }),
    back: () =>
      set((s) => {
        // From an empty selection, "back" returns to the last one.
        const i = s.selectedIds.length ? s.historyIndex - 1 : s.historyIndex;
        const ids = s.history[i];
        return ids ? { selectedIds: ids, historyIndex: i } : {};
      }),
    forward: () =>
      set((s) => {
        const ids = s.history[s.historyIndex + 1];
        return ids ? { selectedIds: ids, historyIndex: s.historyIndex + 1 } : {};
      }),
    setHovered: (id, source = "pointer") => set({ hoveredId: id, hoverSource: id ? source : null }),
  };
});
