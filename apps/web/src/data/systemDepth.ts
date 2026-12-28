import type { CompiledCatalog } from "@zoatomy/anatomy-schema";

export interface SystemDepth {
  /** Innermost depth-layer index of a system's structures (higher = deeper); -1 without data. */
  depthOf: (systemId: string) => number;
  /**
   * Draw order of a system's translucent layer: deeper systems first (1, 2, …), so outer layers
   * blend over inner ones (§6.6, ADR 0010).
   */
  layerOrder: (systemId: string) => number;
}

const cache = new WeakMap<CompiledCatalog, SystemDepth>();

/** Per-system depth from the species' depth layers (outermost first) and structure data. */
export function getSystemDepth(catalog: CompiledCatalog): SystemDepth {
  const hit = cache.get(catalog);
  if (hit) return hit;
  const layers = catalog.manifest.depthLayers as readonly string[];
  const depth = new Map<string, number>();
  for (const sys of catalog.manifest.systems) depth.set(sys.id, -1);
  for (const s of catalog.structures) {
    const i = s.depthLayer ? layers.indexOf(s.depthLayer) : -1;
    for (const sys of s.systems) depth.set(sys, Math.max(depth.get(sys) ?? -1, i));
  }
  const ranked = [...depth.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const order = new Map(ranked.map(([id], i) => [id, i + 1]));
  const result: SystemDepth = {
    depthOf: (id) => depth.get(id) ?? -1,
    layerOrder: (id) => order.get(id) ?? ranked.length + 1,
  };
  cache.set(catalog, result);
  return result;
}
