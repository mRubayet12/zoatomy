import { describe, expect, it } from "vitest";
import { localPlaneSplit } from "./localSplit";

/** A U-shaped strip along x: out at y = 0, back at y = 1; both legs cross the plane x = 5. */
function uStrip() {
  const pos: number[] = [];
  const idx: number[] = [];
  const quad = (a: number[], b: number[], c: number[], d: number[]) => {
    const i = pos.length / 3;
    pos.push(...a, ...b, ...c, ...d);
    idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  };
  for (let x = 0; x < 10; x++) quad([x, 0, 0], [x + 1, 0, 0], [x + 1, 0.2, 0], [x, 0.2, 0]);
  quad([10, 0, 0], [10.2, 0, 0], [10.2, 1.2, 0], [10, 1.2, 0]);
  for (let x = 0; x < 10; x++) quad([x, 1, 0], [x + 1, 1, 0], [x + 1, 1.2, 0], [x, 1.2, 0]);
  // Join the legs to the bend.
  quad([10, 0, 0], [10, 0.2, 0], [10, 1, 0], [10, 1.2, 0]);
  return { pos, idx };
}

describe("localPlaneSplit", () => {
  it("cuts only near the point, so a second crossing far away stays whole", () => {
    const { pos, idx } = uStrip();
    const { near, far } = localPlaneSplit(pos, idx, [5, 0.1, 0], [1, 0, 0], 0.6);
    const xs = (tri: number[]) => tri.filter((_, i) => i % 3 === 0).map((i) => pos[i * 3 + 1]!);
    // Far side: the lower leg beyond x = 5, the bend and the whole upper leg (which also crosses
    // x = 5, but far from the point).
    expect(far.length / 3).toBe(10 + 2 + 20 + 2);
    expect(near.length / 3).toBe(10);
    expect(xs(near).every((y) => y < 0.5)).toBe(true);
  });

  it("refuses a cut that leaves the mesh in one piece", () => {
    const { pos, idx } = uStrip();
    expect(() => localPlaneSplit(pos, idx, [5, 0.1, 0], [1, 0, 0], 0.05)).toThrow();
  });
});
