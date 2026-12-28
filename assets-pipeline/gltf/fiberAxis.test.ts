import { describe, expect, it } from "vitest";
import { principalAxis } from "./fiberAxis.ts";

/** Points of an elongated box along `dir` (length 10) with small cross-section. */
function spindle(dir: [number, number, number], other: [number, number, number]) {
  const out: number[] = [];
  for (let t = -5; t <= 5; t += 0.5)
    for (const s of [-0.3, 0.3])
      out.push(dir[0] * t + other[0] * s, dir[1] * t + other[1] * s, dir[2] * t + other[2] * s);
  return out;
}

describe("principalAxis (fiber direction)", () => {
  it("finds the long axis of a spindle", () => {
    expect(principalAxis(spindle([0, 1, 0], [1, 0, 0]))).toEqual([0, 1, 0]);
  });
  it("handles oblique axes with a deterministic sign", () => {
    const d = Math.SQRT1_2;
    const a = principalAxis(spindle([d, -d, 0], [0, 0, 1]))!;
    // Tie in magnitude: the first component is made positive.
    expect(a[0]).toBeCloseTo(d, 2);
    expect(a[1]).toBeCloseTo(-d, 2);
    expect(principalAxis(spindle([-d, d, 0], [0, 0, 1]))).toEqual(a);
  });
  it("returns null for too few points", () => {
    expect(principalAxis([0, 0, 0, 1, 1, 1])).toBeNull();
  });
});
