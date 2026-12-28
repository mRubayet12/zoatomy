import { Box3, Mesh, Sphere, Vector3, type Object3D } from "three";

export interface RegisteredStructure {
  id: string;
  chunkId: string;
  object: Object3D;
  meshes: Mesh[];
  materialPreset: string;
  /**
   * Preset per mesh (same order as `meshes`): a part's own preset from the pipeline (glTF material
   * extras, e.g. a muscle's tendon), else the structure's preset.
   */
  meshPresets: string[];
  /** Bounds as drawn (moved by the exploded view); `restBox` / `restSphere` where they rest. */
  box: Box3;
  sphere: Sphere;
  restBox: Box3;
  restSphere: Sphere;
  /** Exploded-view offset (world, m); zero at rest (ADR 0038). */
  offset: Vector3;
  pickable: boolean;
}

/**
 * Maps structure IDs ↔ three.js objects (CLAUDE.md §4.5). The single source of truth for
 * "which mesh is which structure". Wraps three.js lifetimes, so it is a class with dispose().
 */
export class StructureRegistry {
  private byId = new Map<string, RegisteredStructure>();
  private idByObject = new WeakMap<Object3D, string>();
  private chunks = new Set<string>();
  private listeners = new Set<() => void>();

  register(
    id: string,
    chunkId: string,
    object: Object3D,
    materialPreset: string,
  ): RegisteredStructure {
    object.updateWorldMatrix(true, true);
    const meshes: Mesh[] = [];
    object.traverse((o) => {
      this.idByObject.set(o, id);
      if (o instanceof Mesh) meshes.push(o);
    });
    const box = new Box3().setFromObject(object);
    const meshPresets = meshes.map((m) => {
      const material = Array.isArray(m.material) ? m.material[0] : m.material;
      const own = (material?.userData as { preset?: unknown } | undefined)?.preset;
      return typeof own === "string" ? own : materialPreset;
    });
    const entry: RegisteredStructure = {
      id,
      chunkId,
      object,
      meshes,
      materialPreset,
      meshPresets,
      box,
      sphere: box.getBoundingSphere(new Sphere()),
      restBox: box.clone(),
      restSphere: box.getBoundingSphere(new Sphere()),
      offset: new Vector3(),
      pickable: true,
    };
    this.byId.set(id, entry);
    return entry;
  }

  /** Bumped when display offsets change (no listeners are called: that runs every frame). */
  displayVersion = 0;

  /** Moves each structure's displayed bounds by its exploded-view offset (missing: back to rest). */
  setOffsets(offsets: ReadonlyMap<string, readonly [number, number, number]> | null): void {
    for (const e of this.byId.values()) {
      const o = offsets?.get(e.id);
      if (o) e.offset.set(o[0], o[1], o[2]);
      else if (e.offset.lengthSq() === 0) continue;
      else e.offset.set(0, 0, 0);
      e.box.copy(e.restBox).translate(e.offset);
      e.sphere.copy(e.restSphere).translate(e.offset);
    }
    this.boxCache = null;
    this.displayVersion++;
  }

  markChunkLoaded(chunkId: string): void {
    this.chunks.add(chunkId);
    this.notify();
  }

  hasChunk(chunkId: string): boolean {
    return this.chunks.has(chunkId);
  }

  get(id: string): RegisteredStructure | undefined {
    return this.byId.get(id);
  }

  entries(): IterableIterator<RegisteredStructure> {
    return this.byId.values();
  }

  get size(): number {
    return this.byId.size;
  }

  /** Finds the structure an object (e.g. a raycast hit) belongs to. */
  idForObject(object: Object3D): string | undefined {
    let o: Object3D | null = object;
    while (o) {
      const id = this.idByObject.get(o);
      if (id) return id;
      o = o.parent;
    }
    return undefined;
  }

  /** Visible, pickable meshes only (FR-SEL-01). */
  pickableMeshes(): Mesh[] {
    const out: Mesh[] = [];
    for (const e of this.byId.values()) {
      if (e.pickable && e.object.visible) out.push(...e.meshes);
    }
    return out;
  }

  /** Bounding box around every registered structure, or null when there is none. */
  /** Box around everything (cached until the registry changes; read every frame by some tools). */
  boundingBox(): Box3 | null {
    if (!this.byId.size) return null;
    if (!this.boxCache) {
      const box = new Box3();
      for (const e of this.byId.values()) box.union(e.box);
      this.boxCache = box;
    }
    return this.boxCache.clone();
  }
  private boxCache: Box3 | null = null;

  /** Bounding sphere around the given structures (or everything when ids is undefined). */
  boundingSphere(ids?: Iterable<string>): Sphere | null {
    const box = new Box3();
    let any = false;
    const list = ids
      ? [...ids].map((id) => this.byId.get(id)).filter((e) => !!e)
      : [...this.byId.values()];
    for (const e of list) {
      box.union(e.box);
      any = true;
    }
    return any ? box.getBoundingSphere(new Sphere()) : null;
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  notify(): void {
    this.boxCache = null;
    for (const fn of this.listeners) fn();
  }

  clear(): void {
    for (const e of this.byId.values()) e.object.removeFromParent();
    this.byId.clear();
    this.chunks.clear();
    this.notify();
  }

  dispose(): void {
    for (const e of this.byId.values()) {
      for (const m of e.meshes) m.geometry.dispose();
    }
    this.clear();
    this.listeners.clear();
  }
}
