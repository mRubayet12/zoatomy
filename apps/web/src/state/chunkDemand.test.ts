import { describe, expect, it } from "vitest";
import { neededChunks, neededSystems } from "./chunkDemand";

const systemsOf = (id: string) =>
  ({ "m.biceps": ["muscular"], "b.femur": ["skeletal"], diaphragm: ["muscular", "respiratory"] })[
    id
  ];
const base = {
  systems: {
    skeletal: { visible: true, opacity: 1 },
    muscular: { visible: false, opacity: 1 },
    respiratory: { visible: false, opacity: 1 },
  },
  overrides: {},
  selectedIds: [],
  isolatedIds: [],
  systemsOf,
};

describe("chunk demand (FR-SYS-07)", () => {
  it("loads shown systems only by default", () => {
    expect([...neededSystems(base)]).toEqual(["skeletal"]);
  });
  it("treats opacity 0 as hidden", () => {
    const s = neededSystems({ ...base, systems: { skeletal: { visible: true, opacity: 0 } } });
    expect(s.size).toBe(0);
  });
  it("loads a hidden system when one of its nodes is shown, selected or isolated", () => {
    expect(neededSystems({ ...base, overrides: { "m.biceps": { visible: true } } })).toContain(
      "muscular",
    );
    expect(neededSystems({ ...base, overrides: { "m.biceps": { visible: false } } })).not.toContain(
      "muscular",
    );
    expect(neededSystems({ ...base, selectedIds: ["diaphragm"] })).toEqual(
      new Set(["skeletal", "muscular", "respiratory"]),
    );
    expect(neededSystems({ ...base, isolatedIds: new Set(["m.biceps"]) })).toContain("muscular");
  });
  it("picks chunks with any needed system", () => {
    const chunks = [
      { id: "a", systems: ["skeletal"] },
      { id: "b", systems: ["muscular"] },
      { id: "c", systems: ["muscular", "skeletal"] },
    ];
    expect(neededChunks(chunks, new Set(["skeletal"])).map((c) => c.id)).toEqual(["a", "c"]);
  });
  it("also picks chunks holding structures a needed system shows too (alsoFor)", () => {
    const chunks = [
      { id: "skin", systems: ["integumentary"] },
      { id: "eyes", systems: ["nervous"], alsoFor: ["integumentary"] },
      { id: "brain", systems: ["nervous"] },
    ];
    expect(neededChunks(chunks, new Set(["integumentary"])).map((c) => c.id)).toEqual([
      "skin",
      "eyes",
    ]);
  });
});
