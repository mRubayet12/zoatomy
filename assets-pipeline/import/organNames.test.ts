import { describe, expect, it } from "vitest";
import { organPartName } from "./organNames.ts";

describe("organPartName", () => {
  it("reads the side and the letter from the node name", () => {
    expect(organPartName("VH_M_renal_papilla_L_a")).toEqual({
      text: "Renal papilla a",
      side: "left",
      lettered: true,
    });
    expect(organPartName("VH_M_kidney_capsule_R")).toEqual({
      text: "Kidney capsule",
      side: "right",
      lettered: false,
    });
  });

  it("keeps a side that is part of the name, and inherits one when the node has none", () => {
    expect(organPartName("VH_M_left_kidney")).toEqual({
      text: "Left kidney",
      side: "left",
      lettered: false,
    });
    expect(organPartName("VH_M_renal_pyramid_c", { inheritedSide: "right" })).toEqual({
      text: "Renal pyramid c",
      side: "right",
      lettered: true,
    });
    expect(organPartName("VH_M_urinary_bladder")).toEqual({
      text: "Urinary bladder",
      lettered: false,
    });
  });

  it("applies overrides but still reads the side", () => {
    expect(
      organPartName("VH_M_kidney_calyx_L", { overrides: { VH_M_kidney_calyx_L: "Renal calyces" } }),
    ).toEqual({ text: "Renal calyces", side: "left", lettered: false });
    expect(
      organPartName("VH_M_renal_pyramid_R", {
        overrides: { VH_M_renal_pyramid: "Renal pyramids" },
      }),
    ).toEqual({ text: "Renal pyramids", side: "right", lettered: false });
    // A lettered part doesn't pick up its group's override.
    expect(
      organPartName("VH_M_renal_pyramid_L_b", {
        overrides: { VH_M_renal_pyramid: "Renal pyramids" },
      }).text,
    ).toBe("Renal pyramid b");
  });
});
