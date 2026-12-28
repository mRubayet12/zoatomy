import { beforeEach, describe, expect, it } from "vitest";
import { neededSystems } from "./chunkDemand";
import { resolveVisibility } from "./resolveVisibility";
import { defaultNodeOverrides, presetOverrides, useVisibilityStore } from "./visibilityStore";

const s = () => useVisibilityStore.getState();

describe("visibilityStore", () => {
  beforeEach(() => s().initSystems(["a", "b"]));

  it("starts with all systems visible", () => {
    expect(s().systems).toEqual({
      a: { visible: true, opacity: 1 },
      b: { visible: true, opacity: 1 },
    });
  });

  it("can start from a given set of visible systems (URL deep link)", () => {
    s().initSystems(["a", "b"], { b: { visible: true, opacity: 0.4 } });
    expect(s().systems).toEqual({
      a: { visible: false, opacity: 1 },
      b: { visible: true, opacity: 0.4 },
    });
  });

  it("clears descendant visibility overrides when a node is toggled", () => {
    s().setNodeVisible("child", true, []);
    useVisibilityStore.setState((st) => ({
      overrides: { ...st.overrides, child: { visible: true, opacity: 0.5 } },
    }));
    s().setNodeVisible("parent", false, ["child"]);
    expect(s().overrides).toEqual({ parent: { visible: false }, child: { opacity: 0.5 } });
  });

  it("isolation is reversible to exactly the previous state (FR-SEL-10)", () => {
    s().setSystemVisible("b", false);
    s().setNodeVisible("x", false, []);
    const before = { systems: s().systems, overrides: s().overrides };
    s().isolate(["y"]);
    expect(s().isolation.active).toBe(true);
    s().isolate(["z"]); // re-isolating keeps the original snapshot
    s().exitIsolation();
    expect({ systems: s().systems, overrides: s().overrides }).toEqual(before);
    expect(s().isolation.active).toBe(false);
  });

  it("show all clears overrides and isolation", () => {
    s().setSystemVisible("a", false);
    s().setNodeVisible("x", false, []);
    s().isolate(["y"]);
    s().showAll();
    expect(s().systems.a!.visible).toBe(true);
    expect(s().overrides).toEqual({});
    expect(s().isolation.active).toBe(false);
  });
});

describe("initSystems defaults", () => {
  it("uses manifest defaults and hides default-hidden nodes", () => {
    const st = useVisibilityStore.getState();
    st.initSystems(
      ["skel", "musc"],
      undefined,
      { skel: true, musc: false },
      defaultNodeOverrides([
        {
          defaultHiddenNodes: ["g.fasciae"],
          defaultNodeOpacity: [{ node: "cornea", opacity: 0.25 }],
        },
      ]),
    );
    const now = useVisibilityStore.getState();
    expect(now.systems.skel?.visible).toBe(true);
    expect(now.systems.musc?.visible).toBe(false);
    expect(now.overrides["g.fasciae"]).toEqual({ visible: false });
    expect(now.overrides.cornea).toEqual({ opacity: 0.25 });
  });
});

describe("node opacity and presets (FR-SYS-05, FR-SYS-08)", () => {
  it("sets a node's opacity and lets the subtree follow", () => {
    const st = useVisibilityStore.getState();
    st.initSystems(["a"]);
    st.setNodeOpacity("child", 0.3, []);
    st.setNodeOpacity("parent", 0.5, ["child"]);
    expect(useVisibilityStore.getState().overrides).toEqual({ parent: { opacity: 0.5 } });
    useVisibilityStore.getState().setNodeOpacity("parent", null, []);
    expect(useVisibilityStore.getState().overrides).toEqual({});
  });
  it("keeps a node's visibility when its opacity is cleared", () => {
    const st = useVisibilityStore.getState();
    st.initSystems(["a"]);
    st.setNodeVisible("n", false, []);
    st.setNodeOpacity("n", 0.4, []);
    st.setNodeOpacity("n", null, []);
    expect(useVisibilityStore.getState().overrides).toEqual({ n: { visible: false } });
  });
  it("applies a preset: listed systems as given, others hidden, overrides reset", () => {
    const st = useVisibilityStore.getState();
    st.initSystems(["skel", "musc", "skin"]);
    st.setNodeVisible("x", false, []);
    st.applyPreset(
      [
        { system: "musc", visible: true, opacity: 0.4 },
        { system: "skel", visible: true, opacity: 1 },
      ],
      { "g.f": { visible: false } },
    );
    const now = useVisibilityStore.getState();
    expect(now.systems).toEqual({
      skel: { visible: true, opacity: 1 },
      musc: { visible: true, opacity: 0.4 },
      skin: { visible: false, opacity: 1 },
    });
    expect(now.overrides).toEqual({ "g.f": { visible: false } });
  });
});

describe("preset nodes: Surface anatomy (owner review C10)", () => {
  it("shows the eyeballs with the skin while their own system stays hidden", () => {
    const st = useVisibilityStore.getState();
    st.initSystems(["integumentary", "nervous", "skeletal"]);
    const defaults = { "hs.eye.cornea.l": { opacity: 0.25 } };
    st.applyPreset(
      [{ system: "integumentary", visible: true, opacity: 1 }],
      presetOverrides(defaults, [{ node: "hs.group.eyeball", visible: true }]),
    );
    const v = useVisibilityStore.getState();
    // The nervous system itself stays hidden; the eyeball group is shown on top of it.
    expect(v.systems.nervous).toEqual({ visible: false, opacity: 1 });
    expect(v.overrides).toEqual({
      "hs.eye.cornea.l": { opacity: 0.25 },
      "hs.group.eyeball": { visible: true },
    });
    const resolve = (structureId: string, systems: string[], ancestors: string[]) =>
      resolveVisibility({
        structureId,
        systems,
        ancestors,
        systemState: v.systems,
        overrides: v.overrides,
        isolation: v.isolation,
      });
    expect(resolve("hs.eye.sclera.l", ["nervous"], ["hs.group.eyeball"]).visible).toBe(true);
    // The cornea keeps its default translucency inside the shown group.
    expect(resolve("hs.eye.cornea.l", ["nervous"], ["hs.group.eyeball"]).opacity).toBe(0.25);
    expect(resolve("hs.nerve.optic", ["nervous"], ["hs.group.cranial-nerves"]).visible).toBe(false);
    expect(resolve("hs.skin", ["integumentary"], []).visible).toBe(true);
    expect(resolve("hs.bone.femur.l", ["skeletal"], []).visible).toBe(false);
    // The eyeballs' chunks are loaded although their system is hidden (FR-SYS-07).
    const needed = neededSystems({
      systems: v.systems,
      overrides: v.overrides,
      selectedIds: [],
      isolatedIds: [],
      systemsOf: (id) => (id.startsWith("hs.group.eyeball") ? ["nervous"] : undefined),
    });
    expect([...needed].sort()).toEqual(["integumentary", "nervous"]);
  });
});
