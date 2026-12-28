import { describe, expect, it } from "vitest";
import { containment } from "./containment";
import { solidField } from "./organFit";

/** Triangle soup of an axis-aligned box. */
function box(lo: number[], hi: number[]) {
  const c = (x: number, y: number, z: number) => [
    x ? hi[0]! : lo[0]!,
    y ? hi[1]! : lo[1]!,
    z ? hi[2]! : lo[2]!,
  ];
  const quads = [
    [c(0, 0, 0), c(0, 1, 0), c(1, 1, 0), c(1, 0, 0)],
    [c(0, 0, 1), c(1, 0, 1), c(1, 1, 1), c(0, 1, 1)],
    [c(0, 0, 0), c(1, 0, 0), c(1, 0, 1), c(0, 0, 1)],
    [c(0, 1, 0), c(0, 1, 1), c(1, 1, 1), c(1, 1, 0)],
    [c(0, 0, 0), c(0, 0, 1), c(0, 1, 1), c(0, 1, 0)],
    [c(1, 0, 0), c(1, 1, 0), c(1, 1, 1), c(1, 0, 1)],
  ];
  const out: number[] = [];
  for (const [a, b, d, e] of quads) out.push(...a!, ...b!, ...d!, ...a!, ...d!, ...e!);
  return Float64Array.from(out);
}

describe("containment", () => {
  const opts = { voxel: 0.001 };
  const container = solidField(box([0, 0, 0], [0.04, 0.04, 0.04]), { ...opts, pad: 0.03 });
  it("finds a tube fully inside its container", () => {
    const r = containment(
      solidField(box([0.01, 0.01, 0.005], [0.02, 0.02, 0.035]), opts),
      container,
    );
    expect(r.share).toBe(0);
  });
  it("measures the share and depth of a tube that leaves its container", () => {
    // 0.03 long, the last 0.01 beyond z = 0.04.
    const r = containment(solidField(box([0.01, 0.01, 0.02], [0.02, 0.02, 0.05]), opts), container);
    expect(r.share).toBeGreaterThan(0.25);
    expect(r.share).toBeLessThan(0.4);
    expect(r.depth).toBeGreaterThan(0.008);
    expect(r.depth).toBeLessThan(0.012);
  });
  it("with clear, measures how much runs through an obstacle", () => {
    const tube = solidField(box([0.05, 0.01, 0.01], [0.06, 0.02, 0.02]), opts);
    expect(containment(tube, container, { clear: true }).share).toBe(0);
  });
});
