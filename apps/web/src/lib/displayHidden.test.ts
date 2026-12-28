import { describe, expect, it } from "vitest";
import { displayHiddenSet, type DisplayHiddenInput } from "./displayHidden";

const structures = [
  { id: "skin", systems: ["integ"] },
  { id: "hair", systems: ["integ"] },
  { id: "eye", systems: ["nerv"] },
  { id: "corner", systems: ["musc"] },
  { id: "fibres", systems: ["nerv"] },
  { id: "iris", systems: ["nerv"] },
  { id: "knee", systems: ["skel"] },
];
const region: Record<string, string> = {
  eye: "head",
  corner: "head",
  fibres: "head",
  iris: "head",
  hair: "head",
  knee: "leg.l",
};
const base = (opaque: Set<string>, toolActive = false): DisplayHiddenInput => ({
  skinCover: { cover: ["skin"], regions: ["head"], keep: ["eye", "fibres", "iris"] },
  displayHidden: [{ id: "fibres", shownWhen: ["iris"] }],
  regionOf: (id) => region[id],
  leaves: (id) => [id],
  structures,
  drawnOpaque: (id) => opaque.has(id),
  toolActive,
});

describe("displayHiddenSet", () => {
  it("hides what lies behind opaque skin in the cover regions, keeping kept parts and hair", () => {
    const set = displayHiddenSet(base(new Set(["skin", "iris"])));
    expect([...set].sort()).toEqual(["corner", "fibres"]);
  });
  it("hides nothing behind see-through or hidden skin", () => {
    expect([...displayHiddenSet(base(new Set(["iris"])))]).toEqual(["fibres"]);
  });
  it("shows the fibres when the iris is not drawn opaque", () => {
    expect(displayHiddenSet(base(new Set(["skin"]))).has("fibres")).toBe(false);
  });
  it("hides nothing while a cut, the exploded view or X-ray is on", () => {
    expect(displayHiddenSet(base(new Set(["skin", "iris"]), true)).size).toBe(0);
  });
  it("leaves other regions alone", () => {
    expect(displayHiddenSet(base(new Set(["skin", "iris"]))).has("knee")).toBe(false);
  });
});

describe("displayHiddenSet, spanning structures", () => {
  it("also hides structures reaching into the bounds of the regions' own structures", () => {
    const boxes: Record<string, number[]> = {
      corner: [0, 1.5, 0, 0.1, 1.7, 0.1],
      vagus: [0, 1.0, 0, 0.02, 1.6, 0.02],
      sciatic: [0, 0.3, 0, 0.02, 0.9, 0.02],
      // In the head region but spanning down the body: hidden, without widening the bounds.
      gullet: [0, 0.2, 0, 0.02, 1.6, 0.02],
    };
    const input = base(new Set(["skin", "iris"]));
    const set = displayHiddenSet({
      ...input,
      structures: [
        ...structures,
        { id: "vagus", systems: ["nerv"] },
        { id: "sciatic", systems: ["nerv"] },
        { id: "gullet", systems: ["dig"] },
      ],
      regionOf: (id) => ({ ...region, vagus: "thorax", sciatic: "pelvis", gullet: "head" })[id],
      spans: (id) => id === "gullet",
      box: (id) => boxes[id],
    });
    expect(set.has("vagus")).toBe(true);
    expect(set.has("gullet")).toBe(true);
    expect(set.has("sciatic")).toBe(false);
  });
});
