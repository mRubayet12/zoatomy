import { describe, expect, it } from "vitest";
import { fitIntoVault, sphereDirections } from "./brainFit.ts";

function sphere(r: number, c: [number, number, number], n = 4000): Float32Array {
  const out = new Float32Array(n * 3);
  sphereDirections(n).forEach((d, i) => {
    out[i * 3] = c[0] + d[0] * r;
    out[i * 3 + 1] = c[1] + d[1] * r;
    out[i * 3 + 2] = c[2] + d[2] * r;
  });
  return out;
}

describe("fitIntoVault (ADR 0021)", () => {
  it("scales and moves a sphere to sit the gap inside a larger sphere", () => {
    const brain = sphere(0.07, [0.1, 0.8, 0]); // somewhere else, smaller
    const vault = sphere(0.08, [0, 1.6, 0]);
    const fit = fitIntoVault({ brain, vault, start: [0, 1.58, 0], gap: 0.003 });
    expect(Math.abs(fit.scale * 0.07 - 0.077)).toBeLessThan(0.001); // point sampling: about 0.5 mm
    expect(Math.abs(fit.translation[1] - 1.6)).toBeLessThan(0.002);
    expect(fit.penetrating).toBe(0);
    expect(fit.rms).toBeLessThan(0.0005);
  });

  it("shrinks until the minimum clearance holds", () => {
    const brain = sphere(0.07, [0, 0, 0]);
    const vault = sphere(0.08, [0, 1.6, 0]);
    const fit = fitIntoVault({ brain, vault, start: [0, 1.6, 0], gap: 0, minClearance: 0.002 });
    expect(fit.minClearance).toBeGreaterThanOrEqual(0.002);
  });
});
