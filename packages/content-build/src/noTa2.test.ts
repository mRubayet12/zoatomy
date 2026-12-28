import { describe, expect, it } from "vitest";
import type { SpeciesManifest, Structure } from "@zoatomy/anatomy-schema";
import { buildGroupings } from "./compile.ts";
import { ta2CodeIssues, withoutTa2 } from "./noTa2.ts";
import type { SpeciesSource } from "./types.ts";

const st = (id: string, name: string, parent?: string, ta2?: string, order?: number) =>
  ({
    id,
    kind: parent === undefined ? "group" : "structure",
    names: { preferred: { en: name }, latin: `${name} (la)` },
    ...(ta2 ? { externalIds: { ta2, fma: "FMA:1" } } : {}),
    systems: ["skeletal"],
    meshStatus: "none",
    parents: parent ? [{ grouping: "by-system", parent, ...(order ? { order } : {}) }] : [],
    sources: ["s"],
    reviewStatus: "draft",
  }) as unknown as Structure;

const species = {
  manifest: {
    id: "x",
    systems: [{ id: "skeletal", rootNode: "root" }],
    groupings: [{ id: "by-system", default: true }],
    bodyRegions: {
      regions: [
        { id: "head", paired: false },
        { id: "foot", paired: true },
      ],
    },
  } as unknown as SpeciesManifest,
  structures: [
    st("root", "Skeleton"),
    // TA2 order puts the foot first; regions put the head first.
    st("foot", "Talus", "root", "9001", 1),
    st("skull", "Cranium", "root", "9002", 2),
  ],
  relations: [],
  sources: [],
  descriptions: [],
  dir: "",
} as unknown as SpeciesSource;

describe("TA2 fallback build (owner review 8)", () => {
  const regions = { foot: { r: "foot.l", s: 1 }, skull: { r: "head", s: 1 } } as Parameters<
    typeof withoutTa2
  >[1];
  const out = withoutTa2(species, regions);
  it("leaves out every TA2 code and keeps the names and other IDs", () => {
    for (const s of out.structures) expect(s.externalIds?.ta2).toBeUndefined();
    const talus = out.structures.find((s) => s.id === "foot")!;
    expect(talus.externalIds?.fma).toBe("FMA:1");
    expect(talus.names.latin).toBe("Talus (la)");
  });
  it("orders siblings by body region instead of TA2 numbers", () => {
    expect(buildGroupings(species)["by-system"]!.children["root"]).toEqual(["foot", "skull"]);
    expect(buildGroupings(out)["by-system"]!.children["root"]).toEqual(["skull", "foot"]);
  });
});

describe("TA2 codes in the content (owner review 9)", () => {
  it("reports every structure that still carries one", () => {
    const issues = ta2CodeIssues(species);
    expect(issues.length).toBeGreaterThan(0);
    expect(issues.every((i) => i.rule === "ta2-code-in-content")).toBe(true);
    expect(ta2CodeIssues(withoutTa2(species, {}))).toEqual([]);
  });
});
