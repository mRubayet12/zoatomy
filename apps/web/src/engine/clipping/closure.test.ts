import { describe, expect, it } from "vitest";
import type { BufferAttribute } from "three";
import { BoxGeometry, BufferGeometry, Mesh } from "three";
import { closeForCap } from "./closure";

/** A 2 cm box (BoxGeometry: 24 vertices, faces share no vertices) minus some of its faces. */
function box(dropFaces: number[] = [], nudge = 0): Mesh {
  const g = new BoxGeometry(0.02, 0.02, 0.02);
  const index = g.getIndex()!;
  const keep: number[] = [];
  for (let f = 0; f < 6; f++) {
    if (dropFaces.includes(f)) continue;
    for (let i = f * 6; i < f * 6 + 6; i++) keep.push(index.getX(i));
  }
  g.setIndex(keep);
  if (nudge) {
    // Move the +X face's vertices outward a little: a crack along its edges.
    const p = g.getAttribute("position") as BufferAttribute;
    for (let v = 0; v < 4; v++) p.setX(v, p.getX(v) + nudge);
  }
  return new Mesh(g);
}

describe("closing a structure for its cut fill (owner review 7)", () => {
  it("leaves a closed mesh alone", () => {
    const c = closeForCap([box()]);
    expect(c.openBefore).toBe(0);
    expect(c.geometry).toBeNull();
  });
  it("fans a small hole", () => {
    const c = closeForCap([box([2])], { weld: 0.0005, maxHole: 0.03 });
    expect(c.openBefore).toBe(4);
    expect(c.filled).toBe(1);
    expect(c.openAfter).toBe(0);
    expect(c.geometry).not.toBeNull();
    expect(c.largestFilled).toBeCloseTo(Math.hypot(0.02, 0.02), 4);
  });
  it("welds a hairline crack instead of filling it", () => {
    const c = closeForCap([box([], 0.0002)]);
    expect(c.openBefore).toBeGreaterThan(0);
    expect(c.welded).toBeGreaterThan(0);
    expect(c.filled).toBe(0);
    expect(c.openAfter).toBe(0);
  });
  it("keeps the fallback for a hole larger than the limit", () => {
    const c = closeForCap([box([2])], { weld: 0.0005, maxHole: 0.01 });
    expect(c.geometry).toBeNull();
    expect(c.openAfter).toBeGreaterThan(0);
  });
  it("treats a structure's meshes as one surface (a seam between parts is not a hole)", () => {
    const a = box([2]);
    // The missing face, as a separate mesh (e.g. a tendon part).
    const full = new BoxGeometry(0.02, 0.02, 0.02);
    const idx = full.getIndex()!;
    const g = new BufferGeometry();
    g.setAttribute("position", full.getAttribute("position"));
    g.setIndex([...Array(6).keys()].map((i) => idx.getX(12 + i)));
    const c = closeForCap([a, new Mesh(g)]);
    expect(c.openBefore).toBe(0);
  });
});

describe("larger holes", () => {
  it("fans a hole made of two missing faces (one 6-edge loop)", () => {
    const c = closeForCap([box([0, 2])], { weld: 0.0005, maxHole: 0.05 });
    expect(c.openAfter).toBe(0);
    expect(c.filled).toBeGreaterThanOrEqual(1);
  });
});
