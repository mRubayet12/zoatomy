import { describe, expect, it } from "vitest";
import { PlaneRegion } from "./contours";

/** Segments (u1, v1, u2, v2) of a closed polygon. */
const loop = (pts: [number, number][]) =>
  pts.flatMap((p, i) => [...p, ...pts[(i + 1) % pts.length]!]);

describe("PlaneRegion (owner review 8: outlines only where their fill is on top)", () => {
  it("tells points inside a filled outline from points outside", () => {
    const r = new PlaneRegion(
      Float32Array.from(
        loop([
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 1],
        ]),
      ),
    );
    expect(r.contains(0.5, 0.5)).toBe(true);
    expect(r.contains(1.5, 0.5)).toBe(false);
    expect(r.contains(0.5, -0.1)).toBe(false);
  });
  it("uses parity, as the stencil fill does: a hole inside is not filled", () => {
    const outer = loop([
      [0, 0],
      [4, 0],
      [4, 4],
      [0, 4],
    ]);
    const hole = loop([
      [1, 1],
      [3, 1],
      [3, 3],
      [1, 3],
    ]);
    const r = new PlaneRegion(Float32Array.from([...outer, ...hole]));
    expect(r.contains(0.5, 2)).toBe(true);
    expect(r.contains(2, 2)).toBe(false);
  });
});

describe("PlaneRegion.near", () => {
  it("finds points within a tolerance of the outline, inside or outside", () => {
    // A 1 × 1 square.
    const sq = new Float32Array([0, 0, 1, 0, 1, 0, 1, 1, 1, 1, 0, 1, 0, 1, 0, 0]);
    const r = new PlaneRegion(sq);
    expect(r.near(0.5, 0.001, 0.002)).toBe(true);
    expect(r.near(0.5, -0.001, 0.002)).toBe(true);
    expect(r.near(0.5, 0.5, 0.002)).toBe(false);
    expect(r.near(1.5, 0.5, 0.002)).toBe(false);
  });
});
