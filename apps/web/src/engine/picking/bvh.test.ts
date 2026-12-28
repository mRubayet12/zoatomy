import { describe, expect, it } from "vitest";
import {
  BufferGeometry,
  InterleavedBuffer,
  InterleavedBufferAttribute,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Raycaster,
  Uint32BufferAttribute,
  Vector3,
} from "three";
import { ensureBoundsTrees, hasPickBvh, pickGeometry } from "./bvh";

/**
 * A quad stored like our chunks: interleaved, normalized Int16 positions (Meshopt + quantization),
 * with the dequantization in the node matrix. three-mesh-bvh mis-builds trees on such data (owner
 * review item 13), so picking must use the Float32 copy.
 */
function quantizedQuad(z: number): Mesh {
  const s = 32767;
  // x, y, z, padding per vertex (stride 4), unit square at the given depth (normalized).
  const data = new Int16Array([-s, -s, 0, 0, s, -s, 0, 0, s, s, 0, 0, -s, s, 0, 0]);
  const buffer = new InterleavedBuffer(data, 4);
  const g = new BufferGeometry();
  g.setAttribute("position", new InterleavedBufferAttribute(buffer, 3, 0, true));
  g.setIndex(new Uint32BufferAttribute([0, 1, 2, 0, 2, 3], 1));
  const m = new Mesh(g, new MeshBasicMaterial());
  // Dequantize to a 0.2 m square at depth z.
  m.matrixAutoUpdate = false;
  m.matrix.copy(new Matrix4().makeScale(0.1, 0.1, 1).setPosition(0, 0, z));
  m.updateMatrixWorld(true);
  return m;
}

describe("picking geometry for quantized meshes", () => {
  it("raycasts the nearest of two stacked quads through the Float32 copy and its BVH", () => {
    const front = quantizedQuad(0.5);
    const back = quantizedQuad(0);
    const ray = new Raycaster(new Vector3(0.05, 0.05, 2), new Vector3(0, 0, -1));
    ensureBoundsTrees([front, back], ray.ray);
    expect(hasPickBvh(front.geometry)).toBe(true);
    expect(pickGeometry(front.geometry).getAttribute("position").array).toBeInstanceOf(
      Float32Array,
    );
    const hits = ray.intersectObjects([back, front], false);
    expect(hits[0]?.object).toBe(front);
    expect(hits[0]?.distance).toBeCloseTo(1.5, 5);
    // The mesh keeps its own (quantized) geometry for drawing.
    expect(front.geometry.getAttribute("position").normalized).toBe(true);
  });

  it("misses outside the quads", () => {
    const quad = quantizedQuad(0);
    const ray = new Raycaster(new Vector3(0.5, 0.5, 2), new Vector3(0, 0, -1));
    ensureBoundsTrees([quad], ray.ray);
    expect(ray.intersectObjects([quad], false)).toHaveLength(0);
  });
});
