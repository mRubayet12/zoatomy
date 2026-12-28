import { describe, expect, it } from "vitest";
import { ID_PATTERN, StructureSchema, LocalizedTextSchema } from "./index.ts";

const base = {
  id: "fx.part.a",
  kind: "structure",
  names: { preferred: { en: "Part A" } },
  systems: ["fx-frame"],
  meshStatus: "present",
  material: "fx-solid",
  sources: ["fixture-generated"],
  reviewStatus: "draft",
};

describe("ID pattern", () => {
  it.each(["fma52734", "hs.bone.femur.l", "fx-frame", "a1.b-2"])("accepts %s", (id) => {
    expect(ID_PATTERN.test(id)).toBe(true);
  });
  it.each(["Femur", "hs..bone", "hs.bone.", ".x", "a_b", "é", ""])("rejects %s", (id) => {
    expect(ID_PATTERN.test(id)).toBe(false);
  });
});

describe("StructureSchema", () => {
  it("accepts a valid structure and defaults parents", () => {
    const s = StructureSchema.parse(base);
    expect(s.parents).toEqual([]);
  });
  it("requires at least one source", () => {
    expect(StructureSchema.safeParse({ ...base, sources: [] }).success).toBe(false);
  });
  it("requires a material when a mesh is present", () => {
    const { material: _m, ...noMaterial } = base;
    expect(StructureSchema.safeParse(noMaterial).success).toBe(false);
  });
  it("rejects groups with a mesh", () => {
    expect(StructureSchema.safeParse({ ...base, kind: "group" }).success).toBe(false);
  });
  it("accepts a region only with its hosts, and rejects `region` on other kinds", () => {
    const region = { of: ["hs.colon.ascending"], center: [0, 1, 0], radius: 0.03 };
    const r = { ...base, kind: "region", meshStatus: "none", region };
    expect(StructureSchema.safeParse(r).success).toBe(true);
    expect(StructureSchema.safeParse({ ...r, region: undefined }).success).toBe(false);
    expect(StructureSchema.safeParse({ ...base, region }).success).toBe(false);
    expect(StructureSchema.safeParse({ ...r, meshStatus: "present" }).success).toBe(false);
  });
  it("accepts notes with sources and rejects notes without", () => {
    const note = { text: { en: "Boundary approximate." }, sources: ["eb1911"] };
    expect(StructureSchema.safeParse({ ...base, notes: [note] }).success).toBe(true);
    expect(StructureSchema.safeParse({ ...base, notes: [{ ...note, sources: [] }] }).success).toBe(
      false,
    );
  });
  it("rejects bad IDs", () => {
    expect(StructureSchema.safeParse({ ...base, id: "Frontal Bone" }).success).toBe(false);
  });
});

describe("LocalizedTextSchema", () => {
  it("requires English", () => {
    expect(LocalizedTextSchema.safeParse({ de: "Knochen" }).success).toBe(false);
  });
  it("rejects malformed language keys", () => {
    expect(LocalizedTextSchema.safeParse({ en: "Bone", english: "Bone" }).success).toBe(false);
  });
});
