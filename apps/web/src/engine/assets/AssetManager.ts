import { GLTFLoader, type GLTF } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";

/**
 * Loads GLB chunks with the Meshopt decoder configured once (CLAUDE.md §4.5).
 * Caches by URL; a failed load is dropped from the cache so it can be retried.
 * The KTX2 loader is added in Phase 2 together with textures.
 */
export class AssetManager {
  private loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  private cache = new Map<string, Promise<GLTF>>();

  load(url: string, onProgress?: (loaded: number, total: number) => void): Promise<GLTF> {
    const hit = this.cache.get(url);
    if (hit) return hit;
    const p = this.loader
      .loadAsync(url, (e) => onProgress?.(e.loaded, e.lengthComputable ? e.total : 0))
      .catch((err: unknown) => {
        this.cache.delete(url);
        throw err instanceof Error ? err : new Error(String(err));
      });
    this.cache.set(url, p);
    return p;
  }

  dispose(): void {
    this.cache.clear();
  }
}
