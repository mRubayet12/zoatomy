import { create } from "zustand";
import type { CompiledCatalog, DescriptionsBundle, SpeciesIndex } from "@zoatomy/anatomy-schema";

export type SpeciesStatus = "idle" | "loading" | "ready" | "error";

interface SpeciesState {
  status: SpeciesStatus;
  error: string | null;
  index: SpeciesIndex | null;
  activeSpeciesId: string | null;
  catalog: CompiledCatalog | null;
  descriptions: DescriptionsBundle | null;
  setLoading: () => void;
  setError: (message: string) => void;
  setLoaded: (data: {
    index: SpeciesIndex;
    catalog: CompiledCatalog;
    descriptions: DescriptionsBundle | null;
  }) => void;
}

export const useSpeciesStore = create<SpeciesState>()((set) => ({
  status: "idle",
  error: null,
  index: null,
  activeSpeciesId: null,
  catalog: null,
  descriptions: null,
  setLoading: () => set({ status: "loading", error: null }),
  setError: (message) => set({ status: "error", error: message }),
  setLoaded: ({ index, catalog, descriptions }) =>
    set({
      status: "ready",
      error: null,
      index,
      catalog,
      descriptions,
      activeSpeciesId: catalog.speciesId,
    }),
}));
