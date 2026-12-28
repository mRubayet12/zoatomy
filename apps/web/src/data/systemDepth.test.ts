import { describe, expect, it } from "vitest";
import type { CompiledCatalog } from "@zoatomy/anatomy-schema";
import { getSystemDepth } from "./systemDepth";

const catalog = {
  manifest: {
    depthLayers: ["integument", "superficial-muscle", "deep-muscle", "skeleton"],
    systems: [{ id: "skin" }, { id: "muscular" }, { id: "skeletal" }, { id: "nodata" }],
  },
  structures: [
    { id: "b", systems: ["skeletal"], depthLayer: "skeleton" },
    { id: "m1", systems: ["muscular"], depthLayer: "superficial-muscle" },
    { id: "m2", systems: ["muscular"], depthLayer: "deep-muscle" },
    { id: "m3", systems: ["muscular"] },
    { id: "s", systems: ["skin"], depthLayer: "integument" },
  ],
} as unknown as CompiledCatalog;

describe("system depth (§6.6)", () => {
  const d = getSystemDepth(catalog);
  it("takes each system's innermost layer", () => {
    expect(d.depthOf("skeletal")).toBe(3);
    expect(d.depthOf("muscular")).toBe(2);
    expect(d.depthOf("skin")).toBe(0);
    expect(d.depthOf("nodata")).toBe(-1);
  });
  it("orders translucent layers deepest first", () => {
    expect(["skeletal", "muscular", "skin", "nodata"].map(d.layerOrder)).toEqual([1, 2, 3, 4]);
  });
});
