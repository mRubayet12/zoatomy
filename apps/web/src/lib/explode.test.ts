import { describe, expect, it } from "vitest";
import {
  addOverrides,
  clampToLimb,
  explodeOffsets,
  followOffsets,
  levelWeight,
  planExplode,
  planRegions,
  type ExplodeTree,
  type V3,
} from "./explode";

/** A body: a spine of two vertebrae and a pair of femurs, slightly asymmetric. */
const boxes: Record<string, { min: V3; max: V3 }> = {
  c3: { min: [-0.02, 1.4, -0.02], max: [0.02, 1.42, 0.02] },
  c4: { min: [-0.02, 1.38, -0.02], max: [0.02, 1.4, 0.02] },
  "femur.l": { min: [0.08, 0.5, -0.03], max: [0.13, 0.9, 0.03] },
  "femur.r": { min: [-0.14, 0.5, -0.03], max: [-0.09, 0.9, 0.03] },
};
const kids: Record<string, string[]> = {
  root: ["spine", "femur"],
  spine: ["c3", "c4"],
  femur: ["femur.l", "femur.r"],
};
const tree: ExplodeTree = {
  children: (id) => kids[id] ?? [],
  box: (id) => boxes[id],
  laterality: (id) => (id.endsWith(".l") ? "left" : id.endsWith(".r") ? "right" : "midline"),
  pairedWith: (id) => (id === "femur.r" ? "femur.l" : id === "femur.l" ? "femur.r" : undefined),
};

describe("exploded view offsets (ADR 0038)", () => {
  const plan = planExplode(["root"], tree);
  it("is zero at 0 % and reversible", () => {
    for (const o of explodeOffsets(plan, 0, tree, [1, 0, 0]).values()) expect(o).toEqual([0, 0, 0]);
  });
  it("spreads vertebrae along the spine", () => {
    const o = explodeOffsets(plan, 1, tree, [1, 0, 0]);
    const c3 = o.get("c3")!,
      c4 = o.get("c4")!;
    // Apart from the shared group move, C3 goes up and C4 down relative to each other.
    expect(c3[1] - c4[1]).toBeGreaterThan(0);
    expect(Math.abs(c3[0] - c4[0])).toBeLessThan(1e-9);
  });
  it("moves left and right exactly as mirror images", () => {
    const o = explodeOffsets(plan, 0.7, tree, [1, 0, 0]);
    const l = o.get("femur.l")!,
      r = o.get("femur.r")!;
    expect(r[0]).toBeCloseTo(-l[0], 9);
    expect(r[1]).toBeCloseTo(l[1], 9);
    expect(r[2]).toBeCloseTo(l[2], 9);
  });
  it("parts groups before their parts", () => {
    expect(levelWeight(0, 0.2)).toBeGreaterThan(levelWeight(1, 0.2));
    expect(levelWeight(1, 0.2)).toBe(0);
    expect(levelWeight(3, 1)).toBe(1);
  });
});

describe("exploded view by body region (owner review 8, ADR 0040)", () => {
  const b: Record<string, { min: V3; max: V3 }> = {
    humerus: { min: [0.18, 1.1, -0.02], max: [0.22, 1.4, 0.02] },
    biceps: { min: [0.19, 1.15, 0.02], max: [0.23, 1.35, 0.06] },
    radius: { min: [0.2, 0.85, -0.02], max: [0.23, 1.1, 0.02] },
    skin: { min: [-0.3, 0, -0.15], max: [0.3, 1.8, 0.15] },
    sternum: { min: [-0.02, 1.2, 0.08], max: [0.02, 1.4, 0.1] },
  };
  const region: Record<string, string> = {
    humerus: "arm.l",
    biceps: "arm.l",
    radius: "forearm.l",
    skin: "pelvis",
    sternum: "thorax",
  };
  const plan = planRegions({
    ids: Object.keys(b),
    box: (id) => b[id],
    region: (id) => region[id],
    whole: (id) => id === "skin",
    layerRank: (id) => (id === "biceps" ? 1 : 4),
  });
  const offsets = explodeOffsets(plan, 1, {}, [1, 0, 0]);
  it("moves a region as one unit first: bone and muscle of the arm move together at the start", () => {
    const early = explodeOffsets(plan, 0.3, {}, [1, 0, 0]);
    expect(early.get("humerus")).toEqual(early.get("biceps"));
  });
  it("then separates its layers: the muscle moves further out than the bone", () => {
    const h = offsets.get("humerus")!;
    const m = offsets.get("biceps")!;
    expect(m[2] - h[2]).toBeGreaterThan(0);
  });
  it("keeps whole-moving structures (skin) in one piece with their region", () => {
    expect(plan.get("skin")!.length).toBe(1);
  });
  it("never moves limb parts back toward the limb's root", () => {
    const p = new Map([["carpal", [{ dir: [0, 0.03, 0.01] as V3, level: 0 }]]]);
    clampToLimb(p, () => [0, -1, 0], 0);
    expect(p.get("carpal")![0]!.dir[1]).toBeCloseTo(0, 9);
    expect(p.get("carpal")![0]!.dir[2]).toBeCloseTo(0.01, 9);
  });
  it("adds content overrides as an extra leg", () => {
    const p = new Map([["mandible", [{ dir: [0, 0, 0] as V3, level: 0 }]]]);
    addOverrides(p, (id) => (id === "mandible" ? [0, -0.03, 0] : undefined), 1);
    expect(explodeOffsets(p, 1, {}, [1, 0, 0]).get("mandible")![1]).toBeCloseTo(-0.03, 9);
  });
  it("moves a disc with the mean of its two vertebrae", () => {
    const o = new Map<string, V3>([
      ["l4", [0, 0.02, 0]],
      ["l5", [0, -0.02, 0.01]],
    ]);
    followOffsets(o, [["disc", ["l4", "l5"]]]);
    expect(o.get("disc")).toEqual([0, 0, 0.005]);
  });
});
