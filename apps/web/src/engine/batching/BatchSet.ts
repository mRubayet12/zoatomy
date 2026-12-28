import {
  BatchedMesh,
  Matrix4,
  Vector3,
  type BufferGeometry,
  type Camera,
  type Material,
  type Mesh,
  type Object3D,
} from "three";

/**
 * Layer for meshes whose drawing is done by a batch. The camera renders layer 0 only, so these
 * meshes are skipped by the main pass but stay in the scene for picking (the raycaster enables this
 * layer), bounds and focus. ADR 0009.
 */
export const BATCHED_LAYER = 2;

/**
 * What a mesh needs this frame, if a batch may draw it: "opaque", "t:<opacity>" (translucent,
 * opacity bucket) or "ghost". `null` = needs its own draw (hovered, selected).
 */
export type BatchKey = string | null;

export const transparentKey = (opacity: number): string => `t:${Math.round(opacity * 20) / 20}`;

/** Parses a batch key back to a material state and opacity. */
export function parseBatchKey(key: string): {
  state: "opaque" | "transparent" | "ghost";
  opacity: number;
  /** Cut by the cross-section plane ("|c" suffix, ADR 0035). */
  clipped: boolean;
} {
  const clipped = key.endsWith("|c");
  const k = clipped ? key.slice(0, -2) : key;
  if (k === "opaque") return { state: "opaque", opacity: 1, clipped };
  if (k === "ghost") return { state: "ghost", opacity: 1, clipped };
  return { state: "transparent", opacity: Number(k.slice(2)), clipped };
}

interface Batch {
  batch: BatchedMesh;
  preset: string;
  /** Translucent draw order of the members' system (ADR 0010). */
  layer: number;
  members: Mesh[];
  /** The key the batch draws this frame. */
  mode: string;
}

interface Slot {
  batch: Batch;
  instance: number;
  key: BatchKey;
  visible: boolean;
  /** Level of detail (ADR 0015): geometry ids, error in meters, world center, current choice. */
  lod?: {
    full: number;
    light: number;
    /** Triangles of the light version. */
    lightTriangles: number;
    error: number;
    center: Vector3;
    active: boolean;
  };
}

/** One mesh to batch, optionally with a lighter version for zoomed-out views (ADR 0015). */
export interface BatchItem {
  mesh: Mesh;
  preset: string;
  layer: number;
  lod?: { mesh: Mesh; error: number };
}

/** Switch to the light version below this projected error (device pixels); back above LOD_OFF_PX. */
export const LOD_ON_PX = 0.4;
export const LOD_OFF_PX = 0.55;

/** Geometries can share a batch only with identical attribute layouts (three's BatchedMesh rule). */
export function geometrySignature(g: BufferGeometry): string {
  const attrs = Object.entries(g.attributes)
    .map(([name, a]) => `${name}:${a.itemSize}:${a.normalized ? 1 : 0}:${a.array.constructor.name}`)
    .sort();
  return `${g.index ? "i" : "n"}|${attrs.join(",")}`;
}

/**
 * Draws many structures that share a chunk and a material preset in one call (CLAUDE.md §8.3 item 4).
 * Each structure keeps its own Mesh (registry, picking, outline).
 *
 * Each frame the caller stages what every mesh needs (stage), then commit picks one mode per batch:
 * the key most of its visible members share (opaque, one translucent opacity, or ghost). Members
 * with that key draw in the batch; the rest (hovered, selected, or an odd opacity) draw on their
 * own. So whole-system opacity and X-ray stay batched (ADR 0009, 0010). Has dispose().
 */
export function triangleCount(g: BufferGeometry): number {
  return Math.floor((g.index?.count ?? g.attributes.position?.count ?? 0) / 3);
}

/** Modes drawn translucently in depth-pre-passed layers: translucent and ghost. */
const layered = (mode: string) => mode.startsWith("t:") || mode.startsWith("ghost");

export class BatchSet {
  private slots = new Map<Mesh, Slot>();
  private batches: Batch[] = [];
  private readonly tmp = new Matrix4();
  private readonly inverseParent = new Matrix4();
  private readonly eye = new Vector3();

  /** Batches the given meshes under `parent`, grouped by preset, layer and geometry layout. */
  add(
    items: readonly BatchItem[],
    parent: Object3D,
    materialFor: (preset: string, key: string) => Material,
  ): void {
    parent.updateWorldMatrix(true, false);
    this.inverseParent.copy(parent.matrixWorld).invert();
    const groups = new Map<string, { preset: string; layer: number; items: BatchItem[] }>();
    for (const item of items) {
      if (this.slots.has(item.mesh)) continue;
      const sig = geometrySignature(item.mesh.geometry);
      // A LOD is usable only with the same layout and the same transform (shared quantization).
      item.mesh.updateWorldMatrix(true, false);
      item.lod?.mesh.updateWorldMatrix(true, false);
      const lodOk =
        item.lod &&
        geometrySignature(item.lod.mesh.geometry) === sig &&
        item.lod.mesh.matrixWorld.equals(item.mesh.matrixWorld);
      const key = `${item.preset}|${item.layer}|${sig}`;
      const g = groups.get(key) ?? { preset: item.preset, layer: item.layer, items: [] };
      g.items.push(lodOk ? item : { mesh: item.mesh, preset: item.preset, layer: item.layer });
      groups.set(key, g);
    }
    for (const { preset, layer, items: group } of groups.values()) {
      if (group.length < 2) continue; // nothing to save
      const meshes = group.map((i) => i.mesh);
      let vertices = 0;
      let indices = 0;
      for (const i of group) {
        for (const g of [i.mesh.geometry, i.lod?.mesh.geometry]) {
          if (!g) continue;
          vertices += g.attributes.position!.count;
          indices += g.index?.count ?? 0;
        }
      }
      const batch = new BatchedMesh(
        meshes.length,
        vertices,
        indices,
        materialFor(preset, "opaque"),
      );
      batch.name = `batch:${preset}`;
      batch.userData.batch = true;
      const entry: Batch = { batch, preset, layer, members: meshes, mode: "opaque" };
      for (const item of group) {
        const m = item.mesh;
        const geometryId = batch.addGeometry(m.geometry);
        const instance = batch.addInstance(geometryId);
        batch.setMatrixAt(instance, this.tmp.multiplyMatrices(this.inverseParent, m.matrixWorld));
        const slot: Slot = { batch: entry, instance, key: "opaque", visible: true };
        if (item.lod) {
          if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
          slot.lod = {
            full: geometryId,
            light: batch.addGeometry(item.lod.mesh.geometry),
            lightTriangles: triangleCount(item.lod.mesh.geometry),
            error: item.lod.error,
            center: m.geometry.boundingSphere!.center.clone().applyMatrix4(m.matrixWorld),
            active: false,
          };
        }
        this.slots.set(m, slot);
        this.place(m, true, true);
      }
      parent.add(batch);
      this.batches.push(entry);
    }
  }

  /** Copies a batched mesh's current world matrix into its instance (after a display scale). */
  refreshMatrix(mesh: Mesh): void {
    const slot = this.slots.get(mesh);
    if (!slot) return;
    slot.batch.batch.setMatrixAt(
      slot.instance,
      this.tmp.multiplyMatrices(this.inverseParent, mesh.matrixWorld),
    );
  }

  isBatched(mesh: Mesh): boolean {
    return this.slots.has(mesh);
  }

  /** Records what a mesh needs this frame (applied by commit). */
  stage(mesh: Mesh, key: BatchKey, visible: boolean): void {
    const slot = this.slots.get(mesh);
    if (!slot) return;
    slot.key = key;
    slot.visible = visible;
  }

  /** Chooses each batch's mode and places every member in its batch or on its own. */
  commit(materialFor: (preset: string, key: string) => Material): void {
    for (const b of this.batches) {
      const counts = new Map<string, number>();
      for (const m of b.members) {
        const s = this.slots.get(m)!;
        if (s.visible && s.key) counts.set(s.key, (counts.get(s.key) ?? 0) + 1);
      }
      let mode = "opaque";
      let best = counts.get("opaque") ?? 0;
      for (const [k, n] of counts) if (n > best) [mode, best] = [k, n];
      b.mode = mode;
      const material = materialFor(b.preset, mode);
      if (b.batch.material !== material) b.batch.material = material;
      // Translucent and ghost batches join their layer's depth pre-pass (ADR 0010).
      b.batch.renderOrder = layered(mode) ? b.layer * 10 + 1 : 0;
      for (const m of b.members) {
        const s = this.slots.get(m)!;
        this.place(m, s.key === mode, s.visible);
      }
    }
  }

  /** True when the mesh is drawn by its batch this frame. */
  drawnByBatch(mesh: Mesh): boolean {
    const s = this.slots.get(mesh);
    return !!s && s.visible && s.key === s.batch.mode;
  }

  /**
   * Picks full or light geometry per batched structure from its projected error: light only while
   * `error × pixelsPerMeterAt1m / distance` stays under LOD_ON_PX (with hysteresis), so the swap is
   * never visible. Returns true if anything changed. Individually drawn meshes (hover, selection,
   * outline, picking) always use full detail.
   */
  updateLod(camera: Camera, pixelsPerMeterAt1m: number): boolean {
    let changed = false;
    const eye = camera.getWorldPosition(this.eye);
    for (const slot of this.slots.values()) {
      const lod = slot.lod;
      if (!lod) continue;
      const px = (lod.error * pixelsPerMeterAt1m) / Math.max(1e-3, eye.distanceTo(lod.center));
      const active = lod.active ? px < LOD_OFF_PX : px < LOD_ON_PX;
      if (active === lod.active) continue;
      lod.active = active;
      slot.batch.batch.setGeometryIdAt(slot.instance, active ? lod.light : lod.full);
      changed = true;
    }
    return changed;
  }

  /**
   * Triangles a mesh draws this frame: its light version while the batch draws it at low detail,
   * else its own geometry (individually drawn meshes always use full detail).
   */
  drawnTriangles(mesh: Mesh): number {
    const s = this.slots.get(mesh);
    if (s?.lod?.active && this.drawnByBatch(mesh)) return s.lod.lightTriangles;
    return triangleCount(mesh.geometry);
  }

  /** Number of batched structures currently drawn with their light version. */
  get lodActiveCount(): number {
    let n = 0;
    for (const s of this.slots.values()) if (s.lod?.active) n++;
    return n;
  }

  /** Batches drawing translucent this frame, with their layer (for the depth pre-pass). */
  translucentBatches(): { object: BatchedMesh; layer: number }[] {
    return this.batches
      .filter((b) => layered(b.mode) && b.members.some((m) => this.drawnByBatch(m)))
      .map((b) => ({ object: b.batch, layer: b.layer }));
  }

  private place(mesh: Mesh, byBatch: boolean, visible: boolean): void {
    const slot = this.slots.get(mesh)!;
    slot.batch.batch.setVisibleAt(slot.instance, byBatch && visible);
    // enable/disable (not set) so other layers, e.g. the outline's selection layer, are kept.
    if (byBatch) {
      mesh.layers.disable(0);
      mesh.layers.enable(BATCHED_LAYER);
    } else {
      mesh.layers.enable(0);
      mesh.layers.disable(BATCHED_LAYER);
    }
  }

  get count(): number {
    return this.batches.length;
  }

  dispose(): void {
    for (const { batch } of this.batches) {
      batch.removeFromParent();
      batch.dispose();
    }
    this.batches = [];
    this.slots.clear();
  }
}
