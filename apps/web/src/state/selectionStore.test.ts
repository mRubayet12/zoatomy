import { beforeEach, describe, expect, it } from "vitest";
import { useSelectionStore } from "./selectionStore";

const st = () => useSelectionStore.getState();

describe("selection history and multi-select (FR-REL-03, FR-SEL-06)", () => {
  beforeEach(() => useSelectionStore.setState({ selectedIds: [], history: [], historyIndex: -1 }));
  it("goes back and forward through earlier selections", () => {
    st().select(["a"]);
    st().select(["b"]);
    st().select(["c"]);
    st().back();
    expect(st().selectedIds).toEqual(["b"]);
    st().back();
    expect(st().selectedIds).toEqual(["a"]);
    st().back();
    expect(st().selectedIds).toEqual(["a"]);
    st().forward();
    expect(st().selectedIds).toEqual(["b"]);
    // A new selection drops what was ahead.
    st().select(["d"]);
    st().forward();
    expect(st().selectedIds).toEqual(["d"]);
    expect(st().history).toEqual([["a"], ["b"], ["d"]]);
  });
  it("returns to the last selection after clearing", () => {
    st().select(["a"]);
    st().clear();
    st().back();
    expect(st().selectedIds).toEqual(["a"]);
  });
  it("adds and removes with toggle", () => {
    st().select(["a"]);
    st().toggle("b");
    expect(st().selectedIds).toEqual(["a", "b"]);
    st().toggle("a");
    expect(st().selectedIds).toEqual(["b"]);
  });
});
