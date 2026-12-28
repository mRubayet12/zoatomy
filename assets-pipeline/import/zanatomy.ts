/**
 * Turns a Z-Anatomy system export (export_system.py JSON) into catalog structures, relations, stable
 * IDs and a chunk plan. Pure functions, no I/O, unit-tested.
 *
 * Everything anatomical comes from the source: names and hierarchy from Z-Anatomy, Latin names and TA2
 * codes from Z-Anatomy's TA2.csv (exact English matches only). Nothing is invented: unmatched
 * structures get no Latin name, and laterality is only set when the source or geometry shows it.
 */

export interface SourceObject {
  name: string;
  sourceType: string;
  parents: { name: string; type: string }[];
  tris: number;
  nonManifoldEdges: number;
  /** Source material names per mesh part (export_system.py). */
  materials?: string[];
  bounds: { min: number[]; max: number[] };
}

export interface Ta2Entry {
  id: string;
  english: string;
  latin: string;
}

export interface ImportConfig {
  speciesPrefix: string; // "hs"
  systemId: string; // "skeletal"
  rootGroup: string; // "Skeletal system.g"
  /** Display name of the system root group, when the source label doesn't name the system. */
  rootName?: string;
  /**
   * The root group is an ordinary group hung under this existing structure ID (e.g. the source's
   * "Joints of vertebral column" under the skeletal system), not the system root itself.
   */
  rootParent?: string;
  /**
   * Keep only these source group labels (plus the root) in each mesh's chain; other groups are
   * dropped and their meshes move up. Used when the source grouping no longer fits (fused skin).
   */
  keepGroups?: string[];
  /**
   * Several imports from one source collection (e.g. the joints collection: cartilage parts with the
   * skeleton, ligaments and capsules as their own systems) each build their own copy of the source
   * groups. This namespace keeps their group IDs apart (`hs.<namespace>.<group>`, ID-map keys
   * `<namespace>|group:<label>`).
   */
  groupIdNamespace?: string;
  /** Further top-level groups of the same collection, placed under the system root (e.g. "Fasciae.g"). */
  extraRoots?: string[];
  /**
   * Category (ID namespace) and material preset from the mesh's primary source material (its first
   * material that isn't a part material such as "Tendon"). First match wins; a rule without
   * `material` is the default. Without rules, the skeletal name rules (categoryOf) apply.
   */
  categoryRules?: {
    material?: string | undefined;
    /** Regex on the primary material, e.g. "^Nerve" for Nerve-1…Nerve-8. */
    materialPattern?: string | undefined;
    category: string;
    preset: string;
  }[];
  /** Whole source groups left out, with the reason (e.g. licence), like `exclude` for names. */
  excludeGroups?: { group: string; reason: string }[];
  /**
   * The exported collection is wider than the system (e.g. "8: Visceral systems", where Z-Anatomy
   * files some respiratory objects under other collections): keep only objects under `rootGroup`
   * or an extra root, and skip the rest quietly (they belong to other systems).
   */
  onlyUnderRoot?: boolean;
  /** Objects outside the root group, hung under an existing structure ID (e.g. another source's). */
  adopt?: { name: string; parent: string }[];
  /**
   * Named regions: parts of one or more meshes with no mesh of their own (e.g. colic flexures).
   * `of` are source object names; centre and radius are measured from the meshes by the caller.
   */
  regions?: {
    name: string;
    of: string[];
    center: [number, number, number];
    radius: number;
    synonyms?: string[];
  }[];
  /** Presets by object name (regex), applied after the material rules. */
  presetByName?: { pattern: string; preset: string }[];
  /** FMA IDs by export name (from a cited source). */
  externalIds?: { name: string; fma: string }[];
  /** Short caveats attached to source objects or regions (by name), each with its sources. */
  notes?: { name: string; text: string; sources: string[] }[];
  /**
   * Further systems for objects matching a pattern (and their left/right pair group), so a shared
   * structure belongs to several systems instead of being duplicated (e.g. the pancreas).
   */
  alsoSystems?: { pattern: string; systems: string[] }[];
  /** Extra synonyms for objects (by export name); the source joins the structure's sources. */
  synonyms?: { name: string; add: string[]; source: string }[];
  /**
   * Display names corrected after the TA2 lookup: every matching rule, in order, rewrites the
   * English name, and the original name becomes a search synonym. `latin` gives the TA2 term
   * (an individual term, public domain) where the lookup found none. No TA2 codes are written
   * (owner review 9: the published build carries none).
   */
  displayNames?: {
    pattern: string;
    replace: string;
    source: string;
    latin?: string | undefined;
    /**
     * Where TA2 has only a generic term (e.g. "Vertebra cervicalis" for every cervical vertebra),
     * the Latin name gets this qualifier in brackets (a replacement on the name, e.g. "C$1"), so
     * it still says which one. The qualifier is the source's own number, not a TA2 term.
     */
    latinQualifier?: string | undefined;
    /** Use `latin` even when the lookup found one (a more specific TA2 term exists, e.g. C7). */
    replaceLatin?: boolean | undefined;
  }[];
  /** Source materials of mesh parts that get their own preset (e.g. Tendon → tendon). */
  partPresets?: Record<string, string>;
  /**
   * Short tree labels for wordy group names: regex → replacement on the group's English name. The
   * result must be a part of the full name (it only drops words), so nothing new is said.
   */
  shortLabels?: { pattern: string; replace: string }[];
  /** Depth layer from the nearest matching source group (regex on the label); else `depthLayer`. */
  depthLayers?: { group: string; layer: string }[];
  chunks: Record<string, string[]>; // chunkId → group labels ("*" = everything else)
  exclude: { pattern: string; reason: string }[];
  depthLayer?: string;
  sources: { names: string; ta2: string };
}

/** Persistent map from source keys to structure IDs. IDs never change once assigned (§7.4). */
export type IdMap = Record<string, string>;

export interface CatalogStructure {
  id: string;
  kind: "structure" | "group" | "region";
  names: {
    preferred: { en: string };
    short?: { en: string };
    latin?: string;
    synonyms?: { en: string }[];
  };
  externalIds?: { ta2?: string; fma?: string };
  systems: string[];
  laterality?: "left" | "right" | "midline" | "bilateral";
  pairedWith?: string;
  depthLayer?: string;
  material?: string;
  meshStatus: "present" | "none";
  parents: { grouping: string; parent: string; order?: number }[];
  region?: { of: string[]; center: [number, number, number]; radius: number };
  notes?: { text: { en: string }; sources: string[] }[];
  sources: string[];
  reviewStatus: "draft";
}

export interface ImportResult {
  structures: CatalogStructure[];
  relations: { from: string; type: string; to: string; sources: string[] }[];
  chunks: Record<string, { sourceName: string; id: string }[]>;
  idMap: IdMap;
  excluded: { name: string; reason: string }[];
  stats: {
    meshes: number;
    groups: number;
    pairGroups: number;
    ta2Matched: number;
    ta2Unmatched: string[];
  };
}

const GROUP_SUFFIX = /\.g$/;
const isGroupLabel = (p: { name: string }) => GROUP_SUFFIX.test(p.name);
export const groupName = (label: string) => label.replace(GROUP_SUFFIX, "");

export function parseSide(name: string): { base: string; side?: "left" | "right" } {
  const m = /^(.*)\.(l|r)$/.exec(name);
  if (!m) return { base: name };
  return { base: m[1]!, side: m[2] === "l" ? "left" : "right" };
}

/**
 * Brackets around a whole name are dropped, brackets inside a name stay (owner review 12):
 * "(Accessory parotid gland) (left)" → "Accessory parotid gland (left)". Z-Anatomy's names and
 * its TA2.csv bracket some terms whole; neither says what the brackets mean.
 */
export function unwrapWholeName(name: string): string {
  const m = /^(.*?)((?: \((?:left|right)\))?)$/.exec(name);
  const base = m?.[1] ?? name;
  const side = m?.[2] ?? "";
  if (!base.startsWith("(") || !base.endsWith(")")) return name;
  let depth = 0;
  for (let i = 0; i < base.length; i++) {
    if (base[i] === "(") depth++;
    else if (base[i] === ")" && --depth === 0 && i < base.length - 1) return name;
  }
  return base.slice(1, -1) + side;
}

export function slug(s: string): string {
  return s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export type Category = string;

/** Material category from the source name and group chain (used for presets and ID namespaces). */
export function categoryOf(base: string, groupChain: readonly string[]): Category {
  if (/^sinus\b/i.test(base)) return "sinus";
  if (/cartilage/i.test(base) || groupChain.some((g) => /cartilages\.g$/i.test(g)))
    return "cartilage";
  if (groupChain.some((g) => /teeth\.g$/i.test(g))) return "tooth";
  return "bone";
}

/** Proposed readable ID (D-08). Only used when the source key has no ID yet. */
export function proposeId(
  prefix: string,
  category: Category,
  base: string,
  side?: "left" | "right",
): string {
  let core = base;
  if (category === "bone") core = core.replace(/\s+bone$/i, "");
  if (category === "cartilage") core = core.replace(/\s+cartilage$/i, "");
  if (category === "sinus") core = core.replace(/^sinus of\s+/i, "");
  if (category === "muscle") core = core.replace(/\s+muscle$/i, "");
  if (category === "artery") core = core.replace(/\s+artery$/i, "");
  if (category === "vein") core = core.replace(/\s+vein$/i, "");
  if (category === "nerve") core = core.replace(/\s+nerve$/i, "");
  if (!slug(core)) throw new Error(`Source name "${base}" gives an empty ID; exclude or rename it`);
  const sideSuffix = side ? (side === "left" ? ".l" : ".r") : "";
  // A structure named after its own category (e.g. "Skin") gets the short form "hs.skin".
  if (slug(core) === category && !side) return `${prefix}.${category}`;
  return `${prefix}.${category}.${slug(core)}${sideSuffix}`;
}

/** The mesh's primary source material: the first one that isn't a part material (e.g. Tendon). */
export function primaryMaterial(
  materials: readonly string[] | undefined,
  partMaterials: readonly string[],
): string | undefined {
  const list = materials ?? [];
  return list.find((m) => !partMaterials.includes(m)) ?? list[0];
}

/** Category and preset for a mesh from the config's rules (see ImportConfig.categoryRules). */
export function classify(
  base: string,
  chain: readonly string[],
  materials: readonly string[] | undefined,
  config: Pick<ImportConfig, "categoryRules" | "partPresets">,
): { category: Category; preset: string } {
  if (!config.categoryRules?.length) {
    const c = categoryOf(base, chain);
    return { category: c, preset: c };
  }
  const primary = primaryMaterial(materials, Object.keys(config.partPresets ?? {}));
  const rule =
    config.categoryRules.find(
      (r) =>
        (r.material !== undefined && r.material === primary) ||
        (r.materialPattern !== undefined &&
          primary !== undefined &&
          new RegExp(r.materialPattern).test(primary)),
    ) ??
    config.categoryRules.find((r) => r.material === undefined && r.materialPattern === undefined);
  if (!rule) throw new Error(`No category rule for "${base}" (material ${primary ?? "none"})`);
  return { category: rule.category, preset: rule.preset };
}

/** Depth layer from the nearest source group matching a rule (chain is nearest first). */
export function depthLayerOf(
  chain: readonly string[],
  config: Pick<ImportConfig, "depthLayers" | "depthLayer">,
): string | undefined {
  for (const label of chain) {
    const rule = config.depthLayers?.find((r) => new RegExp(r.group).test(label));
    if (rule) return rule.layer;
  }
  return config.depthLayer;
}

/** Short tree label for a group name, or undefined (see ImportConfig.shortLabels). */
export function shortLabel(
  name: string,
  rules: readonly { pattern: string; replace: string }[] | undefined,
): string | undefined {
  for (const r of rules ?? []) {
    const rx = new RegExp(r.pattern);
    if (!rx.test(name)) continue;
    const raw = name.replace(rx, r.replace).trim();
    const short = raw.charAt(0).toUpperCase() + raw.slice(1);
    if (!name.toLowerCase().includes(short.toLowerCase()))
      throw new Error(`Short label "${short}" is not part of "${name}"`);
    return short === name ? undefined : short;
  }
  return undefined;
}

/** Parses Z-Anatomy's TA2.csv (each line one quoted "TA2ID;English;Latin;…" record). */
/**
 * TA2 terms by lower-case English name. Rows with a plain numeric ID are TA2 entries. Rows like
 * "906*12;Upper lateral incisor" are Z-Anatomy's own expansions of a TA2 entry (906, "Incisor
 * tooth"): a name found only there maps to that official parent entry, so the structure gets the
 * TA2 code and Latin name that do exist (owner review 2026-12-24), never the expansion's own Latin.
 */
/**
 * The last row of Z-Anatomy's TA2.csv that is a TA2 entry. TA2 ends with the breast (7111–7112,
 * accessory nipple and breast); from 7113 on, the file holds Z-Anatomy's own rows: its collection
 * names ("1: Skeletal system", 7114), one row per disc level (7154–7176) and per nucleus, "Scalp"
 * with the Latin "Calva" (7113), and others. Those are not TA2 terms, so they are not used as TA2
 * codes or Latin names (owner review 7, 2026-12-25).
 */
export const TA2_LAST_OFFICIAL_ID = 7112;

export function parseTa2(
  text: string,
  lastOfficialId = TA2_LAST_OFFICIAL_ID,
): Map<string, Ta2Entry> {
  const out = new Map<string, Ta2Entry>();
  const byId = new Map<string, Ta2Entry>();
  const expansions: [string, string][] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw
      .replace(/^\uFEFF/, "")
      .trim()
      .replace(/^"|"$/g, "");
    const [id, english, latin] = line.split(";");
    if (!id || !english) continue;
    const key = english.trim().toLowerCase();
    const exp = /^(\d+)\*\w+$/.exec(id);
    if (exp) {
      expansions.push([key, exp[1]!]);
      continue;
    }
    if (!/^\d+$/.test(id) || Number(id) > lastOfficialId) continue;
    const entry = { id, english: english.trim(), latin: (latin ?? "").trim() };
    byId.set(id, entry);
    if (!out.has(key)) out.set(key, entry);
  }
  for (const [key, parent] of expansions) {
    const entry = byId.get(parent);
    if (entry && !out.has(key)) out.set(key, entry);
  }
  return out;
}

class IdAllocator {
  private used: Map<string, string>; // id → source key
  constructor(private map: IdMap) {
    this.used = new Map(Object.entries(map).map(([k, v]) => [v, k]));
  }
  get(key: string, proposed: string): string {
    const existing = this.map[key];
    if (existing) return existing;
    let id = proposed;
    for (let n = 2; this.used.has(id); n++) id = `${proposed}-${n}`;
    this.map[key] = id;
    this.used.set(id, key);
    return id;
  }
}

export function importSystem(
  objects: readonly SourceObject[],
  ta2: ReadonlyMap<string, Ta2Entry>,
  config: ImportConfig,
  previousIds: IdMap,
): ImportResult {
  const idMap: IdMap = { ...previousIds };
  const ids = new IdAllocator(idMap);
  const excludeRx = config.exclude.map((e) => ({ rx: new RegExp(e.pattern), reason: e.reason }));
  const excluded: ImportResult["excluded"] = [];
  const roots = [config.rootGroup, ...(config.extraRoots ?? [])];
  const adopted = new Map((config.adopt ?? []).map((a) => [a.name, a.parent]));
  const kept = objects.filter((o) => {
    if (
      config.onlyUnderRoot &&
      !adopted.has(o.name) &&
      !o.parents.some((p) => roots.includes(p.name))
    )
      return false;
    const group = config.excludeGroups?.find((g) => o.parents.some((p) => p.name === g.group));
    const hit = group ?? excludeRx.find((e) => e.rx.test(o.name));
    if (hit) excluded.push({ name: o.name, reason: hit.reason });
    return !hit;
  });

  const system = config.systemId;
  const grouping = "by-system";
  const ta2Unmatched: string[] = [];
  const lookup = (en: string) => {
    const t = ta2.get(en.toLowerCase());
    if (!t) ta2Unmatched.push(en);
    return t;
  };
  const named = (en: string, withTa2 = true) => {
    const t = withTa2 ? lookup(en) : undefined;
    return {
      names: { preferred: { en }, ...(t?.latin ? { latin: t.latin } : {}) },
      ...(t ? { externalIds: { ta2: t.id } } : {}),
      sources: t ? [config.sources.names, config.sources.ta2] : [config.sources.names],
      // No order from TA2 numbers (owner review 9): the content build orders siblings by region.
      order: undefined as number | undefined,
    };
  };

  // --- Groups from the ".g" label chain --------------------------------------------------
  const groupIds = new Map<string, string>(); // label → id
  const groupParent = new Map<string, string | undefined>();
  const groupId = (label: string) => {
    let id = groupIds.get(label);
    if (!id) {
      const ns = config.groupIdNamespace;
      const proposed =
        label === config.rootGroup && !config.rootParent
          ? `${config.speciesPrefix}.sys.${system}`
          : `${config.speciesPrefix}.${ns ?? "group"}.${slug(groupName(label))}`;
      id = ids.get(ns ? `${ns}|group:${label}` : `group:${label}`, proposed);
      groupIds.set(label, id);
    }
    return id;
  };
  const chains = new Map<string, string[]>(); // object → group labels, nearest first
  const extraRoots = config.extraRoots ?? [];
  for (const o of kept) {
    if (adopted.has(o.name)) {
      chains.set(o.name, []);
      continue;
    }
    const all = o.parents.filter(isGroupLabel).map((p) => p.name);
    // Groups above the system's root (e.g. "Visceral systems.g" over "Respiratory system.g") are
    // outside the system: cut the chain at the root or at an extra root.
    const cut = all.findIndex((l) => l === config.rootGroup || extraRoots.includes(l));
    const labels = (cut >= 0 ? all.slice(0, cut + 1) : all).filter(
      (l, i, all) => !config.keepGroups || i === all.length - 1 || config.keepGroups.includes(l),
    );
    const top = labels[labels.length - 1];
    // Extra roots hang under the system root, so the system has one tree.
    if (top !== undefined && extraRoots.includes(top)) labels.push(config.rootGroup);
    if (labels[labels.length - 1] !== config.rootGroup) {
      throw new Error(`"${o.name}" is not under root group "${config.rootGroup}"`);
    }
    chains.set(o.name, labels);
    labels.forEach((l, i) => {
      groupId(l);
      if (!groupParent.has(l)) groupParent.set(l, labels[i + 1]);
    });
  }

  const structures: CatalogStructure[] = [];
  for (const [label, parentLabel] of groupParent) {
    const isRoot = label === config.rootGroup;
    const n = named(isRoot && config.rootName ? config.rootName : groupName(label));
    const short = shortLabel(groupName(label), config.shortLabels);
    structures.push({
      id: groupIds.get(label)!,
      kind: "group",
      names: { ...n.names, ...(short ? { short: { en: short } } : {}) },
      ...(n.externalIds ? { externalIds: n.externalIds } : {}),
      systems: [system],
      meshStatus: "none",
      parents: parentLabel
        ? [{ grouping, parent: groupIds.get(parentLabel)!, ...(n.order ? { order: n.order } : {}) }]
        : isRoot && config.rootParent
          ? [{ grouping, parent: config.rootParent, ...(n.order ? { order: n.order } : {}) }]
          : [],
      sources: n.sources,
      reviewStatus: "draft",
    });
  }

  // --- Meshes, pair groups (FR-NAV-06), part_of relations ---------------------------------
  const objectIds = new Map<string, string>();
  const info = kept.map((o) => {
    const { base, side } = parseSide(o.name);
    const chain = chains.get(o.name)!;
    const classified = classify(base, chain, o.materials, config);
    const category = classified.category;
    // A name rule can give one object its own look (e.g. the lens among the clear eye media).
    const preset =
      config.presetByName?.find((r) => new RegExp(r.pattern).test(o.name))?.preset ??
      classified.preset;
    const id = ids.get(`object:${o.name}`, proposeId(config.speciesPrefix, category, base, side));
    objectIds.set(o.name, id);
    return { o, base, side, chain, category, preset, id };
  });

  const bySideKey = new Map<string, typeof info>();
  for (const i of info) {
    if (!i.side) continue;
    const key = `${i.base}|${i.chain[0]}`;
    bySideKey.set(key, [...(bySideKey.get(key) ?? []), i]);
  }
  const pairGroupOf = new Map<string, string>(); // object name → pair group id
  let pairGroups = 0;
  for (const [key, members] of bySideKey) {
    const sides = new Set(members.map((m) => m.side));
    if (members.length !== 2 || sides.size !== 2) continue;
    const [base, label] = key.split("|") as [string, string];
    const pid = ids.get(
      `pair:${base}|${label}`,
      proposeId(config.speciesPrefix, members[0]!.category, base),
    );
    const n = named(base);
    structures.push({
      id: pid,
      kind: "group",
      names: n.names,
      ...(n.externalIds ? { externalIds: n.externalIds } : {}),
      systems: [system],
      laterality: "bilateral",
      meshStatus: "none",
      parents: [{ grouping, parent: groupIds.get(label)!, ...(n.order ? { order: n.order } : {}) }],
      sources: n.sources,
      reviewStatus: "draft",
    });
    pairGroups++;
    for (const m of members) pairGroupOf.set(m.o.name, pid);
  }

  const relations: ImportResult["relations"] = [];
  for (const i of info) {
    const n = named(i.base);
    const display = i.side ? `${i.base} (${i.side})` : i.base;
    const other = i.side
      ? info.find(
          (x) => x.base === i.base && x.chain[0] === i.chain[0] && x.side && x.side !== i.side,
        )
      : undefined;
    const straddles = i.o.bounds.min[0]! < -0.001 && i.o.bounds.max[0]! > 0.001;
    const laterality = i.side ?? (straddles ? "midline" : undefined);
    const parent = adopted.get(i.o.name) ?? pairGroupOf.get(i.o.name) ?? groupIds.get(i.chain[0]!)!;
    structures.push({
      id: i.id,
      kind: "structure",
      names: { ...n.names, preferred: { en: display } },
      ...(n.externalIds ? { externalIds: n.externalIds } : {}),
      systems: [system],
      ...(laterality ? { laterality } : {}),
      ...(other && pairGroupOf.has(i.o.name) ? { pairedWith: other.id } : {}),
      ...(depthLayerOf(i.chain, config) ? { depthLayer: depthLayerOf(i.chain, config)! } : {}),
      material: i.preset,
      meshStatus: "present",
      parents: [
        {
          grouping,
          parent,
          ...(n.order && !i.side
            ? { order: n.order }
            : i.side
              ? { order: i.side === "left" ? 1 : 2 }
              : {}),
        },
      ],
      sources: n.sources,
      reviewStatus: "draft",
    });
    // A mesh parented to another mesh in the source is "part of" it.
    const meshParent = i.o.parents.find((p) => !isGroupLabel(p));
    if (meshParent && objectIds.has(meshParent.name)) {
      relations.push({
        from: i.id,
        type: "part_of",
        to: objectIds.get(meshParent.name)!,
        sources: [config.sources.names],
      });
    }
  }

  // --- Named regions and notes -----------------------------------------------------------
  const regionIds = new Map<string, string>();
  for (const r of config.regions ?? []) {
    const hosts = r.of.map((h) => {
      const id = objectIds.get(h);
      if (!id) throw new Error(`Region "${r.name}": "${h}" is not an imported mesh`);
      return { id, info: info.find((x) => x.o.name === h)! };
    });
    const first = hosts[0]!.info;
    const id = ids.get(`region:${r.name}`, proposeId(config.speciesPrefix, first.category, r.name));
    regionIds.set(r.name, id);
    const n = named(r.name);
    structures.push({
      id,
      kind: "region",
      names: {
        ...n.names,
        ...(r.synonyms?.length ? { synonyms: r.synonyms.map((en) => ({ en })) } : {}),
      },
      ...(n.externalIds ? { externalIds: n.externalIds } : {}),
      systems: [system],
      ...(depthLayerOf(first.chain, config)
        ? { depthLayer: depthLayerOf(first.chain, config)! }
        : {}),
      meshStatus: "none",
      parents: [
        {
          grouping,
          parent: groupIds.get(first.chain[0]!)!,
          ...(n.order ? { order: n.order } : {}),
        },
      ],
      region: { of: hosts.map((h) => h.id), center: r.center, radius: r.radius },
      sources: n.sources,
      reviewStatus: "draft",
    });
  }
  for (const x of config.externalIds ?? []) {
    const s = structures.find((st) => st.id === objectIds.get(x.name));
    if (!s) throw new Error(`External ID for unknown object "${x.name}"`);
    s.externalIds = { ...s.externalIds, fma: x.fma };
  }
  for (const a of config.alsoSystems ?? []) {
    const re = new RegExp(a.pattern);
    const hits = [...objectIds].filter(([name]) => re.test(name)).map(([, id]) => id);
    if (!hits.length) throw new Error(`alsoSystems: nothing matches "${a.pattern}"`);
    const leaves = structures.filter((x) => hits.includes(x.id));
    const pairGroups = structures.filter(
      (x) =>
        x.kind === "group" &&
        leaves.some(
          (l) => l.names.preferred.en.replace(/ \((left|right)\)$/, "") === x.names.preferred.en,
        ),
    );
    for (const s of [...leaves, ...pairGroups])
      s.systems = [...s.systems, ...a.systems.filter((sys) => !s.systems.includes(sys))];
  }
  for (const syn of config.synonyms ?? []) {
    const ids = [
      objectIds.get(syn.name),
      objectIds.get(`${syn.name}.l`),
      objectIds.get(`${syn.name}.r`),
    ];
    // The object, its left/right copies and their pair group (named like the object).
    const targets = structures.filter(
      (x) => ids.includes(x.id) || x.names.preferred.en === syn.name,
    );
    if (!targets.length) throw new Error(`Synonym for unknown object "${syn.name}"`);
    for (const s of targets) {
      const side = s.laterality === "left" ? " (left)" : s.laterality === "right" ? " (right)" : "";
      s.names.synonyms = [...(s.names.synonyms ?? []), ...syn.add.map((en) => ({ en: en + side }))];
      if (!s.sources.includes(syn.source)) s.sources = [...s.sources, syn.source];
    }
  }
  const renames = (config.displayNames ?? []).map((r) => ({ ...r, rx: new RegExp(r.pattern) }));
  for (const s of renames.length ? structures : []) {
    const old = s.names.preferred.en;
    let name = old;
    for (const rule of renames) {
      if (!rule.rx.test(name)) continue;
      const qualifier = rule.latinQualifier ? name.replace(rule.rx, rule.latinQualifier) : "";
      name = name.replace(rule.rx, rule.replace);
      if (!s.sources.includes(rule.source)) s.sources = [...s.sources, rule.source];
      if (rule.latin && (!s.names.latin || rule.replaceLatin)) s.names.latin = rule.latin;
      if (qualifier && s.names.latin && !s.names.latin.endsWith(`(${qualifier})`))
        s.names.latin = `${s.names.latin} (${qualifier})`;
    }
    if (name === old) continue;
    s.names.preferred = { en: name };
    s.names.synonyms = [...(s.names.synonyms ?? []), { en: old }];
  }
  for (const note of config.notes ?? []) {
    const id = objectIds.get(note.name) ?? regionIds.get(note.name);
    // A group by its source name ("Lymphoid organs.g"), e.g. for a note on the whole system.
    const s =
      structures.find((x) => x.id === id) ??
      (note.name.endsWith(".g")
        ? structures.find(
            (x) => x.kind === "group" && x.names.preferred.en === note.name.slice(0, -2),
          )
        : undefined);
    if (!s) throw new Error(`Note for unknown object or region "${note.name}"`);
    s.notes = [...(s.notes ?? []), { text: { en: note.text }, sources: note.sources }];
  }

  // --- Chunk plan -------------------------------------------------------------------------
  const chunks: ImportResult["chunks"] = Object.fromEntries(
    Object.keys(config.chunks).map((c) => [c, []]),
  );
  const fallback = Object.entries(config.chunks).find(([, labels]) => labels.includes("*"))?.[0];
  for (const i of info) {
    const chunk =
      Object.entries(config.chunks).find(([, labels]) =>
        labels.some((l) => i.chain.includes(l)),
      )?.[0] ?? fallback;
    if (!chunk) throw new Error(`No chunk for "${i.o.name}"`);
    chunks[chunk]!.push({ sourceName: i.o.name, id: i.id });
  }

  for (const s of structures) {
    s.names.preferred.en = unwrapWholeName(s.names.preferred.en);
    if (s.names.latin) s.names.latin = unwrapWholeName(s.names.latin);
  }

  // The TA2 lookup's codes are only used during the import (owner review 9): not written.
  const ta2Count = structures.filter((s) => s.externalIds?.ta2 || s.names.latin).length;
  for (const s of structures) {
    if (!s.externalIds?.ta2) continue;
    const { ta2: _code, ...rest } = s.externalIds;
    void _code;
    if (Object.keys(rest).length) s.externalIds = rest;
    else delete s.externalIds;
  }
  return {
    structures,
    relations,
    chunks,
    idMap,
    excluded,
    stats: {
      meshes: info.length,
      groups: groupParent.size,
      pairGroups,
      ta2Matched: ta2Count,
      ta2Unmatched: [...new Set(ta2Unmatched)].sort(),
    },
  };
}
