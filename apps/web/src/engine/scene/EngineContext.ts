import { createContext, useContext } from "react";
import type { AssetManager } from "../assets/AssetManager";
import type { BatchSet } from "../batching/BatchSet";
import type { MaterialLibrary } from "../materials/MaterialLibrary";
import type { StructureRegistry } from "../registry/StructureRegistry";

export interface Engine {
  registry: StructureRegistry;
  assets: AssetManager;
  materials: MaterialLibrary;
  /** Batched drawing of plain opaque structures (ADR 0009). */
  batches: BatchSet;
}

export const EngineContext = createContext<Engine | null>(null);

export function useEngine(): Engine {
  const e = useContext(EngineContext);
  if (!e) throw new Error("useEngine must be used inside <Viewport>");
  return e;
}
