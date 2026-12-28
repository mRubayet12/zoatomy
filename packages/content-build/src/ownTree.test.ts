import { describe, expect, it } from "vitest";
import type { SpeciesManifest, Structure } from "@zoatomy/anatomy-schema";
import { buildGroupings } from "./compile.ts";
import { ownTree } from "./ownTree.ts";
import type { SpeciesSource } from "./types.ts";

const st = (
  id: string,
  name: string,
  parent: string | null,
  extra: Partial<Structure> = {},
): Structure =>
  ({
    id,
    kind: "structure",
    names: { preferred: { en: name } },
    systems: ["skeletal"],
    meshStatus: "present",
    parents: parent ? [{ grouping: "by-system", parent }] : [],
    sources: ["s"],
    reviewStatus: "draft",
    ...extra,
  }) as unknown as Structure;
const group = (id: string, name: string, parent: string | null, extra: Partial<Structure> = {}) =>
  st(id, name, parent, { kind: "group", meshStatus: "none", ...extra } as Partial<Structure>);

const manifest = {
  id: "x",
  systems: [{ id: "skeletal", rootNode: "x.sys.skeletal", defaultHiddenNodes: ["x.heading.hand"] }],
  groupings: [{ id: "by-system", default: true }],
  presets: [{ id: "p", nodes: [{ node: "x.heading.hand", visible: true }] }],
  labelGroups: [{ node: "x.heading.hand" }, { node: "x.heart" }],
  bodyRegions: {
    regions: [
      { id: "thorax", name: { en: "Thorax" } },
      { id: "thigh", name: { en: "Thigh" }, paired: true },
      { id: "hand", name: { en: "Hand" }, paired: true },
    ],
    fromGroups: [{ region: "hand", nodes: ["x.heading.hand"] }],
    spanShare: 0.5,
  },
  tree: {
    regions: [
      { id: "thorax" },
      { id: "lower-limb", name: { en: "Lower limb" }, parts: ["thigh"] },
      { id: "upper-limb", name: { en: "Upper limb" }, parts: ["hand"] },
    ],
    wholes: ["x.heart"],
    several: { name: { en: "Several regions" } },
  },
} as unknown as SpeciesManifest;

const species = {
  manifest,
  structures: [
    group("x.sys.skeletal", "Skeletal system", null),
    // A source heading with a heading inside it: both go.
    group("x.heading.limb", "Bones of lower limb", "x.sys.skeletal"),
    group("x.heading.free", "Bones of free part of lower limb", "x.heading.limb"),
    group("x.femur", "Femur", "x.heading.free"),
    st("x.femur.r", "Femur (right)", "x.femur", { laterality: "right" }),
    st("x.femur.l", "Femur (left)", "x.femur", { laterality: "left" }),
    group("x.heading.hand", "Bones of hand", "x.sys.skeletal"),
    st("x.capitate.l", "Capitate (left)", "x.heading.hand", { laterality: "left" }),
    st("x.capitate.r", "Capitate (right)", "x.heading.hand", { laterality: "right" }),
    // A whole made of parts, inside a heading.
    group("x.heading.thorax", "Thoracic organs", "x.sys.skeletal"),
    group("x.heart", "Heart", "x.heading.thorax"),
    st("x.ventricle", "Left ventricle", "x.heart"),
    st("x.atrium", "Left atrium", "x.heart"),
    // Mostly in no one region.
    st("x.long", "Long nerve", "x.heading.thorax"),
  ],
  relations: [],
  sources: [],
  descriptions: [],
  dir: "",
} as unknown as SpeciesSource;

const regions = {
  "x.femur.l": { r: "thigh.l", s: 0.9 },
  "x.femur.r": { r: "thigh.r", s: 0.9 },
  "x.capitate.l": { r: "hand.l", s: 1 },
  "x.capitate.r": { r: "hand.r", s: 1 },
  "x.ventricle": { r: "thorax", s: 1 },
  "x.atrium": { r: "thorax", s: 1 },
  "x.long": { r: "thorax", s: 0.3 },
};

describe("our own tree (owner review 10)", () => {
  const { species: out, retired } = ownTree(species, regions);
  const tree = buildGroupings(out)["by-system"]!;
  const ids = new Set(out.structures.map((s) => s.id as string));
  it("puts structures under system, then body region (limbs: limb, then part)", () => {
    expect(tree.children["x.sys.skeletal"]).toEqual([
      "x.tree.skeletal.thorax",
      "x.tree.skeletal.lower-limb",
      "x.tree.skeletal.upper-limb",
      "x.tree.skeletal.several",
    ]);
    expect(tree.children["x.tree.skeletal.lower-limb"]).toEqual([
      "x.tree.skeletal.lower-limb.thigh",
    ]);
    // The pair keeps its shared parent, left before right.
    expect(tree.children["x.tree.skeletal.lower-limb.thigh"]).toEqual(["x.femur"]);
    expect(tree.children["x.femur"]).toEqual(["x.femur.l", "x.femur.r"]);
    expect(tree.children["x.tree.skeletal.upper-limb.hand"]).toEqual([
      "x.capitate.l",
      "x.capitate.r",
    ]);
  });
  it("keeps a listed whole with its parts, ordered by name", () => {
    expect(tree.children["x.tree.skeletal.thorax"]).toEqual(["x.heart"]);
    expect(tree.children["x.heart"]).toEqual(["x.atrium", "x.ventricle"]);
  });
  it("puts a structure mostly outside any one region under several regions", () => {
    expect(tree.children["x.tree.skeletal.several"]).toEqual(["x.long"]);
    expect(out.structures.find((s) => s.id === "x.tree.skeletal.several")!.names.preferred.en).toBe(
      "Several regions",
    );
  });
  it("drops the source headings and maps them to their structures", () => {
    for (const h of ["x.heading.limb", "x.heading.free", "x.heading.hand", "x.heading.thorax"])
      expect(ids.has(h)).toBe(false);
    expect(retired["x.heading.hand"]).toEqual(["x.capitate.l", "x.capitate.r"]);
    expect(retired["x.heading.limb"]).toEqual(["x.femur.r", "x.femur.l"]);
  });
  it("turns the species' references to dropped groups into their structures", () => {
    expect(out.manifest.systems[0]!.defaultHiddenNodes).toEqual(["x.capitate.l", "x.capitate.r"]);
    expect(out.manifest.presets[0]!.nodes!.map((n) => n.node)).toEqual([
      "x.capitate.l",
      "x.capitate.r",
    ]);
    const hand = out.manifest.labelGroups[0]!;
    expect(hand.node).toBeUndefined();
    expect(hand.name?.en).toBe("Bones of hand");
    expect(new RegExp(hand.members!).test("x.capitate.l")).toBe(true);
    expect(new RegExp(hand.members!).test("x.capitateXl")).toBe(false);
    // A kept whole stays a node reference.
    expect(out.manifest.labelGroups[1]!.node).toBe("x.heart");
    expect(out.manifest.bodyRegions!.fromGroups).toEqual([]);
  });
  it("leaves a species without a tree config as it is", () => {
    const plain = { ...species, manifest: { ...manifest, tree: undefined } } as SpeciesSource;
    expect(ownTree(plain, regions).species).toBe(plain);
  });
});
