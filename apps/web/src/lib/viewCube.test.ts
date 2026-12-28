import { describe, expect, it } from "vitest";
import { axisOf, cubeMatrix3d, faceFacing, quatToMatrix } from "./viewCube";

describe("view cube math", () => {
  it("is the identity for an unrotated camera (looking down -Z)", () => {
    expect(cubeMatrix3d([0, 0, 0, 1])).toBe("matrix3d(1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1)");
  });
  it("turns the cube the opposite way when the camera orbits", () => {
    // Camera rotated +90° about world Y: it now looks down -X, so world +Z appears on screen left.
    const s = Math.SQRT1_2;
    const r = quatToMatrix([0, s, 0, s]);
    expect(r[0]![2]).toBeCloseTo(1);
    const m = cubeMatrix3d([0, s, 0, s])
      .match(/-?[\d.]+/g)!
      .map(Number)
      .slice(1);
    // Column for world Z (third column) maps to screen -X.
    expect(m[8]).toBeCloseTo(-1);
  });
  it("finds axis-aligned view directions", () => {
    expect(axisOf([0, 0, 1])).toBe("+z");
    expect(axisOf([0, -2, 0])).toBe("-y");
    expect(axisOf([1, 1, 0])).toBeUndefined();
  });
});

describe("face facing (owner review 10)", () => {
  it("is 1 for the face toward the camera and 0 edge-on", () => {
    const id = [0, 0, 0, 1] as const;
    expect(faceFacing(id, "+z")).toBeCloseTo(1);
    expect(faceFacing(id, "-z")).toBeCloseTo(-1);
    expect(faceFacing(id, "+x")).toBeCloseTo(0);
    // Camera turned 90° about Y (looking from +X): the +x face faces it.
    const s = Math.SQRT1_2;
    expect(faceFacing([0, s, 0, s], "+x")).toBeCloseTo(1);
  });
});
