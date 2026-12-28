import { describe, expect, it } from "vitest";
import { smoothNormalsWithin, weldNormalsAcross } from "./weldNormals.ts";

describe("weldNormalsAcross (skin seams)", () => {
  it("averages normals of coincident vertices from different meshes", () => {
    // 60° apart: same side of the surface, so they merge.
    const a = { positions: [0, 0, 0, 1, 0, 0], normals: new Float32Array([1, 0, 0, 0, 1, 0]) };
    const b = { positions: [0, 0, 0], normals: new Float32Array([0.5, Math.sqrt(3) / 2, 0]) };
    expect(weldNormalsAcross([a, b])).toBe(2);
    const expected = [expect.closeTo(Math.sqrt(3) / 2, 5), expect.closeTo(0.5, 5), 0];
    expect(Array.from(a.normals.slice(0, 3))).toEqual(expected);
    expect(Array.from(b.normals)).toEqual(expected);
    expect(Array.from(a.normals.slice(3))).toEqual([0, 1, 0]); // not shared: unchanged
  });
  it("never mixes opposite-facing surfaces (inner and outer side of a shell)", () => {
    const outer = { positions: [0, 0, 0], normals: new Float32Array([0, 0, 1]) };
    const inner = { positions: [0, 0, 0], normals: new Float32Array([0, 0, -1]) };
    weldNormalsAcross([outer, inner]);
    expect(Array.from(outer.normals)).toEqual([0, 0, 1]);
    expect(Array.from(inner.normals)).toEqual([0, 0, -1]);
  });
});

describe("smoothNormalsWithin", () => {
  it("evens out a crease without moving vertices, and keeps unit length", () => {
    // Two triangles folded along the shared edge (0,1): normals differ by 90°.
    const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1]);
    const normals = new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, -1, 0]);
    const before = Float32Array.from(positions);
    smoothNormalsWithin(positions, normals, [0, 1, 2, 0, 3, 1], 2);
    expect(Array.from(positions)).toEqual(Array.from(before));
    for (let i = 0; i < 4; i++) {
      const l = Math.hypot(normals[i * 3]!, normals[i * 3 + 1]!, normals[i * 3 + 2]!);
      expect(l).toBeCloseTo(1, 5);
    }
    // The far corners now lean toward each other.
    expect(normals[2 * 3 + 1]!).toBeLessThan(0);
    expect(normals[3 * 3 + 2]!).toBeGreaterThan(0);
  });
});
