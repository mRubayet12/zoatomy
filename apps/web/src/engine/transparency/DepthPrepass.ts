import {
  BufferAttribute,
  BufferGeometry,
  Mesh,
  MeshBasicMaterial,
  type BatchedMesh,
  type Camera,
  type Object3D,
  type Scene,
  type WebGLRenderer,
} from "three";

/**
 * Translucent layers without sorting artifacts (CLAUDE.md §6.6, ADR 0010).
 *
 * Translucent structures are grouped in layers by system, drawn deepest first (renderOrder
 * layer×10+1). Right before a layer's colour, its marker (renderOrder layer×10) writes the depth of
 * all that layer's translucent surfaces. The colour pass then only blends each layer's front-most
 * surface: no inner faces of a muscle showing through, no popping as objects re-sort while
 * rotating. Outer layers still blend over inner ones, and opaque structures show through every
 * layer.
 *
 * The marker is a degenerate triangle whose onBeforeRender draws the members depth-only with
 * renderer.renderBufferDirect, so it costs one draw per member and nothing when no layer is
 * translucent.
 */
export class DepthPrepass {
  /**
   * Depth-only. A small polygon offset pushes the pre-pass depth just behind the surface, so the
   * colour pass (a different shader, so not bit-identical depth) never z-fights with it.
   */
  private readonly depthMaterial = new MeshBasicMaterial({
    colorWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });
  private markers = new Map<number, { marker: Mesh; members: Object3D[] }>();
  private readonly geometry = new BufferGeometry();

  constructor(private readonly parent: Object3D) {
    this.geometry.setAttribute("position", new BufferAttribute(new Float32Array(9), 3));
  }

  /** Sets this frame's translucent members per layer (replaces the previous set). */
  setLayers(layers: ReadonlyMap<number, Object3D[]>): void {
    for (const [layer, entry] of this.markers) {
      if (!layers.has(layer)) {
        entry.marker.removeFromParent();
        this.markers.delete(layer);
      }
    }
    for (const [layer, members] of layers) {
      let entry = this.markers.get(layer);
      if (!entry) {
        entry = { marker: this.createMarker(layer), members };
        this.parent.add(entry.marker);
        this.markers.set(layer, entry);
      }
      entry.members = members;
    }
  }

  get layerCount(): number {
    return this.markers.size;
  }

  private createMarker(layer: number): Mesh {
    // Transparent so it sorts into the transparent list with its layer; never visible itself.
    const marker = new Mesh(
      this.geometry,
      new MeshBasicMaterial({
        transparent: true,
        opacity: 0,
        depthWrite: false,
        colorWrite: false,
      }),
    );
    marker.name = `depth-prepass:${layer}`;
    marker.renderOrder = layer * 10;
    marker.frustumCulled = false;
    marker.raycast = () => undefined;
    marker.onBeforeRender = (renderer, scene, camera) =>
      this.drawDepth(renderer, scene, camera, this.markers.get(layer)?.members ?? []);
    return marker;
  }

  private drawDepth(
    renderer: WebGLRenderer,
    scene: Scene,
    camera: Camera,
    members: readonly Object3D[],
  ): void {
    for (const o of members) {
      if (!(o instanceof Mesh) || !isShown(o, camera)) continue;
      // This frame's matrices (the member itself may not have been rendered yet).
      o.modelViewMatrix.multiplyMatrices(camera.matrixWorldInverse, o.matrixWorld);
      o.normalMatrix.getNormalMatrix(o.modelViewMatrix);
      if ((o as Mesh & { isBatchedMesh?: boolean }).isBatchedMesh) {
        // Prepares the batch's per-instance draw ranges for this camera (culling, sorting).
        (o as unknown as BatchedMesh).onBeforeRender(
          renderer,
          scene,
          camera,
          o.geometry,
          o.material as MeshBasicMaterial,
          null as never,
        );
      }
      renderer.renderBufferDirect(camera, scene, o.geometry, this.depthMaterial, o, null as never);
    }
  }

  dispose(): void {
    for (const { marker } of this.markers.values()) {
      marker.removeFromParent();
      (marker.material as MeshBasicMaterial).dispose();
    }
    this.markers.clear();
    this.geometry.dispose();
    this.depthMaterial.dispose();
  }
}

/** Visible in the world (self and ancestors) and on a layer the camera renders. */
function isShown(o: Object3D, camera: Camera): boolean {
  if (!o.layers.test(camera.layers)) return false;
  for (let p: Object3D | null = o; p; p = p.parent) if (!p.visible) return false;
  return true;
}
