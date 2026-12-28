import { describe, expect, it } from "vitest";
import { prefersLiteAssets } from "./assetVariant";

describe("prefersLiteAssets", () => {
  it("serves lite chunks to phones and touch tablets", () => {
    expect(
      prefersLiteAssets({ qualityOverride: null, layout: "phone", coarsePointer: false }),
    ).toBe(true);
    expect(
      prefersLiteAssets({ qualityOverride: null, layout: "tablet", coarsePointer: true }),
    ).toBe(true);
  });
  it("serves full chunks to desktops, including narrow desktop windows", () => {
    expect(
      prefersLiteAssets({ qualityOverride: null, layout: "desktop", coarsePointer: false }),
    ).toBe(false);
    expect(
      prefersLiteAssets({ qualityOverride: null, layout: "tablet", coarsePointer: false }),
    ).toBe(false);
  });
  it("follows the user's quality choice first", () => {
    expect(
      prefersLiteAssets({ qualityOverride: "low", layout: "desktop", coarsePointer: false }),
    ).toBe(true);
    expect(
      prefersLiteAssets({ qualityOverride: "high", layout: "phone", coarsePointer: true }),
    ).toBe(false);
    expect(
      prefersLiteAssets({ qualityOverride: "standard", layout: "phone", coarsePointer: true }),
    ).toBe(false);
  });
});
