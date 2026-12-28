import { create } from "zustand";

export interface ChunkStatus {
  status: "loading" | "loaded" | "error";
  loaded: number;
  total: number;
  error?: string;
}

interface LoadingState {
  chunks: Record<string, ChunkStatus>;
  /** Increment to retry failed chunks. */
  retryToken: number;
  /** Unrecoverable renderer problems (no WebGL 2, context lost). */
  fatal: string | null;
  setChunk: (chunkId: string, status: ChunkStatus) => void;
  reset: () => void;
  retry: () => void;
  setFatal: (message: string | null) => void;
}

export const useLoadingStore = create<LoadingState>()((set) => ({
  chunks: {},
  retryToken: 0,
  fatal: null,
  setChunk: (chunkId, status) => set((s) => ({ chunks: { ...s.chunks, [chunkId]: status } })),
  reset: () => set({ chunks: {} }),
  retry: () => set((s) => ({ retryToken: s.retryToken + 1 })),
  setFatal: (fatal) => set({ fatal }),
}));

export function summarizeLoading(chunks: Record<string, ChunkStatus>) {
  const list = Object.values(chunks);
  const loaded = list.reduce((n, c) => n + c.loaded, 0);
  const total = list.reduce((n, c) => n + c.total, 0);
  return {
    loading: list.some((c) => c.status === "loading"),
    errors: list.filter((c) => c.status === "error").length,
    fraction: total > 0 ? loaded / total : 0,
  };
}
