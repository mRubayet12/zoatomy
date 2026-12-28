import { describe, expect, it } from "vitest";
import { pairPartner } from "./pairPartner";

describe("pairPartner (owner review 13)", () => {
  const kidneys = [
    { id: "k.l", laterality: "left", name: "Left kidney" },
    { id: "k.r", laterality: "right", name: "Right kidney" },
  ];
  it("finds the other side by name when the data has no pairedWith", () => {
    expect(pairPartner(kidneys[0]!, kidneys)).toBe("k.r");
    expect(pairPartner(kidneys[1]!, kidneys)).toBe("k.l");
  });
  it("uses pairedWith when given", () => {
    const f = [
      { id: "f.l", laterality: "left", name: "Femur (left)", pairedWith: "f.r" },
      { id: "f.r", laterality: "right", name: "Femur (right)", pairedWith: "f.l" },
    ];
    expect(pairPartner(f[0]!, f)).toBe("f.r");
  });
  it("needs a parent with just the two sides (not the brain, which has the optic chiasm too)", () => {
    const brain = [
      { id: "h.l", laterality: "left", name: "Left cerebral hemisphere" },
      { id: "h.r", laterality: "right", name: "Right cerebral hemisphere" },
      { id: "oc", name: "Optic chiasm" },
    ];
    expect(pairPartner(brain[0]!, brain)).toBeUndefined();
  });
  it("ignores other child parts and midline structures", () => {
    const parts = [
      { id: "c.l", laterality: "left", name: "Cortex of kidney (left)" },
      { id: "p", laterality: "right", name: "Renal pelvis (right)" },
      { id: "m", laterality: "midline", name: "Bladder" },
    ];
    expect(pairPartner(parts[0]!, parts)).toBeUndefined();
    expect(pairPartner(parts[2]!, parts)).toBeUndefined();
  });
});
