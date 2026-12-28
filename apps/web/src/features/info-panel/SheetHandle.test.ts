import { describe, expect, it } from "vitest";
import { sheetHeight, snapSheet } from "./SheetHandle";

describe("phone info sheet (§3.2)", () => {
  it("snaps a dragged sheet to the nearest height", () => {
    const h = 800;
    expect(snapSheet(sheetHeight("peek", h) + 20, h)).toBe("peek");
    expect(snapSheet(h * 0.55, h)).toBe("half");
    expect(snapSheet(h - 30, h)).toBe("full");
  });
});
