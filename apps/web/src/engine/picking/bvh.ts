import { BufferAttribute, BufferGeometry, Mesh, Sphere, type Ray } from "three";
import { acceleratedRaycast, computeBoundsTree, disposeBoundsTree } from "three-mesh-bvh";
import { GenerateMeshBVHWorker } from "three-mesh-bvh/worker";

// Install three-mesh-bvh once (CLAUDE.md §8.3 item 5).
// three-mesh-bvh 0.10's own typings disagree on the return type (GeometryBVH vs MeshBVH); same object at runtime.
BufferGeometry.prototype.computeBoundsTree =
  computeBoundsTree as unknown as typeof BufferGeometry.prototype.computeBoundsTree;
BufferGeometry.prototype.disposeBoundsTree = disposeBoundsTree;

/**
 * Picking geometry (owner review item 13, 2026-12-23). Our chunks store positions as interleaved,
 * normalized 16-bit integers (Meshopt + quantization). three-mesh-bvh builds wrong trees on those:
 * rays missed the muscle under the cursor and hit a deeper one, so hover, label and selection
 * disagreed. Each mesh therefore raycasts a picking-only copy: plain Float32 positions and its own
 * index (a BVH build reorders the index). The copy is never uploaded to the GPU. Until a mesh has
 * its copy, it raycasts its own geometry without a BVH (slower, but correct).
 */
const proxies = new WeakMap<BufferGeometry, BufferGeometry>();

// Measurement only: `?perf=1&pickcopy=0` builds BVHs on the drawn geometry as before (wrong picks),
// to measure what the copies cost. Read once at startup (the URL sync rewrites the query later).
const startup =
  typeof location !== "undefined" ? new URLSearchParams(location.search) : new URLSearchParams();
const copiesOff = startup.get("perf") === "1" && startup.get("pickcopy") === "0";

function needsProxy(g: BufferGeometry): boolean {
  if (copiesOff) return false;
  const pos = g.getAttribute("position");
  return (
    "isInterleavedBufferAttribute" in pos || pos.normalized || !(pos.array instanceof Float32Array)
  );
}

/** The geometry raycasts use for `g`: `g` itself when its positions are plain Float32. */
export function pickGeometry(g: BufferGeometry): BufferGeometry {
  let p = proxies.get(g);
  if (p) return p;
  if (!needsProxy(g)) {
    proxies.set(g, g);
    return g;
  }
  const pos = g.getAttribute("position");
  const arr = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    arr[i * 3] = pos.getX(i);
    arr[i * 3 + 1] = pos.getY(i);
    arr[i * 3 + 2] = pos.getZ(i);
  }
  p = new BufferGeometry();
  p.setAttribute("position", new BufferAttribute(arr, 3));
  if (g.index) p.setIndex(new BufferAttribute(g.index.array.slice(), 1));
  p.boundingSphere = g.boundingSphere;
  p.boundingBox = g.boundingBox;
  proxies.set(g, p);
  return p;
}

/** True once `g`'s picking copy has its BVH. */
export function hasPickBvh(g: BufferGeometry): boolean {
  return !!proxies.get(g)?.boundsTree;
}

Mesh.prototype.raycast = function (this: Mesh, raycaster, intersects) {
  const proxy = proxies.get(this.geometry);
  if (!proxy?.boundsTree || proxy === this.geometry) {
    acceleratedRaycast.call(this, raycaster, intersects);
    return;
  }
  const own = this.geometry;
  this.geometry = proxy;
  try {
    acceleratedRaycast.call(this, raycaster, intersects);
  } finally {
    this.geometry = own;
  }
};

const sphere = new Sphere();

/** Prebuild counters, read by the performance measurement. */
export const bvhStats = { built: 0, errors: 0, lastError: "" };

/** Picking geometries whose BVH is being built in the worker. */
const pending = new WeakSet<BufferGeometry>();
let worker: GenerateMeshBVHWorker | null = null;

/**
 * Builds BVHs ahead of time in a Web Worker (CLAUDE.md §8.3 items 5 and 9), largest meshes first,
 * one at a time, so the first click or hover over a region never stalls on a build. Stops when
 * `cancelled()` turns true. Meshes that fail fall back to the lazy build below.
 */
export async function prebuildBoundsTrees(
  meshes: readonly Mesh[],
  cancelled: () => boolean,
): Promise<number> {
  const todo = [...new Set(meshes.map((m) => m.geometry))]
    .filter((g) => !hasPickBvh(g))
    .sort((a, b) => (b.index?.count ?? 0) - (a.index?.count ?? 0));
  if (!todo.length) return 0;
  worker ??= new GenerateMeshBVHWorker();
  let built = 0;
  for (const g of todo) {
    if (cancelled()) break;
    const p = pickGeometry(g);
    if (p.boundsTree || pending.has(p)) continue;
    pending.add(p);
    try {
      const bvh = await worker.generate(p);
      if (bvh) p.boundsTree = bvh as unknown as NonNullable<typeof p.boundsTree>;
      bvhStats.built++;
      built++;
    } catch (err) {
      // Left for the lazy build.
      bvhStats.errors++;
      bvhStats.lastError = err instanceof Error ? err.message : String(err);
    } finally {
      pending.delete(p);
    }
  }
  return built;
}

/**
 * Lazy fallback: builds BVHs for meshes whose bounding sphere the ray crosses and that don't have
 * one yet. A geometry still being built in the worker is skipped (it raycasts without a BVH for
 * now) rather than built twice on the main thread.
 */
export function ensureBoundsTrees(meshes: readonly Mesh[], ray: Ray): void {
  for (const m of meshes) {
    const g = m.geometry;
    if (hasPickBvh(g)) continue;
    if (!g.boundingSphere) g.computeBoundingSphere();
    sphere.copy(g.boundingSphere!).applyMatrix4(m.matrixWorld);
    if (!ray.intersectsSphere(sphere)) continue;
    const p = pickGeometry(g);
    if (!pending.has(p) && !p.boundsTree) p.computeBoundsTree();
  }
}
