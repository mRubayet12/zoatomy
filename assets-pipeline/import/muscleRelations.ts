/**
 * Muscle relations from Z-Anatomy's own data (owner review 10): innervation, origin and insertion.
 * Pure, so it is unit-tested; run-muscle-relations.ts feeds it the Blender export.
 *
 * - Innervation: Z-Anatomy links each muscle into a collection named after its nerve. A muscle in
 *   both a nerve's collection and one of its parent collections (the nerve it branches from, e.g.
 *   "Deep fibular nerve" and "Sciatic nerve") keeps only the most specific nerve. The nerve is the
 *   one on the muscle's side (both sides for a midline muscle).
 * - Origin and insertion: each attachment area is named "<muscle>.o…" or "<muscle>.e…" and parented
 *   to the bone it lies on. Its side is taken from its position (in the source some areas carry the
 *   other side's suffix or hang from the other side's bone). A whole muscle named by an area is used
 *   only where the tree keeps it as one structure; otherwise the area is left out and reported.
 */

export interface RelationsExport {
  nerveCollections: string[];
  nerveParent: Record<string, string>;
  muscles: { name: string; collections: string[] }[];
  areas: {
    name: string;
    parent: string | null;
    centre: [number, number, number];
  }[];
  reference: Record<"Femur.l" | "Femur.r", [number, number, number]>;
}

export interface HoldBack {
  muscle: string;
  types: MuscleRelation["type"][];
  nerve?: string;
  reason: string;
}

export interface MuscleRelation {
  from: string;
  type: "innervated_by" | "origin" | "insertion" | "attachment";
  to: string;
}

/** Origin and insertion shown as neutral attachments; `hide`: bones (IDs without side) left out. */
export interface Neutral {
  muscle: string;
  hide?: string[];
  reason?: string;
}

export interface RelationsReport {
  relations: MuscleRelation[];
  /** Muscles (structure IDs) in the catalog, and how many have each kind. */
  muscles: number;
  withInnervation: number;
  withOrigin: number;
  withInsertion: number;
  /** Muscles linked to a nerve and the nerve it branches from: the branch kept. */
  prunedTrunks: { muscle: string; kept: string; dropped: string }[];
  /** Muscles in more than one (unrelated) nerve's collection. */
  severalNerves: { muscle: string; nerves: string[] }[];
  /** Nerve collections with no nerve structure in the catalog. */
  nerveWithoutStructure: string[];
  /** Areas whose name or parent bone carried the other side than their position. */
  sideFixed: { area: string; parent: string | null; side: "l" | "r" }[];
  /** Areas left out, with the reason. */
  leftOut: { area: string; reason: string }[];
  /** Relations held back for review (what the source says, and why). */
  heldBack: (MuscleRelation & { reason: string })[];
  /** Neutral muscles' attachments left out as doubtful (what the source says, and why). */
  hiddenAttachments: (MuscleRelation & { reason: string })[];
}

const AREA = /^(.+?)\.(o|e)(\d*)([lr])?$/;
const sideOf = (name: string): "l" | "r" | null =>
  /\.[lr]$/.test(name) ? (name.slice(-1) as "l" | "r") : null;
const strip = (name: string) => name.replace(/\.[lr]$/, "");

export function muscleRelations(input: {
  data: RelationsExport;
  /** Source object name → structure ID (the importer's ID map). */
  objectIds: ReadonlyMap<string, string>;
  /** Source group name (without ".g") → structure ID, for groups the tree keeps as one structure. */
  keptGroups: ReadonlyMap<string, string>;
  /** Structure IDs in the content. */
  known: ReadonlySet<string>;
  /** Is this structure ID a muscle (the "from" of every relation)? */
  isMuscle: (id: string) => boolean;
  /** Relations held back for review: by muscle ID without its side, type and optionally nerve. */
  holdBack?: readonly HoldBack[];
  /** Muscles whose origin and insertion are shown as neutral attachments (owner review 11). */
  neutral?: readonly Neutral[];
}): RelationsReport {
  const { data, objectIds, keptGroups, known, isMuscle } = input;
  const idOf = (name: string) => {
    const id = objectIds.get(name);
    return id && known.has(id) ? id : undefined;
  };
  const rels = new Map<string, MuscleRelation>();
  const add = (r: MuscleRelation) => rels.set(`${r.from}|${r.type}|${r.to}`, r);
  const report: Omit<
    RelationsReport,
    | "relations"
    | "muscles"
    | "withInnervation"
    | "withOrigin"
    | "withInsertion"
    | "heldBack"
    | "hiddenAttachments"
  > = {
    prunedTrunks: [],
    severalNerves: [],
    nerveWithoutStructure: [],
    sideFixed: [],
    leftOut: [],
  };

  // --- Innervation ---------------------------------------------------------------------------
  const nerves = new Set(data.nerveCollections);
  const ancestors = (c: string) => {
    const out: string[] = [];
    for (let p = data.nerveParent[c]; p && !out.includes(p); p = data.nerveParent[p]) out.push(p);
    return out;
  };
  const missingNerve = new Set<string>();
  let muscles = 0;
  for (const m of data.muscles) {
    const mid = idOf(m.name);
    if (!mid || !isMuscle(mid)) continue;
    muscles++;
    let cols = m.collections.filter((c) => nerves.has(c));
    // The most specific nerve: drop a collection that is an ancestor of another one listed.
    const dropped = cols.filter((c) => cols.some((o) => o !== c && ancestors(o).includes(c)));
    for (const d of dropped) {
      const kept = cols.find((o) => ancestors(o).includes(d))!;
      report.prunedTrunks.push({ muscle: mid, kept, dropped: d });
    }
    cols = cols.filter((c) => !dropped.includes(c));
    if (cols.length > 1) report.severalNerves.push({ muscle: mid, nerves: cols });
    const side = sideOf(m.name);
    for (const c of cols) {
      const names = side ? [`${c}.${side}`, c] : [`${c}.l`, `${c}.r`, c];
      const ids = names.map(idOf).filter((x): x is string => !!x);
      const use = side ? ids.slice(0, 1) : ids;
      if (!use.length) missingNerve.add(c);
      for (const to of use) add({ from: mid, type: "innervated_by", to });
    }
  }
  report.nerveWithoutStructure = [...missingNerve].sort();

  // --- Origin and insertion -------------------------------------------------------------------
  const leftX = Math.sign(data.reference["Femur.l"][0] - data.reference["Femur.r"][0]) || 1;
  const MIDLINE = 0.005; // metres from the midline counted as neither side
  for (const a of data.areas) {
    const m = AREA.exec(a.name);
    if (!m) {
      report.leftOut.push({ area: a.name, reason: "name not <muscle>.o… or <muscle>.e…" });
      continue;
    }
    const [, muscle, kind, , named] = m as unknown as [string, string, "o" | "e", string, string?];
    const x = a.centre[0] * leftX;
    const pos: "l" | "r" | null = Math.abs(x) < MIDLINE ? null : x > 0 ? "l" : "r";
    const side = pos ?? (named as "l" | "r" | undefined) ?? null;
    let parent = a.parent;
    const pside = parent ? sideOf(parent) : null;
    if ((named && side && named !== side) || (pside && side && pside !== side)) {
      report.sideFixed.push({ area: a.name, parent: a.parent, side: side! });
      if (parent && pside && side && pside !== side) parent = `${strip(parent)}.${side}`;
    }
    const mid =
      (side ? idOf(`${muscle}.${side}`) : undefined) ?? idOf(muscle) ?? keptGroups.get(muscle);
    if (!mid) {
      report.leftOut.push({ area: a.name, reason: `no structure for "${muscle}"` });
      continue;
    }
    const bone = parent ? idOf(parent) : undefined;
    if (!bone) {
      report.leftOut.push({ area: a.name, reason: `no structure for the bone "${parent}"` });
      continue;
    }
    if (!isMuscle(mid)) {
      report.leftOut.push({ area: a.name, reason: `"${muscle}" is not a muscle` });
      continue;
    }
    add({ from: mid, type: kind === "o" ? "origin" : "insertion", to: bone });
  }

  // Held back for review: kept out of the content, listed in the report.
  const base = (id: string) => id.replace(/\.[lr]$/, "");
  const heldBack: RelationsReport["heldBack"] = [];
  for (const [k, r] of rels) {
    const h = input.holdBack?.find(
      (x) =>
        x.muscle === base(r.from) &&
        x.types.includes(r.type) &&
        (!x.nerve || x.nerve === base(r.to)),
    );
    if (h) {
      heldBack.push({ ...r, reason: h.reason });
      rels.delete(k);
    }
  }
  // Neutral muscles: origin and insertion become "attachment"; doubtful bones are left out.
  const hiddenAttachments: RelationsReport["hiddenAttachments"] = [];
  for (const [k, r] of [...rels]) {
    if (r.type !== "origin" && r.type !== "insertion") continue;
    const n = input.neutral?.find((x) => x.muscle === base(r.from));
    if (!n) continue;
    rels.delete(k);
    if (n.hide?.includes(base(r.to))) {
      hiddenAttachments.push({ ...r, reason: n.reason ?? "" });
      continue;
    }
    add({ from: r.from, type: "attachment", to: r.to });
  }
  const relations = [...rels.values()].sort(
    (p, q) =>
      p.from.localeCompare(q.from) || p.type.localeCompare(q.type) || p.to.localeCompare(q.to),
  );
  const count = (t: MuscleRelation["type"]) =>
    new Set(relations.filter((r) => r.type === t).map((r) => r.from)).size;
  return {
    relations,
    muscles,
    withInnervation: count("innervated_by"),
    withOrigin: count("origin"),
    withInsertion: count("insertion"),
    heldBack: heldBack.sort((p, q) => p.from.localeCompare(q.from) || p.type.localeCompare(q.type)),
    hiddenAttachments: hiddenAttachments.sort(
      (p, q) => p.from.localeCompare(q.from) || p.to.localeCompare(q.to),
    ),
    ...report,
  };
}
