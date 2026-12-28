import { describe, expect, it } from "vitest";
import { displayScale } from "./screenSize";

describe("displayScale", () => {
  const base = { radius: 0.004, pxPerMeterAt1m: 1000, minPx: 8 };
  it("is 1 when the structure is already big enough on screen", () => {
    // 8 mm across at 0.5 m: 16 px.
    expect(displayScale({ ...base, distance: 0.5 })).toBe(1);
  });
  it("grows so the structure stays minPx across when zoomed out", () => {
    // 8 mm across at 2 m: 4 px, so twice as large.
    expect(displayScale({ ...base, distance: 2 })).toBeCloseTo(2);
  });
  it("is capped", () => {
    expect(displayScale({ ...base, distance: 100 })).toBe(4);
    expect(displayScale({ ...base, distance: 100, max: 3 })).toBe(3);
  });
});
