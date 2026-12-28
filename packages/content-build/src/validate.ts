import type { Structure } from "@zoatomy/anatomy-schema";
import type { Issue, ValidationInput } from "./types.ts";

/**
 * Cross-reference rules from CLAUDE.md §6.2, §6.8 and §7.6. Schema rules are checked while
 * loading. Every rule here has a failing-fixture test in validate.test.ts.
 */
export function validateSpecies(input: ValidationInput): Issue[] {
  const { species, meshManifest, registry, production } = input;
  const { manifest, structures, relations, sources, descriptions } = species;
  const issues: Issue[] = [];
  const add = (rule: string, message: string) => issues.push({ rule, message });

  // --- IDs -----------------------------------------------------------------------------
  const byId = new Map<string, Structure>();
  for (const s of structures) {
    if (byId.has(s.id)) add("duplicate-id", `Duplicate structure ID "${s.id}"`);
    byId.set(s.id, s);
  }
  const systemIds = new Set<string>(manifest.systems.map((s) => s.id));
  const groupingIds = new Set<string>(manifest.groupings.map((g) => g.id));
  const sourceIds = new Set<string>(sources.map((s) => s.id));
  const materialIds = new Set<string>(manifest.materialPresets.map((m) => m.id));
  for (const m of manifest.materialPresets)
    if (m.naturalPreset && !materialIds.has(m.naturalPreset))
      add(
        "unknown-material",
        `Material preset "${m.id}" has an unknown naturalPreset "${m.naturalPreset}"`,
      );
  const depthLayers = new Set(manifest.depthLayers);
  const relationTypes = new Map<string, boolean>(
    manifest.relationTypes.map((r) => [r.id, r.symmetric]),
  );

  // --- Manifest ------------------------------------------------------------------------
  const defaults = manifest.groupings.filter((g) => g.default);
  if (defaults.length !== 1)
    add("default-grouping", `Exactly one grouping must be default (found ${defaults.length})`);
  if (!manifest.views.some((v) => v.id === manifest.defaultView)) {
    add("unknown-view", `defaultView "${manifest.defaultView}" is not in views`);
  }
  const shortcuts = manifest.views.flatMap((v) => (v.shortcut ? [v.shortcut] : []));
  if (new Set(shortcuts).size !== shortcuts.length)
    add("duplicate-shortcut", "Two views share a keyboard shortcut");
  for (const v of manifest.views) {
    const len = Math.hypot(...v.direction);
    const dot = v.direction.reduce((a, d, i) => a + d * v.up[i]!, 0);
    if (len < 1e-6) add("bad-view", `View "${v.id}" has a zero direction`);
    else if (Math.abs(dot) / (len * Math.hypot(...v.up)) > 0.99)
      add("bad-view", `View "${v.id}": up is parallel to direction`);
  }
  for (const sys of manifest.systems) {
    const root = byId.get(sys.rootNode);
    if (!root) add("unknown-root", `System "${sys.id}" rootNode "${sys.rootNode}" does not exist`);
    else if (root.kind !== "group")
      add("unknown-root", `System "${sys.id}" rootNode must be a group`);
    for (const c of sys.context ?? [])
      if (!systemIds.has(c) || c === sys.id)
        add("unknown-system", `System "${sys.id}" context: "${c}" is not another system`);
    for (const id of sys.defaultHiddenNodes ?? [])
      if (!byId.get(id))
        add("unknown-hidden-node", `System "${sys.id}" defaultHiddenNodes: "${id}" does not exist`);
    for (const id of sys.alsoShows ?? []) {
      const s = byId.get(id);
      if (!s) add("unknown-also-shows", `System "${sys.id}" alsoShows: "${id}" does not exist`);
      else if (s.systems.includes(sys.id))
        add("unknown-also-shows", `System "${sys.id}" alsoShows: "${id}" is already in it`);
    }
    for (const { node } of sys.defaultNodeOpacity ?? [])
      if (!byId.get(node))
        add(
          "unknown-hidden-node",
          `System "${sys.id}" defaultNodeOpacity: "${node}" does not exist`,
        );
  }
  if (manifest.bodyRegions) {
    const br = manifest.bodyRegions;
    const regionIds = new Set(br.regions.map((r) => r.id));
    const check = (r: string, where: string) => {
      if (!regionIds.has(r))
        add("unknown-body-region", `bodyRegions ${where}: "${r}" is not a region`);
    };
    for (const r of br.regions) if (r.parent) check(r.parent, `parent of ${r.id}`);
    for (const g of br.fromGroups) {
      check(g.region, "fromGroups");
      for (const n of g.nodes)
        if (!byId.get(n))
          add("unknown-body-region", `bodyRegions fromGroups: "${n}" does not exist`);
    }
    for (const b of br.bones) check(b.region, "bones");
    for (const o of br.overrides ?? [])
      if (!byId.get(o.id))
        add("unknown-body-region", `bodyRegions overrides: "${o.id}" does not exist`);
    if (br.trunk) {
      for (const r of [br.trunk.thorax, br.trunk.abdomen, br.trunk.pelvis]) check(r, "trunk");
      for (const n of [br.trunk.diaphragm, br.trunk.sacrum, br.trunk.symphysis])
        if (!byId.get(n)) add("unknown-body-region", `bodyRegions trunk: "${n}" does not exist`);
    }
  }
  for (const { id } of manifest.cutLeaveOut)
    if (!byId.get(id)) add("unknown-cut-leave-out", `cutLeaveOut: "${id}" does not exist`);
  const sc = manifest.skinCover;
  for (const id of [...(sc?.cover ?? []), ...(sc?.keep ?? [])])
    if (!byId.get(id)) add("unknown-skin-cover", `skinCover: "${id}" does not exist`);
  const regionIds = new Set(manifest.bodyRegions?.regions.map((r) => r.id) ?? []);
  for (const r of sc?.regions ?? [])
    if (!regionIds.has(r)) add("unknown-skin-cover", `skinCover: region "${r}" does not exist`);
  for (const d of manifest.displayHidden)
    for (const id of [d.id, ...d.shownWhen])
      if (!byId.get(id)) add("unknown-display-hidden", `displayHidden: "${id}" does not exist`);
  for (const g of manifest.labelGroups) {
    if (g.node ? !byId.get(g.node) : !g.name || !g.members)
      add(
        "unknown-label-group",
        `Label group ${g.node ?? JSON.stringify(g.name)}: give an existing node, or a name and members`,
      );
  }
  for (const p of manifest.presets) {
    for (const ps of p.systems)
      if (!systemIds.has(ps.system))
        add("unknown-preset-system", `Preset "${p.id}" refers to unknown system "${ps.system}"`);
    for (const pn of p.nodes ?? [])
      if (!byId.get(pn.node))
        add("unknown-preset-node", `Preset "${p.id}" refers to unknown node "${pn.node}"`);
  }
  for (const c of manifest.assetChunks) {
    for (const sys of c.systems) {
      if (!systemIds.has(sys))
        add("unknown-system", `Chunk "${c.id}" refers to unknown system "${sys}"`);
    }
  }

  // --- Structures ----------------------------------------------------------------------
  for (const s of structures) {
    for (const sys of s.systems) {
      if (!systemIds.has(sys)) add("unknown-system", `"${s.id}" refers to unknown system "${sys}"`);
    }
    for (const src of s.sources) {
      if (!sourceIds.has(src)) add("unknown-source", `"${s.id}" cites unknown source "${src}"`);
    }
    if (s.material && !materialIds.has(s.material)) {
      add("unknown-material", `"${s.id}" uses unknown material preset "${s.material}"`);
    }
    if (s.depthLayer && !depthLayers.has(s.depthLayer)) {
      add("unknown-depth-layer", `"${s.id}" uses unknown depth layer "${s.depthLayer}"`);
    }
    for (const p of s.parents) {
      if (!groupingIds.has(p.grouping))
        add("unknown-grouping", `"${s.id}" uses unknown grouping "${p.grouping}"`);
      if (!byId.has(p.parent)) add("unknown-parent", `"${s.id}" has unknown parent "${p.parent}"`);
      else if (byId.get(p.parent)!.kind !== "group")
        add("parent-not-group", `"${s.id}" parent "${p.parent}" is not a group`);
    }
    if (s.pairedWith) {
      const other = byId.get(s.pairedWith);
      if (!other) add("unknown-pair", `"${s.id}" pairedWith unknown "${s.pairedWith}"`);
      else if (other.pairedWith !== s.id)
        add("asymmetric-pair", `"${s.id}" ↔ "${s.pairedWith}" pairing is not mutual`);
    }
    for (const host of s.region?.of ?? []) {
      const h = byId.get(host);
      if (!h) add("unknown-region-host", `Region "${s.id}" is part of unknown "${host}"`);
      else if (h.meshStatus !== "present")
        add("region-host-without-mesh", `Region "${s.id}" is part of "${host}", which has no mesh`);
    }
    for (const n of s.notes ?? [])
      for (const src of n.sources)
        if (!sourceIds.has(src))
          add("unknown-source", `"${s.id}" note cites unknown source "${src}"`);
    if (s.contentRef && !descriptions.some((d) => d.structureId === s.contentRef)) {
      add("missing-description", `"${s.id}" contentRef "${s.contentRef}" has no description file`);
    }
  }

  // Cycles within each grouping (a DAG is allowed; cycles are not).
  for (const g of groupingIds) {
    const parentsOf = new Map<string, string[]>();
    for (const s of structures) {
      parentsOf.set(
        s.id,
        s.parents.filter((p) => p.grouping === g).map((p) => p.parent),
      );
    }
    const state = new Map<string, 1 | 2>(); // 1 = visiting, 2 = done
    const visit = (id: string, trail: string[]): void => {
      const st = state.get(id);
      if (st === 2) return;
      if (st === 1) {
        add("cycle", `Cycle in grouping "${g}": ${[...trail, id].join(" → ")}`);
        return;
      }
      state.set(id, 1);
      for (const p of parentsOf.get(id) ?? []) visit(p, [...trail, id]);
      state.set(id, 2);
    };
    for (const id of parentsOf.keys()) visit(id, []);
  }

  // --- Relations -----------------------------------------------------------------------
  for (const r of relations) {
    const label = `${r.from} -${r.type}→ ${r.to}`;
    if (!byId.has(r.from)) add("unknown-relation-end", `Relation ${label}: unknown "from"`);
    if (!byId.has(r.to)) add("unknown-relation-end", `Relation ${label}: unknown "to"`);
    if (!relationTypes.has(r.type))
      add("unknown-relation-type", `Relation ${label}: unknown type "${r.type}"`);
    for (const src of r.sources) {
      if (!sourceIds.has(src))
        add("unknown-source", `Relation ${label} cites unknown source "${src}"`);
    }
  }

  // --- Descriptions --------------------------------------------------------------------
  for (const d of descriptions) {
    if (!byId.has(d.structureId))
      add("orphan-description", `${d.file}: unknown structure "${d.structureId}"`);
    for (const src of d.sources) {
      if (!sourceIds.has(src)) add("unknown-source", `${d.file} cites unknown source "${src}"`);
    }
  }

  // --- Meshes ↔ catalog (§6.2) ---------------------------------------------------------
  const present = structures.filter((s) => s.meshStatus === "present");
  if (!meshManifest) {
    if (present.length > 0)
      add("missing-mesh-manifest", "Structures have meshes but no pipeline output was found");
  } else {
    if (meshManifest.speciesId !== manifest.id)
      add("mesh-species", "Mesh manifest belongs to another species");
    const meshCount = new Map<string, number>();
    for (const c of meshManifest.chunks) {
      if (!manifest.assetChunks.some((a) => a.id === c.chunkId)) {
        add(
          "unknown-chunk",
          `Built chunk "${c.chunkId}" is not declared in species.yaml assetChunks`,
        );
      }
      for (const e of c.structures)
        meshCount.set(e.structureId, (meshCount.get(e.structureId) ?? 0) + 1);
    }
    for (const a of manifest.assetChunks) {
      if (!meshManifest.chunks.some((c) => c.chunkId === a.id))
        add("missing-chunk", `Chunk "${a.id}" was not built`);
    }
    for (const s of present) {
      const n = meshCount.get(s.id) ?? 0;
      if (n === 0) add("present-without-mesh", `"${s.id}" is marked present but has no mesh`);
      if (n > 1) add("duplicate-mesh", `"${s.id}" has ${n} meshes; expected exactly one`);
    }
    for (const id of meshCount.keys()) {
      const s = byId.get(id);
      if (!s) add("mesh-without-structure", `Mesh "${id}" has no catalog structure`);
      else if (s.meshStatus !== "present")
        add("mesh-without-structure", `Mesh "${id}" exists but structure is "${s.meshStatus}"`);
    }

    // --- Licenses (§6.8, §6.9) ---------------------------------------------------------
    const reg = new Map<string, (typeof registry)[number]>(registry.map((a) => [a.id, a]));
    for (const c of meshManifest.chunks) {
      for (const assetId of c.sourceAssets) {
        const a = reg.get(assetId);
        if (!a)
          add("unregistered-asset", `Chunk "${c.chunkId}" uses unregistered asset "${assetId}"`);
        else if (production && a.devOnly)
          add("dev-only-asset", `Chunk "${c.chunkId}" uses devOnly asset "${assetId}"`);
        else if (production && a.status !== "approved")
          add("unapproved-asset", `Chunk "${c.chunkId}" uses asset "${assetId}" in evaluation`);
      }
    }
  }

  return issues;
}
