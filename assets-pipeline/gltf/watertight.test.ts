import { Document } from "@gltf-transform/core";
import { describe, expect, it } from "vitest";
import { openEdges } from "./watertight";

function node(positions: number[], indices: number[]) {
  const doc = new Document();
  const buf = doc.createBuffer();
  const prim = doc
    .createPrimitive()
    .setAttribute(
      "POSITION",
      doc.createAccessor().setType("VEC3").setArray(new Float32Array(positions)).setBuffer(buf),
    )
    .setIndices(
      doc.createAccessor().setType("SCALAR").setArray(new Uint32Array(indices)).setBuffer(buf),
    );
  return doc.createNode("n").setMesh(doc.createMesh("m").addPrimitive(prim));
}

describe("openEdges", () => {
  it("is 0 for a closed tetrahedron, even with duplicated vertices", () => {
    const p = [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1];
    // Each face with its own copies of the corners (as an exporter splitting normals would).
    const faces = [
      [0, 2, 1],
      [0, 1, 3],
      [1, 2, 3],
      [0, 3, 2],
    ];
    const pos: number[] = [];
    faces.forEach((f) => f.forEach((i) => pos.push(p[i * 3]!, p[i * 3 + 1]!, p[i * 3 + 2]!)));
    expect(
      openEdges(
        node(
          pos,
          pos.map((_, i) => i).filter((i) => i < pos.length / 3),
        ),
      ),
    ).toBe(0);
  });
  it("counts the border of an open sheet", () => {
    expect(openEdges(node([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0], [0, 1, 2, 0, 2, 3]))).toBe(4);
  });
});
