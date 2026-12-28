import { create } from "zustand";

/**
 * What is still changing on screen: a camera move, the exploded view's parts, a pending label
 * layout, and the post-processing effects until they have loaded (they arrive after the first
 * view and change the image). Exposed on the viewport as `data-settled` so tests (and tooling)
 * wait for a clear app state instead of a fixed time (owner review 12). Each source sets only its
 * own flag, and only when it changes.
 */
export type MotionSource = "camera" | "explode" | "labels" | "effects";

interface MotionState {
  busy: Record<MotionSource, boolean>;
  setBusy: (source: MotionSource, busy: boolean) => void;
}

export const useMotionStore = create<MotionState>()((set, get) => ({
  busy: { camera: false, explode: false, labels: false, effects: true },
  setBusy: (source, busy) => {
    if (get().busy[source] !== busy) set({ busy: { ...get().busy, [source]: busy } });
  },
}));

export function isSettled(s: Pick<MotionState, "busy">): boolean {
  return !s.busy.camera && !s.busy.explode && !s.busy.labels && !s.busy.effects;
}
