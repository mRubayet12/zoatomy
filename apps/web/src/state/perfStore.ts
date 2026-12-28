import { create } from "zustand";

/** Render statistics, written by the engine a few times per second (CLAUDE.md §8.5). */
export interface PerfStats {
  fps: number;
  frameMs: number;
  p95Ms: number;
  calls: number;
  triangles: number;
  geometries: number;
  textures: number;
  programs: number;
  dpr: number;
  structures: number;
  /** Batched structures drawn with their light version (ADR 0015). */
  lodActive: number;
}

interface PerfState {
  stats: PerfStats | null;
  setStats: (s: PerfStats) => void;
}

export const usePerfStore = create<PerfState>()((set) => ({
  stats: null,
  setStats: (stats) => set({ stats }),
}));

/** p95 of a list of numbers (pure, tested). */
export function percentile(values: readonly number[], p: number): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const i = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[i]!;
}
