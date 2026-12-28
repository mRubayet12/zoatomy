import { describe, expect, it } from "vitest";
import {
  fitBoxDistance,
  fitDistance,
  fitPoints,
  regionSphere,
  transitionMs,
  viewPose,
} from "./views";

describe("fitDistance", () => {
  it("fits a sphere in a 90° square view", () => {
    expect(fitDistance(1, 90, 1, 1)).toBeCloseTo(1 / Math.sin(Math.PI / 4));
  });
  it("backs off further on narrow (portrait) screens", () => {
    expect(fitDistance(1, 35, 0.5)).toBeGreaterThan(fitDistance(1, 35, 2));
  });
});

describe("viewPose", () => {
  it("places the camera along the view direction", () => {
    const p = viewPose({ direction: [0, 0, 2], up: [0, 1, 0] }, [1, 2, 3], 5);
    expect(p.target).toEqual([1, 2, 3]);
    expect(p.position[0]).toBeCloseTo(1);
    expect(p.position[1]).toBeCloseTo(2);
    expect(p.position[2]).toBeCloseTo(8);
  });

  it("tilts top-down views against the view's up so up reads as screen-up", () => {
    // Dorsal view of the fixture species: look down, cranial (+X) at the top of the screen.
    const p = viewPose({ direction: [0, 1, 0], up: [1, 0, 0] }, [0, 0, 0], 10);
    expect(p.position[1]).toBeGreaterThan(9.9);
    expect(p.position[0]).toBeLessThan(0); // camera slightly caudal, looking cranially
    expect(Math.hypot(...p.position)).toBeCloseTo(10);
  });

  it("works for views defined in any species frame", () => {
    const p = viewPose({ direction: [-1, 0, 0], up: [0, 1, 0] }, [0, 0, 0], 3);
    expect(p.position).toEqual([-3, 0, 0]);
  });
});

describe("transitionMs", () => {
  it("stays in the 600–900 ms range and grows with distance", () => {
    expect(transitionMs(0, 1)).toBe(600);
    expect(transitionMs(100, 1)).toBe(900);
    expect(transitionMs(2, 1)).toBeGreaterThan(600);
  });
});

describe("regionSphere", () => {
  it("frames one region by its own sphere and several by their union", () => {
    expect(regionSphere([])).toBeNull();
    const one = regionSphere([{ center: [0, 1, 0], radius: 0.03 }])!;
    expect(one.center.toArray()).toEqual([0, 1, 0]);
    expect(one.radius).toBeCloseTo(0.03);
    const two = regionSphere([
      { center: [-0.1, 1, 0], radius: 0.02 },
      { center: [0.1, 1, 0], radius: 0.02 },
    ])!;
    expect(two.center.x).toBeCloseTo(0);
    expect(two.radius).toBeCloseTo(0.12);
  });
});

describe("fitBoxDistance", () => {
  // A standing body: 0.6 m wide, 1.8 m tall, 0.3 m deep, seen from the front.
  const body = { min: [-0.3, 0, -0.15] as const, max: [0.3, 1.8, 0.15] as const };
  const front = [0, 0, 1] as const;
  const up = [0, 1, 0] as const;

  it("frames a tall body much closer than its bounding sphere on a portrait screen", () => {
    const aspect = 390 / 844;
    const box = fitBoxDistance(body, front, up, 45, aspect, 1);
    const radius = Math.hypot(0.3, 0.9, 0.15);
    expect(box).toBeLessThan(fitDistance(radius, 45, aspect, 1) * 0.75);
    // The body's height fits the view height at that distance (plus its near half-depth).
    expect(box).toBeCloseTo(0.9 / Math.tan((45 * Math.PI) / 360) + 0.15, 5);
  });

  it("is limited by width when the screen is narrower than the object", () => {
    const wide = { min: [-1, 0, 0] as const, max: [1, 0.2, 0] as const };
    const d = fitBoxDistance(wide, front, up, 45, 0.5, 1);
    expect(d).toBeCloseTo(1 / (Math.tan((45 * Math.PI) / 360) * 0.5), 5);
  });
});

describe("fitPoints", () => {
  it("frames a few points far tighter than their combined box, every point in view", () => {
    const front: [number, number, number] = [0, 0, 1];
    const up: [number, number, number] = [0, 1, 0];
    // Two small clusters on a diagonal: their box is mostly empty.
    const pts = [
      [0, 0, 0],
      [0.1, 0.1, 0],
      [1, 1, 0.5],
      [0.9, 0.9, 0.5],
    ];
    const r = fitPoints(pts, front, up, 45, 1, 1)!;
    const tv = Math.tan((45 * Math.PI) / 360);
    for (const p of pts) {
      const z = r.distance - (p[2]! - r.center[2]);
      expect(Math.abs(p[0]! - r.center[0]) / z).toBeLessThanOrEqual(tv + 1e-9);
      expect(Math.abs(p[1]! - r.center[1]) / z).toBeLessThanOrEqual(tv + 1e-9);
    }
    expect(r.center[0]).toBeCloseTo(0.5);
    expect(fitPoints([], front, up, 45, 1)).toBeNull();
  });
});
