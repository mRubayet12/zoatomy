import { describe, expect, it } from "vitest";
import { explodeVector, sphereFromBounds, unionBounds } from "./manifestMath.ts";
import { box, sphere } from "./primitives.ts";

describe("manifest math", () => {
  it("encloses a box in a sphere", () => {
    const s = sphereFromBounds({ min: [-1, -1, -1], max: [1, 1, 1] });
    expect(s.center).toEqual([0, 0, 0]);
    expect(s.radius).toBeCloseTo(Math.sqrt(3));
  });
  it("unions bounds", () => {
    expect(
      unionBounds([
        { min: [0, 0, 0], max: [1, 1, 1] },
        { min: [-1, 0.5, 0], max: [0, 2, 0.5] },
      ]),
    ).toEqual({ min: [-1, 0, 0], max: [1, 2, 1] });
  });
  it("points explode vectors away from the group center", () => {
    expect(explodeVector([0, 0, 0], [1, -2, 0.5])).toEqual([1, -2, 0.5]);
  });
});

describe("primitives", () => {
  it("builds a closed box with 12 triangles", () => {
    const g = box(1, 2, 3);
    expect(g.indices.length / 3).toBe(12);
    expect(Math.max(...g.positions)).toBe(1.5);
  });
  it("builds a sphere with unit normals", () => {
    const g = sphere(2, 8, 6);
    for (let i = 0; i < g.normals.length; i += 3) {
      expect(Math.hypot(g.normals[i]!, g.normals[i + 1]!, g.normals[i + 2]!)).toBeCloseTo(1);
    }
  });
});
