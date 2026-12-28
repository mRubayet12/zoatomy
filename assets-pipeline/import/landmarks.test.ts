import { describe, expect, it } from "vitest";
import { pelvicBrimPlane } from "./landmarks.ts";

describe("pelvicBrimPlane", () => {
  it("passes through the promontory and the pubic top, normal up", () => {
    // Sacrum: a few points; the front-most near the top at z = 0. Pubis: top at y = 0.85, z = 0.05.
    const sacrum = [0, 0.95, -0.01, 0.005, 0.94, 0, 0, 0.9, -0.03, 0.05, 0.95, 0.02];
    const hips = [0.01, 0.85, 0.05, 0.01, 0.8, 0.05, 0.1, 0.99, 0.0];
    const p = pelvicBrimPlane(sacrum, hips);
    expect(p.promontory).toEqual([0.005, 0.94, 0]);
    expect(p.pubicTop).toEqual([0.01, 0.85, 0.05]);
    expect(p.normal[1]).toBeGreaterThan(0);
    const side = (q: number[]) =>
      (q[1]! - p.point[1]) * p.normal[1] + (q[2]! - p.point[2]) * p.normal[2];
    expect(side([0, 0.85, 0.05])).toBeCloseTo(0);
    expect(side([0, 1.0, 0.0])).toBeGreaterThan(0); // false pelvis
    expect(side([0, 0.85, -0.02])).toBeLessThan(0); // true pelvis
  });
});
