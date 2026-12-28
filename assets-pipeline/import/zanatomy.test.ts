import { describe, expect, it } from "vitest";
import {
  categoryOf,
  classify,
  depthLayerOf,
  primaryMaterial,
  shortLabel,
  importSystem,
  parseSide,
  parseTa2,
  proposeId,
  slug,
  unwrapWholeName,
  type ImportConfig,
  type SourceObject,
} from "./zanatomy.ts";

// Small synthetic source shaped like Z-Anatomy's export (names here are only test strings).
const G = (name: string) => ({ name, type: "FONT" });
const obj = (
  name: string,
  parents: string[],
  x: [number, number],
  meshParent?: string,
): SourceObject => ({
  name,
  sourceType: "MESH",
  parents: [...(meshParent ? [{ name: meshParent, type: "MESH" }] : []), ...parents.map(G)],
  tris: 100,
  nonManifoldEdges: 0,
  bounds: { min: [x[0], 0, 0], max: [x[1], 1, 1] },
});

const source: SourceObject[] = [
  obj("Alpha bone", ["Head group.g", "Root system.g"], [-0.05, 0.05]),
  obj("Sinus of alpha bone", ["Head group.g", "Root system.g"], [-0.02, 0.02], "Alpha bone"),
  obj("Beta.l", ["Limb bones.g", "Limbs.g", "Root system.g"], [0.1, 0.2]),
  obj("Beta.r", ["Limb bones.g", "Limbs.g", "Root system.g"], [-0.2, -0.1]),
  obj("Gamma cartilage", ["Head group.g", "Root system.g"], [0.01, 0.03]),
  obj("Excluded thing.l", ["Head group.g", "Root system.g"], [0.1, 0.2]),
];
const ta2 = parseTa2(
  [
    '"TA2ID;English;Latin;Français"',
    '"100;Alpha bone;Os alpha;x"',
    '"205;Beta;Beta latina;x"',
    '"7;Root system;Systema radix;x"',
  ].join("\n"),
);
const config: ImportConfig = {
  speciesPrefix: "hs",
  systemId: "skeletal",
  rootGroup: "Root system.g",
  chunks: { "skeletal.appendicular": ["Limbs.g"], "skeletal.axial": ["*"] },
  exclude: [{ pattern: "^Excluded thing", reason: "test" }],
  depthLayer: "skeleton",
  sources: { names: "z-anatomy", ta2: "ta2" },
};

describe("helpers", () => {
  it("parses sides", () => {
    expect(parseSide("Femur.l")).toEqual({ base: "Femur", side: "left" });
    expect(parseSide("Atlas (C1)")).toEqual({ base: "Atlas (C1)" });
  });
  it("slugs", () => {
    expect(slug("Atlas (C1)")).toBe("atlas-c1");
    expect(slug("Proximal phalanx of index finger")).toBe("proximal-phalanx-of-index-finger");
  });
  it("proposes readable IDs (D-08)", () => {
    expect(proposeId("hs", "bone", "Frontal bone")).toBe("hs.bone.frontal");
    expect(proposeId("hs", "bone", "Femur", "left")).toBe("hs.bone.femur.l");
    expect(proposeId("hs", "cartilage", "Thyroid cartilage")).toBe("hs.cartilage.thyroid");
    expect(proposeId("hs", "sinus", "Sinus of frontal bone")).toBe("hs.sinus.frontal-bone");
  });
  it("categorizes", () => {
    expect(categoryOf("Incisor", ["Anterior teeth.g", "Teeth.g"])).toBe("tooth");
    expect(categoryOf("Costal cartilage of first rib", ["Costal cartilages.g"])).toBe("cartilage");
    expect(categoryOf("Femur", ["Bones.g"])).toBe("bone");
  });
});

describe("importSystem", () => {
  const r = importSystem(source, ta2, config, {});
  const byId = new Map(r.structures.map((s) => [s.id, s]));

  it("excludes listed parts with a reason", () => {
    expect(r.excluded).toEqual([{ name: "Excluded thing.l", reason: "test" }]);
    expect([...byId.values()].some((s) => s.names.preferred.en.startsWith("Excluded"))).toBe(false);
  });

  it("builds the group tree from the source labels, with the system root", () => {
    expect(byId.get("hs.sys.skeletal")?.names.latin).toBe("Systema radix");
    expect(byId.get("hs.group.limbs")?.parents).toEqual([
      { grouping: "by-system", parent: "hs.sys.skeletal" },
    ]);
    expect(byId.get("hs.group.limb-bones")?.parents[0]?.parent).toBe("hs.group.limbs");
  });

  it("groups left/right pairs under a shared parent (FR-NAV-06)", () => {
    const pair = byId.get("hs.bone.beta")!;
    expect(pair).toMatchObject({
      kind: "group",
      laterality: "bilateral",
      names: { latin: "Beta latina" },
    });
    expect(byId.get("hs.bone.beta.l")).toMatchObject({
      names: { preferred: { en: "Beta (left)" } },
      laterality: "left",
      pairedWith: "hs.bone.beta.r",
      parents: [{ parent: "hs.bone.beta", order: 1 }],
    });
    // The TA2 lookup gives the Latin name; its code is not written (owner review 9).
    expect(byId.get("hs.bone.beta.l")?.externalIds).toBeUndefined();
    expect(byId.get("hs.bone.beta.l")?.names.latin).toBe("Beta latina");
  });

  it("sets midline only when the geometry straddles the midline", () => {
    expect(byId.get("hs.bone.alpha")?.laterality).toBe("midline");
    expect(byId.get("hs.cartilage.gamma")?.laterality).toBeUndefined();
  });

  it("never invents Latin names", () => {
    expect(byId.get("hs.cartilage.gamma")?.names.latin).toBeUndefined();
    expect(byId.get("hs.cartilage.gamma")?.sources).toEqual(["z-anatomy"]);
    expect(r.stats.ta2Unmatched).toContain("Gamma cartilage");
  });

  it("turns mesh-under-mesh parenting into part_of relations", () => {
    expect(r.relations).toEqual([
      { from: "hs.sinus.alpha-bone", type: "part_of", to: "hs.bone.alpha", sources: ["z-anatomy"] },
    ]);
    expect(byId.get("hs.sinus.alpha-bone")?.parents[0]?.parent).toBe("hs.group.head-group");
  });

  it("assigns chunks by group", () => {
    expect(r.chunks["skeletal.appendicular"]!.map((c) => c.id).sort()).toEqual([
      "hs.bone.beta.l",
      "hs.bone.beta.r",
    ]);
    expect(r.chunks["skeletal.axial"]).toHaveLength(3);
  });

  it("keeps existing IDs stable even if the naming rule would propose another", () => {
    const again = importSystem(source, ta2, config, { "object:Alpha bone": "hs.bone.alpha-old" });
    expect(again.structures.some((s) => s.id === "hs.bone.alpha-old")).toBe(true);
    expect(again.relations[0]?.to).toBe("hs.bone.alpha-old");
  });

  it("de-duplicates colliding proposals", () => {
    const dup = importSystem(
      [obj("Delta bone", ["Root system.g"], [0, 1]), obj("Delta", ["Root system.g"], [0, 1])],
      ta2,
      config,
      {},
    );
    expect(dup.structures.map((s) => s.id)).toEqual(
      expect.arrayContaining(["hs.bone.delta", "hs.bone.delta-2"]),
    );
  });
});

describe("muscular-style config", () => {
  const rules: ImportConfig["categoryRules"] = [
    { material: "Bursa", category: "bursa", preset: "synovial" },
    { material: "Tendon", category: "tendon", preset: "tendon" },
    { category: "muscle", preset: "muscle" },
  ];
  const parts = { Tendon: "tendon" };
  const withMats = (o: SourceObject, materials: string[]): SourceObject => ({ ...o, materials });
  const mconfig: ImportConfig = {
    speciesPrefix: "hs",
    systemId: "muscular",
    rootGroup: "Muscles.g",
    extraRoots: ["Sheets.g"],
    chunks: { "muscular.all": ["*"] },
    exclude: [],
    categoryRules: rules,
    partPresets: parts,
    depthLayers: [
      { group: "^Superficial ", layer: "superficial-muscle" },
      { group: "^Deep ", layer: "deep-muscle" },
    ],
    sources: { names: "z-anatomy", ta2: "ta2" },
  };

  it("picks the primary material, skipping part materials", () => {
    expect(primaryMaterial(["Flexion", "Tendon"], ["Tendon"])).toBe("Flexion");
    expect(primaryMaterial(["Tendon"], ["Tendon"])).toBe("Tendon");
    expect(primaryMaterial(undefined, ["Tendon"])).toBeUndefined();
  });

  it("classifies by the source material, with a default rule", () => {
    const c = { categoryRules: rules, partPresets: parts };
    expect(classify("Some bursa", [], ["Bursa"], c)).toEqual({
      category: "bursa",
      preset: "synovial",
    });
    expect(classify("Calcaneal tendon", [], ["Tendon"], c)).toEqual({
      category: "tendon",
      preset: "tendon",
    });
    expect(classify("X muscle", [], ["Flexion", "Tendon"], c)).toEqual({
      category: "muscle",
      preset: "muscle",
    });
    // Without rules, the skeletal name rules apply.
    expect(classify("Gamma cartilage", [], undefined, {})).toEqual({
      category: "cartilage",
      preset: "cartilage",
    });
  });

  it("takes depth layers only from matching source groups", () => {
    expect(depthLayerOf(["Deep part of leg.g", "Superficial x.g"], mconfig)).toBe("deep-muscle");
    expect(depthLayerOf(["Thigh.g"], mconfig)).toBeUndefined();
  });

  it("puts extra roots under the system root and strips 'muscle' from IDs", () => {
    const r = importSystem(
      [
        withMats(obj("Long muscle.l", ["Superficial layer.g", "Muscles.g"], [0.1, 0.2]), [
          "Flexion",
          "Tendon",
        ]),
        withMats(obj("Broad fascia", ["Sheets.g"], [-0.1, 0.1]), ["Fascia"]),
      ],
      ta2,
      mconfig,
      {},
    );
    const muscle = r.structures.find((s) => s.id === "hs.muscle.long.l");
    expect(muscle?.material).toBe("muscle");
    expect(muscle?.depthLayer).toBe("superficial-muscle");
    const sheets = r.structures.find((s) => s.id === "hs.group.sheets");
    expect(sheets?.parents[0]?.parent).toBe("hs.sys.muscular");
    expect(r.structures.find((s) => s.id === "hs.muscle.broad-fascia")?.depthLayer).toBeUndefined();
  });
});

describe("short labels", () => {
  const rules = [
    { pattern: "^Muscular system of (upper|lower) limb$", replace: "$1 limb" },
    { pattern: "^Bad (.+)$", replace: "Invented $1" },
  ];
  it("drops words the parent already says, capitalized", () => {
    expect(shortLabel("Muscular system of upper limb", rules)).toBe("Upper limb");
    expect(shortLabel("Biceps brachii", rules)).toBeUndefined();
  });
  it("refuses a label that isn't part of the full name", () => {
    expect(() => shortLabel("Bad thing", rules)).toThrow(/not part of/);
  });
});

describe("fused surfaces (ADR 0012)", () => {
  it("names a structure after its category with the short ID, keeps only listed groups, renames root", () => {
    const r = importSystem(
      [
        obj("Skin", ["Regions.g"], [-0.3, 0.3]),
        obj("Nail plate.l", ["Regions of hand.g", "Regions.g"], [0.2, 0.3]),
        obj("Eyelashes.l", ["Hairs.g", "Regions.g"], [0.01, 0.03]),
      ].map((o) => ({
        ...o,
        materials: o.name.startsWith("Nail")
          ? ["Nail"]
          : o.name === "Skin"
            ? ["Skin-1"]
            : ["Black"],
      })),
      ta2,
      {
        speciesPrefix: "hs",
        systemId: "integumentary",
        rootGroup: "Regions.g",
        rootName: "Integumentary system",
        keepGroups: ["Hairs.g"],
        chunks: { "integumentary.surface": ["*"] },
        exclude: [],
        categoryRules: [
          { material: "Black", category: "hair", preset: "hair" },
          { material: "Nail", category: "nail", preset: "nail" },
          { category: "skin", preset: "skin" },
        ],
        sources: { names: "z-anatomy", ta2: "ta2" },
      },
      {},
    );
    const ids = r.structures.map((s) => s.id);
    expect(ids).toContain("hs.skin");
    expect(ids).not.toContain("hs.group.regions-of-hand");
    expect(ids).toContain("hs.group.hairs");
    expect(r.structures.find((s) => s.id === "hs.sys.integumentary")?.names.preferred.en).toBe(
      "Integumentary system",
    );
    expect(r.structures.find((s) => s.id === "hs.nail.nail-plate.l")?.parents[0]?.parent).toBe(
      "hs.sys.integumentary",
    );
  });
});

describe("group exclusion and material patterns", () => {
  it("excludes whole source groups with a reason and matches materials by pattern", () => {
    const r = importSystem(
      [
        {
          ...obj("Cortex.l", ["Brain.g", "Root system.g"], [0.1, 0.2]),
          materials: ["Frontal lobe"],
        },
        {
          ...obj("Sciatic nerve.l", ["Nerves.g", "Root system.g"], [0.1, 0.2]),
          materials: ["Nerve-3"],
        },
      ],
      ta2,
      {
        ...config,
        excludeGroups: [{ group: "Brain.g", reason: "licence unclear" }],
        categoryRules: [
          { materialPattern: "^Nerve", category: "nerve", preset: "nerve" },
          { category: "cns", preset: "nervous-tissue" },
        ],
      },
      {},
    );
    expect(r.excluded).toEqual([{ name: "Cortex.l", reason: "licence unclear" }]);
    const n = r.structures.find((s) => s.id === "hs.nerve.sciatic.l");
    expect(n?.material).toBe("nerve");
  });
});

describe("systems inside a wider collection", () => {
  it("keeps only objects under the root (or an extra root) and cuts the chain there", () => {
    const r = importSystem(
      [
        obj("Lobe.l", ["Lung.g", "Root system.g", "Visceral systems.g"], [0.1, 0.2]),
        obj("Pleura", ["Thoracic cavity.g", "Visceral systems.g"], [0.1, 0.2]),
        obj("Stomach", ["Digestive system.g", "Visceral systems.g"], [0.1, 0.2]),
      ],
      ta2,
      { ...config, extraRoots: ["Thoracic cavity.g"], onlyUnderRoot: true },
      {},
    );
    const names = r.structures.map((s) => s.names.preferred.en);
    expect(names).toContain("Lobe (left)");
    expect(names).toContain("Pleura");
    expect(names).not.toContain("Stomach");
    expect(names).not.toContain("Visceral systems");
    expect(r.excluded).toEqual([]);
  });

  it("adopts a named object from outside the root under an existing structure", () => {
    const r = importSystem(
      [
        obj("Lobe.l", ["Lung.g", "Root system.g", "Visceral systems.g"], [0.1, 0.2]),
        obj("Spongy urethra", ["Urinary system.g", "Visceral systems.g"], [0.1, 0.2]),
        obj("Ureter.l", ["Urinary system.g", "Visceral systems.g"], [0.1, 0.2]),
      ],
      ta2,
      {
        ...config,
        onlyUnderRoot: true,
        adopt: [{ name: "Spongy urethra", parent: "hs.group.urethra" }],
      },
      {},
    );
    const adopted = r.structures.find((s) => s.names.preferred.en === "Spongy urethra");
    expect(adopted?.parents[0]?.parent).toBe("hs.group.urethra");
    expect(r.structures.map((s) => s.names.preferred.en)).not.toContain("Ureter (left)");
    expect(r.structures.map((s) => s.names.preferred.en)).not.toContain("Urinary system");
  });
});

describe("named regions and notes", () => {
  it("adds a region over imported meshes, with notes on meshes and regions", () => {
    const r = importSystem(
      [
        obj("Ascending colon", ["Colon.g", "Root system.g"], [0.1, 0.2]),
        obj("Transverse colon", ["Colon.g", "Root system.g"], [0.1, 0.2]),
      ],
      ta2,
      {
        ...config,
        regions: [
          {
            name: "Right colic flexure",
            of: ["Ascending colon", "Transverse colon"],
            center: [-0.08, 1.1, 0.02],
            radius: 0.03,
            synonyms: ["Hepatic flexure"],
          },
        ],
        notes: [
          { name: "Right colic flexure", text: "Where the meshes meet.", sources: ["eb1911"] },
          { name: "Ascending colon", text: "Cut at the ileal entry.", sources: ["eb1911"] },
        ],
      },
      {},
    );
    const flexure = r.structures.find((s) => s.kind === "region")!;
    expect(flexure.names.synonyms).toEqual([{ en: "Hepatic flexure" }]);
    expect(flexure.meshStatus).toBe("none");
    expect(flexure.region?.of).toHaveLength(2);
    expect(flexure.parents[0]?.parent).toBe(
      r.structures.find((s) => s.names.preferred.en === "Colon")?.id,
    );
    expect(flexure.notes?.[0]?.sources).toEqual(["eb1911"]);
    expect(
      r.structures.find((s) => s.names.preferred.en === "Ascending colon")?.notes,
    ).toHaveLength(1);
    // No chunk entry for a region (it has no mesh).
    expect(
      Object.values(r.chunks)
        .flat()
        .some((c) => c.id === flexure.id),
    ).toBe(false);
  });

  it("gives a named object its own preset after the material rules", () => {
    const r = importSystem(
      [
        { ...obj("Lens.l", ["Eye.g", "Root system.g"], [0.1, 0.2]), materials: ["Cornea"] },
        { ...obj("Cornea.l", ["Eye.g", "Root system.g"], [0.1, 0.2]), materials: ["Cornea"] },
      ],
      ta2,
      {
        ...config,
        categoryRules: [{ material: "Cornea", category: "eye", preset: "eye-clear" }],
        presetByName: [{ pattern: "^Lens\\.(l|r)$", preset: "lens" }],
      },
      {},
    );
    const mat = (n: string) => r.structures.find((s) => s.names.preferred.en === n)?.material;
    expect(mat("Lens (left)")).toBe("lens");
    expect(mat("Cornea (left)")).toBe("eye-clear");
  });

  it("adds a cited synonym to an object, its sides and their pair group", () => {
    const r = importSystem(
      [
        obj("Seminal gland.l", ["Genitalia.g", "Root system.g"], [0.1, 0.2]),
        obj("Seminal gland.r", ["Genitalia.g", "Root system.g"], [-0.1, 0.2]),
      ],
      ta2,
      {
        ...config,
        synonyms: [{ name: "Seminal gland", add: ["Seminal vesicle"], source: "bodyparts3d-4-0" }],
      },
      {},
    );
    const left = r.structures.find((s) => s.names.preferred.en === "Seminal gland (left)")!;
    expect(left.names.synonyms).toEqual([{ en: "Seminal vesicle (left)" }]);
    expect(left.sources).toContain("bodyparts3d-4-0");
    const pair = r.structures.find((s) => s.names.preferred.en === "Seminal gland")!;
    expect(pair.names.synonyms).toEqual([{ en: "Seminal vesicle" }]);
  });

  it("adds an FMA ID to a named mesh", () => {
    const r = importSystem(
      [obj("Rectum", ["Colon.g", "Root system.g"], [0.1, 0.2])],
      ta2,
      {
        ...config,
        externalIds: [{ name: "Rectum", fma: "FMA14544" }],
      },
      {},
    );
    expect(r.structures.find((s) => s.names.preferred.en === "Rectum")?.externalIds?.fma).toBe(
      "FMA14544",
    );
  });

  it("rejects a region over something that isn't an imported mesh", () => {
    expect(() =>
      importSystem(
        [obj("Ascending colon", ["Colon.g", "Root system.g"], [0.1, 0.2])],
        ta2,
        {
          ...config,
          regions: [{ name: "X", of: ["Nope"], center: [0, 0, 0], radius: 0.01 }],
        },
        {},
      ),
    ).toThrow(/not an imported mesh/);
  });
});

describe("display names", () => {
  it("rewrites English names in order, keeps the old one as a synonym, adds a TA2 entry by ID", () => {
    const table = parseTa2('"11;Proximal phalanx of foot;Phalanx proximalis pedis"\n');
    const r = importSystem(
      [obj("Proximal phalanx of first finger of foot.l", ["Toes.g", "Root system.g"], [0.1, 0.2])],
      table,
      {
        ...config,
        displayNames: [
          {
            pattern: "^Proximal phalanx of (.*)",
            replace: "Proximal phalanx of $1",
            source: "ta2",
            latin: "Phalanx proximalis pedis",
          },
          { pattern: " of first finger of foot", replace: " of great toe", source: "ta2" },
        ],
      },
      {},
    );
    const s = r.structures.find((x) => x.kind === "structure")!;
    expect(s.names.preferred.en).toBe("Proximal phalanx of great toe (left)");
    expect(s.names.synonyms).toEqual([{ en: "Proximal phalanx of first finger of foot (left)" }]);
    expect(s.names.latin).toBe("Phalanx proximalis pedis");
    expect(s.externalIds).toBeUndefined();
  });
});

describe("TA2 expansions", () => {
  it("maps a name found only in a Z-Anatomy expansion row to its official TA2 parent", () => {
    const t = parseTa2(
      '"12;Incisor tooth;Dens incisivus"\n"12*3;Upper lateral incisor;Dens incisivus lateralis superioris"\n"999*1;Orphan;Orphanus"\n',
    );
    expect(t.get("upper lateral incisor")).toEqual({
      id: "12",
      english: "Incisor tooth",
      latin: "Dens incisivus",
    });
    expect(t.get("incisor tooth")?.id).toBe("12");
    expect(t.get("orphan")).toBeUndefined();
  });
});

describe("Z-Anatomy's own rows", () => {
  it("does not treat rows after the last TA2 entry as TA2", () => {
    const t = parseTa2(
      '"13;Intervertebral disc;Discus intervertebralis"\n"7113;Scalp;Calva"\n"7154;Intervertebral disc C2-C3;Discus intervertebralis C2-C3"\n',
    );
    expect(t.get("intervertebral disc")?.id).toBe("13");
    expect(t.get("scalp")).toBeUndefined();
    expect(t.get("intervertebral disc c2-c3")).toBeUndefined();
  });

  it("qualifies a generic TA2 Latin name with the source's level", () => {
    const r = importSystem(
      [obj("Intervertebral disc C2-C3", ["Discs.g", "Root system.g"], [-0.01, 0.01])],
      parseTa2('"13;Intervertebral disc;Discus intervertebralis"\n'),
      {
        ...config,
        displayNames: [
          {
            pattern: "^Intervertebral disc ([CTLS]\\d+)-([CTLS]\\d+)$",
            replace: "Intervertebral disc $1–$2",
            source: "ta2-z-anatomy",
            latin: "Discus intervertebralis",
            latinQualifier: "$1–$2",
          },
        ],
      },
      {},
    );
    const s = r.structures.find((x) => x.kind === "structure")!;
    expect(s.names.preferred.en).toBe("Intervertebral disc C2–C3");
    expect(s.names.latin).toBe("Discus intervertebralis (C2–C3)");
    expect(s.externalIds).toBeUndefined();
  });

  it("hangs the root group under an existing structure when rootParent is set", () => {
    const r = importSystem(
      [obj("Disc A", ["Root system.g"], [-0.01, 0.01])],
      ta2,
      { ...config, rootParent: "hs.sys.skeletal" },
      {},
    );
    const root = r.structures.find((x) => x.kind === "group")!;
    expect(root.id).not.toBe("hs.sys.root");
    expect(root.parents[0]?.parent).toBe("hs.sys.skeletal");
  });

  it("keeps group IDs apart for several imports from one collection (groupIdNamespace)", () => {
    const objects = [
      obj("Part A", ["Knee joint.g", "Root system.g"], [-0.01, 0.01]),
      obj("Part B", ["Knee joint.g", "Root system.g"], [-0.01, 0.01]),
    ];
    const idMap = {};
    const a = importSystem(
      objects,
      ta2,
      { ...config, exclude: [{ pattern: "^Part B$", reason: "other import" }] },
      idMap,
    );
    const b = importSystem(
      objects,
      ta2,
      {
        ...config,
        systemId: "ligaments",
        groupIdNamespace: "ligaments",
        exclude: [{ pattern: "^Part A$", reason: "other import" }],
      },
      a.idMap,
    );
    const knee = (r: typeof a) =>
      r.structures.find((x) => x.kind === "group" && x.names.preferred.en === "Knee joint")!.id;
    expect(knee(a)).toBe("hs.group.knee-joint");
    expect(knee(b)).toBe("hs.ligaments.knee-joint");
  });
});

describe("unwrapWholeName (owner review 12)", () => {
  it("drops brackets around a whole name, keeping the side", () => {
    expect(unwrapWholeName("(Accessory parotid gland)")).toBe("Accessory parotid gland");
    expect(unwrapWholeName("(Accessory parotid gland) (left)")).toBe(
      "Accessory parotid gland (left)",
    );
    expect(unwrapWholeName("(Glandula parotidea accessoria)")).toBe(
      "Glandula parotidea accessoria",
    );
  });
  it("keeps brackets inside a name", () => {
    expect(unwrapWholeName("Intervertebral disc (C2–C3)")).toBe("Intervertebral disc (C2–C3)");
    expect(unwrapWholeName("(A) and (B)")).toBe("(A) and (B)");
    expect(unwrapWholeName("Femur (left)")).toBe("Femur (left)");
  });
});
