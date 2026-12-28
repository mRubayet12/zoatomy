import { create } from "zustand";
import { DEFAULT_CUT, type CutState } from "@/lib/cut";

/** Exploded view (ADR 0038): slider value (0–1), scope, panel. */
export interface ExplodeState {
  amount: number;
  scope: "all" | "selection";
}

/**
 * Exploration tools state (CLAUDE.md §4.4): X-ray (FR-EXP-05), cross-section (FR-EXP-07),
 * exploded view (FR-EXP-08). The cross-section and the exploded view work one at a time: turning
 * one on turns the other off (ADR 0038).
 */
interface ToolsState {
  explode: ExplodeState;
  explodePanel: boolean;
  /** Space (CSS px) the exploded-view panel covers: at the bottom (phones) or at the left. */
  explodePanelInset: { bottom: number; left: number };
  setExplodePanelInset: (inset: { bottom: number; left: number }) => void;
  /** Bumped when the user changes the exploded view: the engine frames the parts when they settle. */
  explodeFrameSeq: number;
  setExplode: (patch: Partial<ExplodeState>) => void;
  setExplodePanel: (open: boolean) => void;
  toggleExplode: () => void;
  /** As setExplode, from the user: the engine frames the parts once they settle (owner review 8). */
  changeExplode: (patch: Partial<ExplodeState>) => void;
  xray: boolean;
  setXray: (on: boolean) => void;
  toggleXray: () => void;
  cut: CutState;
  /** The cross-section panel is open. */
  cutPanel: boolean;
  /** True while the plane's handle is being dragged (frame-time measurement, hover off). */
  cutDragging: boolean;
  setCut: (patch: Partial<CutState>) => void;
  resetCut: () => void;
  toggleCut: () => void;
  setCutPanel: (open: boolean) => void;
  setCutDragging: (on: boolean) => void;
  /** Bumped when the user turns the cut on or picks a direction: the engine frames the cut face. */
  cutFrameSeq: number;
  frameCut: () => void;
  /** Height (CSS px) of the cross-section panel when it covers the bottom of the viewport (phones). */
  /** Viewport covered by the cut panel (CSS px): below on phones, left on desktop. */
  cutPanelInset: { bottom: number; left: number };
  setCutPanelInset: (px: { bottom: number; left: number }) => void;
}

export const useToolsStore = create<ToolsState>()((set) => ({
  explode: { amount: 0, scope: "all" },
  explodePanel: false,
  explodePanelInset: { bottom: 0, left: 0 },
  setExplodePanelInset: (explodePanelInset) => set({ explodePanelInset }),
  explodeFrameSeq: 0,
  setExplode: (patch) =>
    set((s) => {
      const explode = { ...s.explode, ...patch };
      // One at a time: exploding turns the cross-section off.
      return explode.amount > 0 && s.cut.active
        ? { explode, cut: { ...s.cut, active: false }, cutPanel: false }
        : { explode };
    }),
  setExplodePanel: (explodePanel) =>
    set(explodePanel ? { explodePanel, cutPanel: false } : { explodePanel }),
  changeExplode: (patch) => {
    useToolsStore.getState().setExplode(patch);
    set((s) => ({ explodeFrameSeq: s.explodeFrameSeq + 1 }));
  },
  toggleExplode: () =>
    set((s) => {
      const on = !s.explodePanel;
      return on
        ? {
            explodeFrameSeq: s.explodeFrameSeq + 1,
            explodePanel: true,
            explode: { ...s.explode, amount: s.explode.amount > 0 ? s.explode.amount : 0.5 },
            cut: { ...s.cut, active: false },
            cutPanel: false,
          }
        : {
            explodePanel: false,
            explode: { ...s.explode, amount: 0 },
            explodeFrameSeq: s.explodeFrameSeq + 1,
          };
    }),
  xray: false,
  setXray: (xray) => set({ xray }),
  toggleXray: () => set((s) => ({ xray: !s.xray })),
  cut: DEFAULT_CUT,
  cutPanel: false,
  cutDragging: false,
  setCut: (patch) =>
    set((s) => {
      const cut = { ...s.cut, ...patch };
      // One at a time: cutting brings the parts back together.
      return cut.active && s.explode.amount > 0
        ? { cut, explode: { ...s.explode, amount: 0 }, explodePanel: false }
        : { cut };
    }),
  resetCut: () => set((s) => ({ cut: { ...DEFAULT_CUT, active: s.cut.active } })),
  toggleCut: () =>
    set((s) => ({
      cut: { ...s.cut, active: !s.cut.active },
      cutPanel: !s.cut.active,
      cutFrameSeq: s.cut.active ? s.cutFrameSeq : s.cutFrameSeq + 1,
      ...(!s.cut.active ? { explode: { ...s.explode, amount: 0 }, explodePanel: false } : {}),
    })),
  setCutPanel: (cutPanel) => set({ cutPanel }),
  setCutDragging: (cutDragging) => set({ cutDragging }),
  cutFrameSeq: 0,
  frameCut: () => set((s) => ({ cutFrameSeq: s.cutFrameSeq + 1 })),
  cutPanelInset: { bottom: 0, left: 0 },
  setCutPanelInset: (cutPanelInset) => set({ cutPanelInset }),
}));
