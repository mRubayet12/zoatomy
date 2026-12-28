import { describe, expect, it } from "vitest";
import { cutPlane, cutViewDirection, decodeCut, DEFAULT_CUT, encodeCut, isCutSystem } from "./cut";

const frame = { up: [0, 1, 0], forward: [0, 0, 1], left: [1, 0, 0] } as const;
const box = { min: [-0.2, 0, -0.1], max: [0.2, 1.8, 0.1] } as const;

describe("cut plane", () => {
  it("places a transverse plane across the body's height and keeps the upper side", () => {
    const p = cutPlane({ axis: "transverse", position: 0.5, flip: false }, frame, box);
    expect(p.normal).toEqual([0, 1, 0]);
    expect(p.point[1]).toBeCloseTo(0.9);
    // A point above is kept (positive distance), below is cut.
    expect(p.normal[1] * 1.2 + p.constant).toBeGreaterThan(0);
    expect(p.normal[1] * 0.5 + p.constant).toBeLessThan(0);
  });
  it("flips the kept side", () => {
    const p = cutPlane({ axis: "sagittal", position: 0.25, flip: true }, frame, box);
    expect(p.normal).toEqual([-1, -0, -0]);
    expect(p.point[0]).toBeCloseTo(-0.1);
  });
  it("keeps the back half on a coronal cut; the position still runs back to front", () => {
    const p = cutPlane({ axis: "coronal", position: 0.25, flip: false }, frame, box);
    expect(p.normal[2]).toBe(-1);
    expect(p.point[2]).toBeCloseTo(-0.05);
    // A point behind the plane is kept.
    expect(p.normal[2] * -0.09 + p.constant).toBeGreaterThan(0);
  });
  it("frames each direction from its default side (owner review 10)", () => {
    // Sagittal: from the subject's right; coronal: from the front; transverse: from below.
    const s = cutViewDirection("sagittal", frame, false);
    const c = cutViewDirection("coronal", frame, false);
    const t = cutViewDirection("transverse", frame, false);
    expect(s[0]).toBeLessThan(-0.9);
    expect(c[2]).toBeGreaterThan(0.9);
    expect(t[1]).toBeLessThan(-0.8);
    expect(t[2]).toBeGreaterThan(0);
    // The camera is always on the cut-away side.
    for (const axis of ["sagittal", "coronal", "transverse"] as const)
      for (const flip of [false, true]) {
        const n = cutPlane({ axis, position: 0.5, flip }, frame, box).normal;
        const d = cutViewDirection(axis, frame, flip);
        expect(n[0] * d[0] + n[1] * d[1] + n[2] * d[2]).toBeLessThan(-0.8);
      }
  });
  it("cuts only the chosen systems", () => {
    const cut = { ...DEFAULT_CUT, active: true, systems: ["muscular"] };
    expect(isCutSystem(cut, ["muscular"])).toBe(true);
    expect(isCutSystem(cut, ["skeletal"])).toBe(false);
    expect(isCutSystem({ ...cut, systems: [] }, ["skeletal"])).toBe(true);
    expect(isCutSystem({ ...cut, active: false }, ["muscular"])).toBe(false);
  });
});

describe("cut in the URL", () => {
  it("round-trips and ignores nonsense", () => {
    const cut = {
      active: true,
      axis: "coronal" as const,
      position: 0.4,
      flip: true,
      systems: ["muscular", "skeletal"],
    };
    expect(decodeCut(encodeCut(cut))).toEqual(cut);
    expect(encodeCut(DEFAULT_CUT)).toBeUndefined();
    expect(decodeCut("diagonal:0.5")).toBeUndefined();
    expect(decodeCut("transverse:x")).toBeUndefined();
    expect(decodeCut("transverse:7")?.position).toBe(1);
  });
});
