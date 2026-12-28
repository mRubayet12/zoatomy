import { create } from "zustand";

/**
 * Where the cross-section plane's drag handle is on screen (ADR 0035), published by the engine:
 * beside the cut (CSS px), the on-screen direction of the plane's normal, and how many pixels one
 * unit of `position` moves along it. `on` false when the plane is behind the camera.
 */
export interface CutHandleState {
  x: number;
  y: number;
  nx: number;
  ny: number;
  pxPerUnit: number;
  on: boolean;
  set: (s: Omit<CutHandleState, "set">) => void;
}

export const useCutHandleStore = create<CutHandleState>()((set) => ({
  x: 0,
  y: 0,
  nx: 0,
  ny: -1,
  pxPerUnit: 1,
  on: false,
  set: (s) => set(s),
}));
