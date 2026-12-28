import { describe, expect, it } from "vitest";
import {
  GHOST_OPACITY,
  contextSystems,
  XRAY_OPACITY,
  resolveVisibility,
  xrayCoreSystems,
  type VisibilityInput,
} from "./resolveVisibility";

const allOn = {
  a: { visible: true, opacity: 1 },
  b: { visible: true, opacity: 1 },
};
const noIsolation = { active: false, ids: new Set<string>(), ghost: false };

function input(partial: Partial<VisibilityInput> = {}): VisibilityInput {
  return {
    structureId: "leaf",
    systems: ["a"],
    ancestors: ["group", "root"],
    systemState: allOn,
    overrides: {},
    isolation: noIsolation,
    ...partial,
  };
}

describe("resolveVisibility", () => {
  it("shows a structure whose system is shown", () => {
    expect(resolveVisibility(input())).toEqual({
      visible: true,
      opacity: 1,
      pickable: true,
      ghost: false,
    });
  });

  it("hides a structure whose only system is hidden", () => {
    const r = resolveVisibility(
      input({ systemState: { ...allOn, a: { visible: false, opacity: 1 } } }),
    );
    expect(r.visible).toBe(false);
    expect(r.pickable).toBe(false);
  });

  it("treats opacity 0 as hidden (FR-SYS-04)", () => {
    const r = resolveVisibility(input({ systemState: { a: { visible: true, opacity: 0 } } }));
    expect(r.visible).toBe(false);
  });

  it("shows a multi-system structure if ANY system is shown (FR-SYS-06)", () => {
    const r = resolveVisibility(
      input({
        systems: ["a", "b"],
        systemState: { a: { visible: false, opacity: 1 }, b: { visible: true, opacity: 0.5 } },
      }),
    );
    expect(r).toMatchObject({ visible: true, opacity: 0.5 });
  });

  it("uses the highest opacity among shown systems", () => {
    const r = resolveVisibility(
      input({
        systems: ["a", "b"],
        systemState: { a: { visible: true, opacity: 0.3 }, b: { visible: true, opacity: 0.6 } },
      }),
    );
    expect(r.opacity).toBe(0.6);
  });

  it("hides a multi-system structure that is explicitly hidden, even if its systems are shown", () => {
    const r = resolveVisibility(
      input({ systems: ["a", "b"], overrides: { leaf: { visible: false } } }),
    );
    expect(r.visible).toBe(false);
  });

  it("inherits a hidden ancestor", () => {
    expect(resolveVisibility(input({ overrides: { group: { visible: false } } })).visible).toBe(
      false,
    );
  });

  it("lets a child's own setting override its parent (FR-SYS-05)", () => {
    const r = resolveVisibility(
      input({ overrides: { group: { visible: false }, leaf: { visible: true } } }),
    );
    expect(r.visible).toBe(true);
  });

  it("uses the nearest ancestor's setting", () => {
    const r = resolveVisibility(
      input({ overrides: { root: { visible: false }, group: { visible: true } } }),
    );
    expect(r.visible).toBe(true);
  });

  it("lets an explicit show override a hidden system", () => {
    const r = resolveVisibility(
      input({
        systemState: { a: { visible: false, opacity: 1 } },
        overrides: { leaf: { visible: true } },
      }),
    );
    expect(r.visible).toBe(true);
  });

  it("applies node opacity overrides and the pick threshold (FR-SEL-01)", () => {
    expect(resolveVisibility(input({ overrides: { group: { opacity: 0.2 } } }))).toMatchObject({
      visible: true,
      opacity: 0.2,
      pickable: false,
    });
    expect(resolveVisibility(input({ overrides: { group: { opacity: 0.25 } } })).pickable).toBe(
      true,
    );
  });

  it("ignores unknown systems", () => {
    expect(resolveVisibility(input({ systems: ["zzz"] })).visible).toBe(false);
  });

  describe("isolation (FR-SEL-08)", () => {
    it("hides everything not isolated", () => {
      const r = resolveVisibility(
        input({ isolation: { active: true, ids: new Set(["other"]), ghost: false } }),
      );
      expect(r.visible).toBe(false);
    });
    it("shows non-isolated structures as non-pickable ghosts when ghost is on", () => {
      const r = resolveVisibility(
        input({ isolation: { active: true, ids: new Set(["other"]), ghost: true } }),
      );
      expect(r).toEqual({ visible: true, opacity: GHOST_OPACITY, pickable: false, ghost: true });
    });
    it("does not ghost structures that were hidden anyway", () => {
      const r = resolveVisibility(
        input({
          overrides: { leaf: { visible: false } },
          isolation: { active: true, ids: new Set(["other"]), ghost: true },
        }),
      );
      expect(r.visible).toBe(false);
    });
    it("always shows isolated structures", () => {
      const r = resolveVisibility(
        input({
          overrides: { leaf: { visible: false } },
          isolation: { active: true, ids: new Set(["leaf"]), ghost: false },
        }),
      );
      expect(r).toMatchObject({ visible: true, opacity: 1, pickable: true });
    });
  });
});

describe("X-ray (FR-EXP-05)", () => {
  const xray = (core: string[], keep: string[] = []) => ({
    active: true,
    coreSystems: new Set(core),
    keep: new Set(keep),
  });
  it("fades structures outside the core systems and makes them unpickable", () => {
    const r = resolveVisibility(input({ systems: ["b"], xray: xray(["a"]) }));
    expect(r.opacity).toBe(XRAY_OPACITY);
    expect(r.pickable).toBe(false);
  });
  it("keeps core systems and kept (selected) structures solid", () => {
    expect(resolveVisibility(input({ systems: ["a"], xray: xray(["a"]) })).opacity).toBe(1);
    expect(resolveVisibility(input({ systems: ["b"], xray: xray(["a"], ["leaf"]) })).opacity).toBe(
      1,
    );
  });
  it("never makes a hidden structure visible or a fainter one more opaque", () => {
    expect(
      resolveVisibility(
        input({ systems: ["b"], overrides: { leaf: { visible: false } }, xray: xray(["a"]) }),
      ).visible,
    ).toBe(false);
    expect(
      resolveVisibility(
        input({ systems: ["b"], overrides: { leaf: { opacity: 0.1 } }, xray: xray(["a"]) }),
      ).opacity,
    ).toBe(0.1);
  });
  it("picks the core: selection systems, else the innermost shown system", () => {
    const depth: Record<string, number> = { skeletal: 4, muscular: 2, skin: 0 };
    const depthOf = (s: string) => depth[s] ?? -1;
    expect(
      xrayCoreSystems({
        selectedSystems: ["muscular"],
        shownSystems: ["skeletal", "muscular"],
        depthOf,
      }),
    ).toEqual(new Set(["muscular"]));
    expect(
      xrayCoreSystems({ selectedSystems: [], shownSystems: ["skin", "muscular"], depthOf }),
    ).toEqual(new Set(["muscular"]));
    expect(xrayCoreSystems({ selectedSystems: [], shownSystems: [], depthOf }).size).toBe(0);
  });
});

describe("context systems (owner review 2026-12-24)", () => {
  const systems = [
    { id: "skel" },
    { id: "lymph", context: ["skel"] },
    { id: "endo", context: ["skel"] },
    { id: "musc" },
  ];
  const on = { visible: true, opacity: 1 };
  const off = { visible: false, opacity: 1 };
  it("shows the context when a system that asks for it is viewed alone", () => {
    expect([
      ...contextSystems({ systems, systemState: { lymph: on, skel: off }, enabled: true }),
    ]).toEqual(["skel"]);
    expect([
      ...contextSystems({
        systems,
        systemState: { lymph: on, endo: on, skel: off },
        enabled: true,
      }),
    ]).toEqual(["skel"]);
  });
  it("not when the context system is shown, another system is shown, or it is turned off", () => {
    expect(
      contextSystems({ systems, systemState: { lymph: on, skel: on }, enabled: true }).size,
    ).toBe(0);
    expect(
      contextSystems({ systems, systemState: { lymph: on, musc: on }, enabled: true }).size,
    ).toBe(0);
    expect(contextSystems({ systems, systemState: { lymph: on }, enabled: false }).size).toBe(0);
    expect(contextSystems({ systems, systemState: {}, enabled: true }).size).toBe(0);
  });
  it("draws a context structure as a non-pickable ghost, unless it is explicitly hidden", () => {
    const base = {
      structureId: "bone",
      systems: ["skel"],
      ancestors: ["skull"],
      systemState: { skel: off, lymph: on },
      overrides: {},
      isolation: noIsolation,
      context: new Set(["skel"]),
    };
    expect(resolveVisibility(base)).toEqual({
      visible: true,
      opacity: GHOST_OPACITY,
      pickable: false,
      ghost: true,
    });
    expect(resolveVisibility({ ...base, overrides: { skull: { visible: false } } }).visible).toBe(
      false,
    );
    expect(resolveVisibility({ ...base, context: new Set() }).visible).toBe(false);
  });
});

describe("shown along with another system (alsoShows, owner review 13)", () => {
  const skinOnly = {
    nerves: { visible: false, opacity: 1 },
    skin: { visible: true, opacity: 0.6 },
  };
  const eye = (partial: Partial<VisibilityInput> = {}) =>
    resolveVisibility(
      input({ systems: ["nerves"], systemState: skinOnly, shownBy: ["skin"], ...partial }),
    );

  it("shows the structure, fully opaque, while the other system is shown", () => {
    expect(eye()).toMatchObject({ visible: true, opacity: 1, pickable: true });
  });
  it("hides it again when the other system is hidden", () => {
    expect(
      eye({ systemState: { ...skinOnly, skin: { visible: false, opacity: 1 } } }).visible,
    ).toBe(false);
  });
  it("still lets the structure (or a parent) be hidden directly", () => {
    expect(eye({ overrides: { leaf: { visible: false } } }).visible).toBe(false);
    expect(eye({ overrides: { group: { visible: false } } }).visible).toBe(false);
  });
  it("keeps its own systems for X-ray: outside the core, it fades", () => {
    const r = eye({ xray: { active: true, coreSystems: new Set(["skin"]), keep: new Set() } });
    expect(r.opacity).toBe(XRAY_OPACITY);
  });
  it("follows isolation like anything else", () => {
    expect(
      eye({ isolation: { active: true, ids: new Set(["other"]), ghost: false } }).visible,
    ).toBe(false);
  });
});
