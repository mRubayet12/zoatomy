import path from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import type { MeshManifest, RegistryAsset, Structure } from "@zoatomy/anatomy-schema";
import { loadMeshManifest, loadRegistry, loadSpecies, parseDescription } from "./load.ts";
import type { Issue, SpeciesSource, ValidationInput } from "./types.ts";
import { validateSpecies } from "./validate.ts";
import { buildGroupings, buildSearchIndex, expandRelations } from "./compile.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
let base: ValidationInput;

/** A valid in-memory mesh manifest matching the fixture catalog, so tests don't need pipeline output. */
function meshManifestFor(species: SpeciesSource): MeshManifest {
  const present = species.structures.filter((s) => s.meshStatus === "present");
  const chunkFor = (s: Structure) =>
    species.manifest.assetChunks.find((c) => c.systems.some((sys) => s.systems.includes(sys)))!.id;
  return {
    schema: 1,
    speciesId: species.manifest.id,
    chunks: species.manifest.assetChunks.map((c) => ({
      chunkId: c.id,
      file: `${c.id}.glb`,
      bytes: 100,
      sourceAssets: [
        "zoatomy-fixture-primitives" as MeshManifest["chunks"][number]["sourceAssets"][number],
      ],
      structures: present
        .filter((s) => chunkFor(s) === c.id)
        .map((s) => ({
          structureId: s.id,
          node: s.id,
          triangleCount: 12,
          bounds: { min: [0, 0, 0], max: [1, 1, 1] },
          sphere: { center: [0.5, 0.5, 0.5], radius: 0.87 },
          explodeVector: [0, 0, 0],
        })),
    })),
  };
}

beforeAll(async () => {
  const issues: Issue[] = [];
  const species = await loadSpecies(path.join(ROOT, "content/species/_fixture-species"), issues);
  const registry = await loadRegistry(
    path.join(ROOT, "assets-pipeline/registry/assets.yaml"),
    issues,
  );
  expect(issues).toEqual([]);
  base = {
    species: species!,
    meshManifest: meshManifestFor(species!),
    registry,
    production: false,
  };
});

/** Deep-copies the valid input and lets a test break one thing. */
function broken(mutate: (i: ValidationInput) => void): Issue[] {
  const copy = structuredClone(base);
  mutate(copy);
  return validateSpecies(copy);
}
const rules = (issues: Issue[]) => issues.map((i) => i.rule);
const struct = (i: ValidationInput, id: string) => i.species.structures.find((s) => s.id === id)!;
type Mutable<T> = { -readonly [K in keyof T]: T[K] };
const asId = <T extends string>(s: string) => s as T;

describe("fixture species", () => {
  it("passes validation", () => {
    expect(validateSpecies(base)).toEqual([]);
  });
  it("is excluded or rejected in production because its assets are dev-only", () => {
    expect(rules(validateSpecies({ ...base, production: true }))).toContain("dev-only-asset");
  });
});

describe("validation rules (each must fail on a broken fixture)", () => {
  const cases: [string, (i: ValidationInput) => void][] = [
    ["duplicate-id", (i) => i.species.structures.push(structuredClone(i.species.structures[0]!))],
    ["unknown-parent", (i) => (struct(i, "fx.frame.core").parents[0]!.parent = asId("fx.nope"))],
    [
      "unknown-grouping",
      (i) => (struct(i, "fx.frame.core").parents[0]!.grouping = asId("by-nothing")),
    ],
    [
      "parent-not-group",
      (i) => (struct(i, "fx.shell.dome").parents[0]!.parent = asId("fx.frame.core")),
    ],
    [
      "cycle",
      (i) =>
        struct(i, "fx.sys.frame").parents.push({
          grouping: asId("by-system"),
          parent: asId("fx.frame.leg"),
        }),
    ],
    ["unknown-system", (i) => (struct(i, "fx.frame.core").systems = [asId("fx-nothing")])],
    [
      "unknown-label-group",
      (i) =>
        ((i.species.manifest as Mutable<typeof i.species.manifest>).labelGroups = [
          { node: asId("fx.nothing") },
        ]),
    ],
    [
      "unknown-system",
      (i) =>
        ((
          i.species.manifest.systems[0] as Mutable<(typeof i.species.manifest.systems)[0]>
        ).context = [asId("fx-nothing")]),
    ],
    ["unknown-source", (i) => (struct(i, "fx.frame.core").sources = [asId("not-a-source")])],
    ["unknown-material", (i) => (struct(i, "fx.frame.core").material = asId("fx-gold"))],
    [
      "unknown-material",
      (i) =>
        ((
          i.species.manifest.materialPresets[0] as Mutable<
            (typeof i.species.manifest.materialPresets)[0]
          >
        ).naturalPreset = asId("fx-gold")),
    ],
    ["unknown-depth-layer", (i) => (struct(i, "fx.frame.core").depthLayer = "middle")],
    ["unknown-pair", (i) => (struct(i, "fx.frame.leg.l").pairedWith = asId("fx.frame.leg.x"))],
    [
      "asymmetric-pair",
      (i) => delete (struct(i, "fx.frame.leg.r") as Mutable<Structure>).pairedWith,
    ],
    ["missing-description", (i) => (struct(i, "fx.frame.core").contentRef = "fx.frame.core")],
    [
      "unknown-region-host",
      (i) =>
        ((struct(i, "fx.frame.core") as Mutable<Structure>).region = {
          of: [asId("fx.ghost")],
          center: [0, 0, 0],
          radius: 0.1,
        }),
    ],
    [
      "region-host-without-mesh",
      (i) =>
        ((struct(i, "fx.frame.core") as Mutable<Structure>).region = {
          of: [asId("fx.sys.frame")],
          center: [0, 0, 0],
          radius: 0.1,
        }),
    ],
    ["orphan-description", (i) => (i.species.descriptions[0]!.structureId = "fx.ghost")],
    ["unknown-relation-end", (i) => (i.species.relations[0]!.to = asId("fx.ghost"))],
    ["unknown-relation-type", (i) => (i.species.relations[0]!.type = asId("touches"))],
    ["unknown-root", (i) => (i.species.manifest.systems[0]!.rootNode = asId("fx.ghost"))],
    [
      "unknown-also-shows",
      (i) =>
        ((
          i.species.manifest.systems[0] as Mutable<(typeof i.species.manifest.systems)[0]>
        ).alsoShows = [asId("fx.ghost")]),
    ],
    [
      "unknown-hidden-node",
      (i) =>
        ((
          i.species.manifest.systems[0] as Mutable<(typeof i.species.manifest.systems)[0]>
        ).defaultHiddenNodes = [asId("fx.ghost")]),
    ],
    [
      "unknown-body-region",
      (i) =>
        ((i.species.manifest as Mutable<typeof i.species.manifest>).bodyRegions = {
          regions: [{ id: "trunk", name: { en: "Trunk" }, paired: false }],
          fromGroups: [{ region: "trunk", nodes: [asId("fx.ghost")] }],
          bones: [{ region: "trunk", pattern: "." }],
          follow: [],
          spanShare: 0.6,
          overrides: [],
        }),
    ],
    [
      "unknown-cut-leave-out",
      (i) =>
        ((i.species.manifest as Mutable<typeof i.species.manifest>).cutLeaveOut = [
          { id: asId("fx.ghost"), reason: "test" },
        ]),
    ],
    [
      "unknown-skin-cover",
      (i) =>
        ((i.species.manifest as Mutable<typeof i.species.manifest>).skinCover = {
          cover: [asId("fx.ghost")],
          regions: ["nowhere"],
          keep: [],
          reason: "test",
        }),
    ],
    [
      "unknown-display-hidden",
      (i) =>
        ((i.species.manifest as Mutable<typeof i.species.manifest>).displayHidden = [
          { id: asId("fx.ghost"), shownWhen: [asId("fx.ghost")], reason: "test" },
        ]),
    ],
    [
      "unknown-preset-system",
      (i) =>
        ((i.species.manifest as Mutable<typeof i.species.manifest>).presets = [
          {
            id: "p",
            label: { en: "P" },
            systems: [{ system: asId("ghost-system"), visible: true, opacity: 1 }],
          },
        ] as unknown as typeof i.species.manifest.presets),
    ],
    [
      "unknown-preset-node",
      (i) =>
        ((i.species.manifest as Mutable<typeof i.species.manifest>).presets = [
          {
            id: "p",
            label: { en: "P" },
            systems: [],
            nodes: [{ node: asId("fx.ghost"), visible: true }],
          },
        ] as unknown as typeof i.species.manifest.presets),
    ],
    ["unknown-view", (i) => (i.species.manifest.defaultView = asId("front"))],
    ["duplicate-shortcut", (i) => (i.species.manifest.views[1]!.shortcut = "1")],
    ["bad-view", (i) => (i.species.manifest.views[0]!.up = [0, 0, -1])],
    ["default-grouping", (i) => (i.species.manifest.groupings[1]!.default = true)],
    ["missing-mesh-manifest", (i) => (i.meshManifest = null)],
    ["mesh-species", (i) => (i.meshManifest!.speciesId = asId("other-species"))],
    ["unknown-chunk", (i) => (i.meshManifest!.chunks[0]!.chunkId = asId("fx.extra"))],
    ["missing-chunk", (i) => i.meshManifest!.chunks.pop()],
    ["present-without-mesh", (i) => (i.meshManifest!.chunks[0]!.structures = [])],
    [
      "duplicate-mesh",
      (i) =>
        i.meshManifest!.chunks[1]!.structures.push(
          structuredClone(i.meshManifest!.chunks[0]!.structures[0]!),
        ),
    ],
    [
      "mesh-without-structure",
      (i) => (i.meshManifest!.chunks[0]!.structures[0]!.structureId = asId("fx.ghost")),
    ],
    [
      "unregistered-asset",
      (i) => (i.meshManifest!.chunks[0]!.sourceAssets = [asId("random-download")]),
    ],
    ["dev-only-asset", (i) => (i.production = true)],
    [
      "unapproved-asset",
      (i) => {
        i.production = true;
        const a = i.registry[0] as Mutable<RegistryAsset>;
        a.devOnly = false;
        a.status = "evaluation";
      },
    ],
  ];

  it.each(cases)("%s", (rule, mutate) => {
    expect(rules(broken(mutate))).toContain(rule);
  });
});

describe("schema-level failures surface as load issues", () => {
  it("rejects description files without front matter", () => {
    const issues: Issue[] = [];
    expect(parseDescription("No front matter", "x.md", issues)).toBeNull();
    expect(rules(issues)).toContain("description-front-matter");
  });
  it("returns null for a missing mesh manifest", async () => {
    expect(await loadMeshManifest("/nonexistent/mesh-manifest.json", [])).toBeNull();
  });
});

describe("compile", () => {
  it("builds the default grouping with roots in manifest system order", () => {
    const g = buildGroupings(base.species);
    expect(g["by-system"]!.roots).toEqual(["fx.sys.frame", "fx.sys.shell", "fx.sys.signal"]);
    expect(g["by-system"]!.children["fx.sys.frame"]).toEqual([
      "fx.frame.core",
      "fx.frame.leg",
      "fx.shared.bridge",
    ]);
    // A DAG: the bridge appears under two systems.
    expect(g["by-system"]!.children["fx.sys.signal"]).toContain("fx.shared.bridge");
    expect(g["by-part"]!.roots).toEqual(["fx.part.body", "fx.part.legs"]);
  });
  it("expands symmetric relations both ways, not asymmetric ones", () => {
    const r = expandRelations(base.species).map((x) => `${x.from} ${x.type} ${x.to}`);
    expect(r).toContain("fx.shared.bridge linked_to fx.frame.core");
    expect(r).not.toContain("fx.signal.node feeds fx.shared.bridge");
  });
  it("builds a search index that includes Latin names", () => {
    const json = buildSearchIndex(base.species);
    expect(json).toContain("nodus");
  });
});
