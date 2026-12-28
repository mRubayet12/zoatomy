import { describe, expect, it } from "vitest";
import {
  applyTranslationScale,
  areaCentroid,
  fieldVolume,
  fitTranslationScale,
  penetration,
  refineShift,
  sampleField,
  smoothstep,
  solidField,
  type Vec3,
} from "./organFit.ts";

/** Axis-aligned box as a triangle soup; `skip` leaves out one face (a hole). */
function box(min: Vec3, max: Vec3, skip?: number): number[] {
  const c = (i: number): Vec3 => [
    i & 1 ? max[0] : min[0],
    i & 2 ? max[1] : min[1],
    i & 4 ? max[2] : min[2],
  ];
  const quads = [
    [0, 2, 3, 1],
    [4, 5, 7, 6],
    [0, 1, 5, 4],
    [2, 6, 7, 3],
    [0, 4, 6, 2],
    [1, 3, 7, 5],
  ];
  const out: number[] = [];
  quads.forEach((q, f) => {
    if (f === skip) return;
    out.push(...c(q[0]!), ...c(q[1]!), ...c(q[2]!), ...c(q[0]!), ...c(q[2]!), ...c(q[3]!));
  });
  return out;
}

describe("organFit", () => {
  it("finds the area centroid regardless of tessellation", () => {
    const c = areaCentroid(box([0, 0, 0], [2, 4, 6]));
    expect(c[0]).toBeCloseTo(1);
    expect(c[1]).toBeCloseTo(2);
    expect(c[2]).toBeCloseTo(3);
  });

  it("recovers a translation and a uniform scale", () => {
    const src: Vec3[] = [
      [0, 0, 0],
      [0, 1, 0],
      [0, 2, 0.1],
      [0.1, 3, 0],
    ];
    const dst = src.map((p) => [0.5 + 0.9 * p[0], 0.8 + 0.9 * p[1], -0.1 + 0.9 * p[2]] as Vec3);
    const f = fitTranslationScale(src, dst);
    expect(f.scale).toBeCloseTo(0.9, 6);
    expect(f.rms).toBeLessThan(1e-9);
    const q = applyTranslationScale(f, [0, 10, 0]);
    expect(q[1]).toBeCloseTo(9.8, 6);
  });

  it("builds a solid from a closed box, with signed distances", () => {
    const f = solidField(box([0, 0, 0], [0.04, 0.04, 0.04]), { voxel: 0.001 });
    expect(sampleField(f, [0.02, 0.02, 0.02])).toBeLessThan(-0.015);
    expect(sampleField(f, [0.06, 0.02, 0.02])).toBeGreaterThan(0.015);
    expect(fieldVolume(f) * 1e6).toBeCloseTo(64, -1); // 64 cm³, within voxel error
  });

  it("closes a hole when asked, and leaks without closing", () => {
    // A box open on one side: without closing, the inside is reached from outside (only the
    // shell voxels themselves, about 10 cm³, count as solid).
    const tris = box([0, 0, 0], [0.04, 0.04, 0.04], 0);
    expect(fieldVolume(solidField(tris, { voxel: 0.001 }))).toBeLessThan(1.5e-5);
    // Slot: two half-faces with a 3 mm gap between them.
    const slot = [
      ...box([0, 0, 0], [0.04, 0.04, 0.04], 0),
      ...[
        [0, 0, 0, 0, 0.0185, 0, 0.04, 0.0185, 0],
        [0, 0, 0, 0.04, 0.0185, 0, 0.04, 0, 0],
        [0, 0.0215, 0, 0, 0.04, 0, 0.04, 0.04, 0],
        [0, 0.0215, 0, 0.04, 0.04, 0, 0.04, 0.0215, 0],
      ].flat(),
    ];
    expect(fieldVolume(solidField(slot, { voxel: 0.001 }))).toBeLessThan(1.5e-5);
    expect(fieldVolume(solidField(slot, { voxel: 0.001, close: 3 })) * 1e6).toBeGreaterThan(50);
  });

  it("shifts a solid so target points end up inside", () => {
    const f = solidField(box([0, 0, 0], [0.04, 0.04, 0.04]), { voxel: 0.001 });
    // Points reaching 8 mm past the +x face: the box has to move +x.
    const pts: Vec3[] = [];
    for (let i = 0; i < 5; i++)
      for (let j = 0; j < 5; j++) pts.push([0.026 + 0.005 * i, 0.01 + 0.005 * j, 0.02]);
    const r = refineShift(f, pts, { penalty: 0 });
    expect(r.inside).toBe(1);
    expect(r.shift[0]).toBeGreaterThan(0.002);
  });

  it("measures penetration and blends smoothly", () => {
    const f = solidField(box([0, 0, 0], [0.04, 0.04, 0.04]), { voxel: 0.001 });
    const p = penetration(f, [0.02, 0.02, 0.02, 0.1, 0.1, 0.1]);
    expect(p.share).toBe(0.5);
    expect(p.deepest).toBeGreaterThan(0.015);
    expect(p.nearest).toBeCloseTo(-p.deepest);
    expect(smoothstep(0.3, 0.3, 0.05)).toBe(0);
    expect(smoothstep(0.05, 0.3, 0.05)).toBe(1);
    expect(smoothstep(0.175, 0.3, 0.05)).toBeCloseTo(0.5);
  });
});
