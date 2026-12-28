import { describe, expect, it } from "vitest";
import { loadFixtureCatalog } from "@/test/fixtureCatalog";
import { getCatalogIndex } from "./catalogIndex";

const idx = getCatalogIndex(loadFixtureCatalog());

describe("catalogIndex (fixture species)", () => {
  it("is cached per catalog", () => {
    expect(getCatalogIndex(idx.catalog)).toBe(idx);
  });
  it("uses the species' default grouping and system order", () => {
    expect(idx.defaultGrouping).toBe("by-system");
    expect(idx.roots()).toEqual(["fx.sys.frame", "fx.sys.shell", "fx.sys.signal"]);
  });
  it("lists ancestors nearest first, across DAG parents", () => {
    expect(idx.ancestors("fx.frame.leg.l")).toEqual(["fx.frame.leg", "fx.sys.frame"]);
    expect(idx.ancestors("fx.shared.bridge")).toEqual(["fx.sys.frame", "fx.sys.signal"]);
  });
  it("gives a breadcrumb path", () => {
    expect(idx.path("fx.frame.leg.r")).toEqual(["fx.sys.frame", "fx.frame.leg", "fx.frame.leg.r"]);
  });
  it("expands groups to mesh-bearing leaves only (FR-SEL-11)", () => {
    expect([...idx.leaves("fx.frame.leg")].sort()).toEqual(["fx.frame.leg.l", "fx.frame.leg.r"]);
    // The planned trunk has no mesh, so it is not a leaf.
    expect(idx.leaves("fx.sys.signal")).not.toContain("fx.signal.trunk");
    expect(idx.leaves("fx.frame.core")).toEqual(["fx.frame.core"]);
  });
  it("supports other groupings", () => {
    expect(idx.roots("by-part")).toEqual(["fx.part.body", "fx.part.legs"]);
    expect(idx.children("fx.part.legs", "by-part")).toEqual(["fx.frame.leg"]);
  });
});
