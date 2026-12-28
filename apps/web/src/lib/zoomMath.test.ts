import { describe, expect, it } from "vitest";
import {
  clampScale,
  dist,
  pointAtDepth,
  pullTowardCenter,
  scaleAbout,
  wheelScale,
  type V3,
} from "./zoomMath";

/** Screen position of `x` for a camera at `cam` looking along -Z (x/z, y/z). */
const screen = (x: V3, cam: V3): [number, number] => {
  const d = cam[2] - x[2];
  return [(x[0] - cam[0]) / d, (x[1] - cam[1]) / d];
};

describe("zoom toward a point", () => {
  it("keeps the point where it is on screen and keeps other points' relative layout", () => {
    const cam: V3 = [0, 1, 4];
    const p: V3 = [0.3, 1.2, 0];
    const q: V3 = [-0.2, 0.9, 0.1];
    const cam2 = scaleAbout(cam, p, 0.5);
    expect(screen(p, cam2)[0]).toBeCloseTo(screen(p, cam)[0], 10);
    expect(screen(p, cam2)[1]).toBeCloseTo(screen(p, cam)[1], 10);
    // Others move away from it on screen (zooming in).
    const before = Math.hypot(...screen(q, cam).map((v, i) => v - screen(p, cam)[i]!));
    const after = Math.hypot(...screen(q, cam2).map((v, i) => v - screen(p, cam2)[i]!));
    expect(after).toBeGreaterThan(before);
  });

  it("stops at the nearest and farthest limits", () => {
    const cam: V3 = [0, 0, 1];
    const p: V3 = [0, 0, 0];
    expect(clampScale(0.01, cam, p, p, 0.03, 10)).toBeCloseTo(0.03);
    expect(clampScale(0.5, cam, p, p, 0.03, 10)).toBe(0.5);
    expect(clampScale(100, cam, p, p, 0.03, 10)).toBeCloseTo(10);
    // Already at a limit: no further step that way.
    expect(clampScale(0.5, [0, 0, 0.03], p, p, 0.03, 10)).toBe(1);
  });

  it("finds the point on a ray at a reference depth", () => {
    const pt = pointAtDepth([0, 0, 4], [0.6, 0, -0.8], [0, 0, -1], [0, 0, 0]);
    expect(pt[2]).toBeCloseTo(0);
    expect(pt[0]).toBeCloseTo(3);
  });

  it("zooming out past the framing distance slides the view back to the body's centre", () => {
    const center: V3 = [0, 1, 0];
    const viewDir: V3 = [0, 0, -1];
    const camera: V3 = [0.8, 1.5, 6]; // off to the side and up
    const orbit: V3 = [0.8, 1.5, 0];
    const none = pullTowardCenter({
      camera,
      viewDir,
      orbit,
      center,
      distBefore: 3,
      distAfter: 3.5,
      homeDist: 4,
      maxDist: 12,
    });
    expect(none.shift).toEqual([0, 0, 0]);
    const all = pullTowardCenter({
      camera,
      viewDir,
      orbit,
      center,
      distBefore: 6,
      distAfter: 12,
      homeDist: 4,
      maxDist: 12,
    });
    expect(all.shift[0]).toBeCloseTo(-0.8);
    expect(all.shift[1]).toBeCloseTo(-0.5);
    expect(all.shift[2]).toBeCloseTo(0);
    expect(dist(all.orbit, center)).toBeCloseTo(0);
    const half = pullTowardCenter({
      camera,
      viewDir,
      orbit,
      center,
      distBefore: 4,
      distAfter: 8,
      homeDist: 4,
      maxDist: 12,
    });
    expect(half.shift[0]).toBeCloseTo(-0.4);
  });

  it("turns wheel and pinch deltas into a bounded factor", () => {
    expect(wheelScale(100, 0, false)).toBeGreaterThan(1);
    expect(wheelScale(-100, 0, false)).toBeLessThan(1);
    expect(wheelScale(-3, 1, false)).toBeCloseTo(wheelScale(-48, 0, false));
    expect(wheelScale(-1e6, 0, false)).toBeCloseTo(Math.exp(-1));
    expect(wheelScale(-5, 0, true)).toBeLessThan(wheelScale(-5, 0, false));
  });
});
