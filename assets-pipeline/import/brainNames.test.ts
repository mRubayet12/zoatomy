import { describe, expect, it } from "vitest";
import { regionName } from "./brainNames.ts";

describe("regionName", () => {
  it("turns source node names into names and sides without changing the words", () => {
    expect(regionName("Allen_head_of_caudate_L")).toEqual({
      text: "Head of caudate",
      side: "left",
    });
    expect(regionName("Allen_frontal_agranular_insular_cortex_area_Fl_R")).toEqual({
      text: "Frontal agranular insular cortex area Fl",
      side: "right",
    });
    expect(regionName("VH_M_optic_chiasm")).toEqual({ text: "Optic chiasm" });
  });
});
