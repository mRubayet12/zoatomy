import { create } from "zustand";

/** One placed label (ADR 0034). The anchor is a visible point on the structure, in meters. */
export interface LabelItem {
  /** A structure ID, or "group:…" for a group labelled as one. */
  id: string;
  /** Structure selected when the label is clicked. */
  target: string;
  text: string;
  slot: number;
  anchor: [number, number, number];
  /** Box position relative to the anchor on screen, and which side the leader line meets. */
  dx: number;
  dy: number;
  side: -1 | 1;
  /** Box size in CSS pixels. */
  w: number;
  h: number;
}
/** Where each label's anchor is on screen now (CSS px); `on` false when off screen. */
export type LabelScreen = Record<string, { x: number; y: number; on: boolean }>;

interface LabelsState {
  enabled: boolean;
  latin: boolean;
  items: LabelItem[];
  screen: LabelScreen;
  setEnabled: (on: boolean) => void;
  toggle: () => void;
  setLatin: (on: boolean) => void;
  toggleLatin: () => void;
  setItems: (items: LabelItem[]) => void;
  setScreen: (screen: LabelScreen) => void;
}

/** Labels (FR-EXP-06): off by default; Latin names optional. */
export const useLabelsStore = create<LabelsState>()((set) => ({
  enabled: false,
  latin: false,
  items: [],
  screen: {},
  setEnabled: (enabled) => set(enabled ? { enabled } : { enabled, items: [], screen: {} }),
  toggle: () =>
    set((s) => (s.enabled ? { enabled: false, items: [], screen: {} } : { enabled: true })),
  setLatin: (latin) => set({ latin }),
  toggleLatin: () => set((s) => ({ latin: !s.latin })),
  setItems: (items) => set({ items }),
  setScreen: (screen) => set({ screen }),
}));
