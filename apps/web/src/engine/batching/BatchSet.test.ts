import { describe, expect, it } from "vitest";
import {
  BatchedMesh,
  BoxGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  type Material,
} from "three";
import {
  BATCHED_LAYER,
  BatchSet,
  geometrySignature,
  parseBatchKey,
  transparentKey,
} from "./BatchSet";

const mats = new Map<string, Material>();
const materialFor = (p: string, key: string) => {
  const k = `${p}|${key}`;
  if (!mats.has(k)) mats.set(k, new MeshStandardMaterial());
  return mats.get(k)!;
};

function setup(n: number, preset = "bone") {
  const parent = new Group();
  const meshes = Array.from({ length: n }, () => new Mesh(new BoxGeometry()));
  parent.add(...meshes);
  const set = new BatchSet();
  set.add(
    meshes.map((mesh) => ({ mesh, preset, layer: 2 })),
    parent,
    materialFor,
  );
  const batch = parent.children.find((o) => o instanceof BatchedMesh) as BatchedMesh;
  return { parent, meshes, set, batch };
}

describe("BatchSet (ADR 0009, 0010)", () => {
  it("batches meshes per preset and moves them off the camera layer", () => {
    const parent = new Group();
    const a = new Mesh(new BoxGeometry());
    const b = new Mesh(new BoxGeometry());
    const c = new Mesh(new BoxGeometry()); // only one of its preset: not worth a batch
    parent.add(a, b, c);
    const set = new BatchSet();
    set.add(
      [
        { mesh: a, preset: "bone", layer: 1 },
        { mesh: b, preset: "bone", layer: 1 },
        { mesh: c, preset: "muscle", layer: 2 },
      ],
      parent,
      materialFor,
    );
    expect(set.count).toBe(1);
    expect(set.isBatched(a) && set.isBatched(b)).toBe(true);
    expect(set.isBatched(c)).toBe(false);
    expect(a.layers.isEnabled(0)).toBe(false);
    expect(a.layers.isEnabled(BATCHED_LAYER)).toBe(true);
  });

  it("draws hovered or selected members on their own, keeping other layers", () => {
    const { meshes, set, batch } = setup(3);
    const [a, b, c] = meshes as unknown as [Mesh, Mesh, Mesh];
    a.layers.enable(10); // e.g. the outline's selection layer
    set.stage(a, null, true); // selected
    set.stage(b, "opaque", true);
    set.stage(c, "opaque", false); // hidden
    set.commit(materialFor);
    expect(set.drawnByBatch(a)).toBe(false);
    expect(a.layers.isEnabled(0) && a.layers.isEnabled(10)).toBe(true);
    expect(set.drawnByBatch(b)).toBe(true);
    expect(batch.getVisibleAt(1)).toBe(true);
    expect(batch.getVisibleAt(2)).toBe(false);
    expect(batch.material).toBe(materialFor("bone", "opaque"));
  });

  it("switches a batch to the translucent mode most members share", () => {
    const { meshes, set, batch } = setup(4);
    const key = transparentKey(0.2);
    meshes.forEach((m, i) => set.stage(m, i < 3 ? key : transparentKey(0.6), true));
    set.commit(materialFor);
    expect(batch.material).toBe(materialFor("bone", key));
    expect(batch.renderOrder).toBe(21);
    expect(meshes.map((m) => set.drawnByBatch(m))).toEqual([true, true, true, false]);
    expect(set.translucentBatches()).toEqual([{ object: batch, layer: 2 }]);
  });

  it("parses batch keys", () => {
    expect(parseBatchKey(transparentKey(0.42))).toEqual({
      state: "transparent",
      opacity: 0.4,
      clipped: false,
    });
    expect(parseBatchKey("ghost").state).toBe("ghost");
    // Cut by the cross-section plane (ADR 0035).
    expect(parseBatchKey("opaque|c")).toEqual({ state: "opaque", opacity: 1, clipped: true });
    expect(parseBatchKey(`${transparentKey(0.5)}|c`)).toEqual({
      state: "transparent",
      opacity: 0.5,
      clipped: true,
    });
  });

  it("separates geometries with different attribute layouts", () => {
    const box = new BoxGeometry();
    const noUv = new SphereGeometry();
    noUv.deleteAttribute("uv");
    expect(geometrySignature(box)).not.toBe(geometrySignature(noUv));
    expect(geometrySignature(box)).toBe(geometrySignature(new BoxGeometry(2, 2, 2)));
  });

  it("removes batches on dispose", () => {
    const { parent, set } = setup(2);
    set.dispose();
    expect(parent.children.some((o) => o instanceof BatchedMesh)).toBe(false);
  });
});

describe("LOD (ADR 0015)", () => {
  it("swaps to the light geometry only while its error stays under a pixel", async () => {
    const { PerspectiveCamera, BoxGeometry: Box } = await import("three");
    const parent = new Group();
    const full = [new Mesh(new Box(1, 1, 1, 8, 8, 8)), new Mesh(new Box(1, 1, 1, 8, 8, 8))];
    const light = full.map(() => new Mesh(new Box()));
    parent.add(...full);
    const set = new BatchSet();
    set.add(
      full.map((mesh, i) => ({
        mesh,
        preset: "muscle",
        layer: 2,
        lod: { mesh: light[i]!, error: 0.001 },
      })),
      parent,
      materialFor,
    );
    const cam = new PerspectiveCamera(35, 1, 0.01, 100);
    const pxPerM = 1000; // at 1 m
    cam.position.set(0, 0, 0.5); // 0.001 m × 1000 / 0.5 = 2 px: full detail
    cam.updateMatrixWorld();
    expect(set.updateLod(cam, pxPerM)).toBe(false);
    expect(set.lodActiveCount).toBe(0);
    expect(set.drawnTriangles(full[0]!)).toBe(768); // 8×8 segments × 6 faces × 2
    cam.position.set(0, 0, 4); // 0.25 px: light (below LOD_ON_PX 0.4)
    cam.updateMatrixWorld();
    expect(set.updateLod(cam, pxPerM)).toBe(true);
    expect(set.lodActiveCount).toBe(2);
    // Drawn triangles follow the active level of detail (12 for a plain box).
    expect(set.drawnTriangles(full[0]!)).toBe(12);
    cam.position.set(0, 0, 2); // 0.5 px: stays light (hysteresis, below LOD_OFF_PX 0.55)
    cam.updateMatrixWorld();
    expect(set.updateLod(cam, pxPerM)).toBe(false);
    cam.position.set(0, 0, 1.6); // 0.625 px: back to full
    cam.updateMatrixWorld();
    expect(set.updateLod(cam, pxPerM)).toBe(true);
    expect(set.lodActiveCount).toBe(0);
  });
});
