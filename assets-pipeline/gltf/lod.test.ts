import { beforeAll, describe, expect, it } from "vitest";
import { Document } from "@gltf-transform/core";
import { MeshoptSimplifier } from "meshoptimizer";
import { simplifyInPlace, simplifyMesh, simplifyToCap } from "./lod.ts";

/** A finely tessellated flat grid: simplifies to very few triangles at ~zero error. */
function grid(n: number) {
  const pos: number[] = [];
  const idx: number[] = [];
  for (let y = 0; y <= n; y++) for (let x = 0; x <= n; x++) pos.push(x / n, y / n, 0);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const a = y * (n + 1) + x;
      idx.push(a, a + 1, a + n + 1, a + 1, a + n + 2, a + n + 1);
    }
  return { positions: Float32Array.from(pos), indices: Uint32Array.from(idx) };
}

describe("simplifyMesh (LOD)", () => {
  beforeAll(() => MeshoptSimplifier.ready);
  it("reduces triangles within the error limit and compacts vertices", () => {
    const g = grid(20);
    const r = simplifyMesh(g.positions, g.indices, { ratio: 0.3, maxError: 0.001 });
    expect(r.indices.length / 3).toBeLessThanOrEqual((g.indices.length / 3) * 0.3);
    expect(r.error).toBeLessThanOrEqual(0.001);
    expect(Math.max(...r.indices)).toBe(r.remap.length - 1);
    expect(r.remap.length).toBeLessThan(g.positions.length / 3);
  });
});

describe("simplifyToCap (over-tessellated source parts)", () => {
  it("brings a part down to the cap", async () => {
    const g = grid(40); // 3,200 triangles
    const r = await simplifyToCap(g.positions, g.indices, 500);
    expect(r.indices.length / 3).toBeLessThanOrEqual(500 * 1.05);
    expect(r.error).toBeLessThanOrEqual(0.005);
  });
});

describe("simplifyInPlace (lite variant)", () => {
  it("keeps the structure node, its name and extras, with a lighter mesh", async () => {
    const g = grid(20);
    const doc = new Document();
    const buffer = doc.createBuffer();
    const prim = doc
      .createPrimitive()
      .setAttribute(
        "POSITION",
        doc.createAccessor().setType("VEC3").setArray(g.positions).setBuffer(buffer),
      )
      .setIndices(doc.createAccessor().setType("SCALAR").setArray(g.indices).setBuffer(buffer));
    const node = doc
      .createNode("hs.bone.test")
      .setMesh(doc.createMesh("m").addPrimitive(prim))
      .setExtras({ structureId: "hs.bone.test", schema: 1 });
    doc.createScene().addChild(node);
    const r = await simplifyInPlace(doc, [node], { ratio: 0.4, maxError: 0.0005 });
    expect(r.before).toBe(800);
    expect(r.after).toBeLessThanOrEqual(320);
    expect(node.getName()).toBe("hs.bone.test");
    expect(node.getExtras()).toEqual({ structureId: "hs.bone.test", schema: 1 });
    expect(doc.getRoot().listMeshes()).toHaveLength(1);
  });
});
