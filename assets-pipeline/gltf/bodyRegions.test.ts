import { describe, expect, it } from "vitest";
import { brimPlane, followBones, mainRegion, sided, trunkRegion } from "./bodyRegions.ts";

const T = { thorax: "thorax", abdomen: "abdomen", pelvis: "pelvis" };

describe("body regions (owner review 8, ADR 0040)", () => {
  it("gives paired regions the point's side", () => {
    expect(sided("hand", true, 0.3)).toBe("hand.l");
    expect(sided("hand", true, -0.3)).toBe("hand.r");
    expect(sided("head", false, -0.3)).toBe("head");
  });

  it("splits the trunk at the diaphragm and the pelvic brim", () => {
    // The liver lies under the diaphragm although its nearest bones are ribs.
    expect(trunkRegion("thorax", T, "above-point", false)).toBe("abdomen");
    expect(trunkRegion("thorax", T, "below-point", false)).toBe("thorax");
    expect(trunkRegion("abdomen", T, null, true)).toBe("pelvis");
    expect(trunkRegion("pelvis", T, null, false)).toBe("pelvis");
    // Limbs are not trunk regions.
    expect(trunkRegion("thigh.l", T, "above-point", true)).toBe("thigh.l");
  });

  it("puts points under the line from the promontory to the symphysis below the brim", () => {
    const d = brimPlane([0, 1.0, -0.05], [0, 0.85, 0.06]);
    expect(d([0, 1.1, 0])).toBeGreaterThan(0);
    expect(d([0, 0.88, -0.02])).toBeLessThan(0);
  });

  it("takes the region most points fall in, with its share", () => {
    const r = mainRegion(
      new Map([
        ["thigh.l", 70],
        ["leg.l", 30],
      ]),
    );
    expect(r).toEqual({ region: "thigh.l", share: 0.7 });
  });

  it("follows the bones a joint part touches, most-touched first", () => {
    const touches = new Map([
      ["hs.bone.vertebra-l4", 40],
      ["hs.bone.vertebra-l5", 38],
      ["hs.bone.hip.l", 1],
    ]);
    expect(followBones(touches, 100)).toEqual(["hs.bone.vertebra-l4", "hs.bone.vertebra-l5"]);
    expect(followBones(touches, 100, 1)).toEqual(["hs.bone.vertebra-l4"]);
  });
});
