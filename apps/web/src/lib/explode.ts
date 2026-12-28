/**
 * Exploded view offsets (ADR 0038, FR-EXP-08). Pure, so it is unit-tested.
 *
 * Every child of a group moves away from the group's centre by (child centre − group centre) ×
 * weight; a structure's offset is the sum along its chain of groups below the scope's root. Each
 * level has its own ramp over the slider, so groups part first and their parts follow. Right
 * structures take the mirror image of their left partner's offset (exact symmetry).
 */
export type V3 = [number, number, number];

export interface ExplodeTree {
  children: (id: string) => readonly string[];
  /** Rest bounds of a shown structure with a mesh; undefined for groups and hidden structures. */
  box: (id: string) => { min: V3; max: V3 } | undefined;
  laterality?: (id: string) => string | undefined;
  pairedWith?: (id: string) => string | undefined;
}

/** One step of a structure's chain: the direction it moves at that level, and the level. */
export interface Leg {
  dir: V3;
  level: number;
}

/** Each shown structure's legs (root's children are level 0). */
export type ExplodePlan = Map<string, Leg[]>;

export function planExplode(roots: readonly string[], tree: ExplodeTree): ExplodePlan {
  const plan: ExplodePlan = new Map();
  const bounds = new Map<string, { min: V3; max: V3 } | null>();
  const visiting = new Set<string>();
  const boxOf = (id: string): { min: V3; max: V3 } | null => {
    if (bounds.has(id)) return bounds.get(id)!;
    if (visiting.has(id)) return null;
    visiting.add(id);
    let b: { min: V3; max: V3 } | null = tree.box(id) ?? null;
    for (const c of tree.children(id)) {
      const cb = boxOf(c);
      if (!cb) continue;
      if (!b) b = { min: [...cb.min], max: [...cb.max] };
      else
        for (let k = 0; k < 3; k++) {
          b.min[k] = Math.min(b.min[k]!, cb.min[k]!);
          b.max[k] = Math.max(b.max[k]!, cb.max[k]!);
        }
    }
    visiting.delete(id);
    bounds.set(id, b);
    return b;
  };
  const centre = (b: { min: V3; max: V3 }): V3 => [
    (b.min[0] + b.max[0]) / 2,
    (b.min[1] + b.max[1]) / 2,
    (b.min[2] + b.max[2]) / 2,
  ];
  const walk = (id: string, legs: Leg[], level: number, seen: Set<string>) => {
    if (seen.has(id)) return;
    seen.add(id);
    const b = boxOf(id);
    if (!b) return;
    const c = centre(b);
    if (tree.box(id)) plan.set(id, legs);
    for (const child of tree.children(id)) {
      const cb = boxOf(child);
      if (!cb) continue;
      const cc = centre(cb);
      walk(
        child,
        [...legs, { dir: [cc[0] - c[0], cc[1] - c[1], cc[2] - c[2]], level }],
        level + 1,
        seen,
      );
    }
  };
  const seen = new Set<string>();
  for (const r of roots) walk(r, [], 0, seen);
  return plan;
}

const smooth = (x: number) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

/** How far a level has moved at slider value `t` (0–1): level 0 over 0–0.4, then 0.2 later each. */
export function levelWeight(level: number, t: number): number {
  const start = Math.min(level, 3) * 0.2;
  return smooth((t - start) / 0.4);
}

/**
 * Offsets at slider value `t` (0–1). `mirrorAxis` is the species' left axis (unit vector): a right
 * structure with a left partner in the plan takes the partner's offset mirrored across the midline.
 */
export function explodeOffsets(
  plan: ExplodePlan,
  t: number,
  tree: Pick<ExplodeTree, "laterality" | "pairedWith">,
  mirrorAxis: V3,
  scale = 1,
): Map<string, V3> {
  const out = new Map<string, V3>();
  for (const [id, legs] of plan) {
    const o: V3 = [0, 0, 0];
    for (const l of legs) {
      const w = levelWeight(l.level, t) * scale;
      o[0] += l.dir[0] * w;
      o[1] += l.dir[1] * w;
      o[2] += l.dir[2] * w;
    }
    out.set(id, o);
  }
  if (tree.laterality && tree.pairedWith) {
    const [ax, ay, az] = mirrorAxis;
    for (const id of plan.keys()) {
      if (tree.laterality(id) !== "right") continue;
      const left = tree.pairedWith(id);
      const lo = left ? out.get(left) : undefined;
      if (!lo) continue;
      const d = lo[0] * ax + lo[1] * ay + lo[2] * az;
      out.set(id, [lo[0] - 2 * d * ax, lo[1] - 2 * d * ay, lo[2] - 2 * d * az]);
    }
  }
  return out;
}

// --- Body regions (owner review 8, ADR 0040) ------------------------------------------------------

type Box = { min: V3; max: V3 };
const centreOf = (b: Box): V3 => [
  (b.min[0] + b.max[0]) / 2,
  (b.min[1] + b.max[1]) / 2,
  (b.min[2] + b.max[2]) / 2,
];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

/** Centre of the union of boxes (undefined when there are none). */
export function unionCentre(boxes: Iterable<Box>): V3 | undefined {
  const min: V3 = [Infinity, Infinity, Infinity];
  const max: V3 = [-Infinity, -Infinity, -Infinity];
  let any = false;
  for (const b of boxes) {
    any = true;
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k]!, b.min[k]!);
      max[k] = Math.max(max[k]!, b.max[k]!);
    }
  }
  return any ? centreOf({ min, max }) : undefined;
}

export interface RegionPlanInput {
  /** Shown structures with a mesh. */
  ids: readonly string[];
  box: (id: string) => Box | undefined;
  /** The structure's body region (".l"/".r" for paired ones). */
  region: (id: string) => string | undefined;
  /** Whether it stays with its region as one block (fading, spanning, skin): no layer leg. */
  whole: (id: string) => boolean;
  /** Its depth layer's rank, outermost first (lower = further out); undefined when it has none. */
  layerRank: (id: string) => number | undefined;
}

/**
 * The whole body, by region (owner review 8): each region moves as one unit away from the body's
 * centre first (level 0), then its parts separate by layer away from the region's centre
 * (level 2): the outermost layer shown in that region moves furthest, the innermost least, so an
 * arm's bones, muscles and vessels stay together. Region centres are the union of their members'
 * boxes (those that stay whole are left out of it).
 */
export function planRegions(input: RegionPlanInput): ExplodePlan {
  const plan: ExplodePlan = new Map();
  const members = new Map<string, string[]>();
  for (const id of input.ids) {
    const r = input.region(id);
    if (!r || !input.box(id)) continue;
    const list = members.get(r);
    if (list) list.push(id);
    else members.set(r, [id]);
  }
  const body = unionCentre(input.ids.flatMap((id) => input.box(id) ?? []));
  if (!body) return plan;
  for (const ids of members.values()) {
    const core = ids.filter((id) => !input.whole(id));
    const c = unionCentre((core.length ? core : ids).map((id) => input.box(id)!))!;
    // Layers present in this region: outermost → 1, innermost → 0.15 (one layer alone: 1).
    const ranks = [...new Set(core.map(input.layerRank).filter((x) => x !== undefined))].sort(
      (a, b) => a - b,
    );
    const factor = (id: string) => {
      const rank = input.layerRank(id);
      if (ranks.length <= 1) return 1;
      const i = rank === undefined ? Math.floor(ranks.length / 2) : ranks.indexOf(rank);
      return 1 - (0.85 * Math.max(0, i)) / (ranks.length - 1);
    };
    for (const id of ids) {
      const legs: Leg[] = [{ dir: sub(c, body), level: 0 }];
      if (!input.whole(id)) {
        const f = factor(id);
        const d = sub(centreOf(input.box(id)!), c);
        legs.push({ dir: [d[0] * f, d[1] * f, d[2] * f], level: 2 });
      }
      plan.set(id, legs);
    }
  }
  return plan;
}

/**
 * Parts of a limb never move back toward the limb's root (owner review 8: the wrist bones went up
 * behind the forearm): legs from `fromLevel` on lose their component against the limb's axis
 * (from its parent region's centre to its own).
 */
export function clampToLimb(
  plan: ExplodePlan,
  axisOf: (id: string) => V3 | undefined,
  fromLevel: number,
): void {
  for (const [id, legs] of plan) {
    const a = axisOf(id);
    if (!a) continue;
    const l = Math.hypot(a[0], a[1], a[2]);
    if (!l) continue;
    const u: V3 = [a[0] / l, a[1] / l, a[2] / l];
    plan.set(
      id,
      legs.map((leg) => {
        if (leg.level < fromLevel) return leg;
        const d = leg.dir[0] * u[0] + leg.dir[1] * u[1] + leg.dir[2] * u[2];
        if (d >= 0) return leg;
        return {
          ...leg,
          dir: [leg.dir[0] - d * u[0], leg.dir[1] - d * u[1], leg.dir[2] - d * u[2]],
        };
      }),
    );
  }
}

/** Extra legs from content (a structure's `explodeOverride`, CLAUDE.md §6.5), e.g. the mandible. */
export function addOverrides(
  plan: ExplodePlan,
  override: (id: string) => V3 | undefined,
  level: number,
): void {
  for (const [id, legs] of plan) {
    const o = override(id);
    if (o) plan.set(id, [...legs, { dir: o, level }]);
  }
}

/**
 * Joint parts and teeth move with the bones they touch (owner review 8: a disc stays between its
 * two vertebrae, a tooth in its socket): the mean of those bones' offsets, where any of them moved.
 */
export function followOffsets(
  offsets: Map<string, V3>,
  follows: Iterable<[string, readonly string[]]>,
): void {
  for (const [id, bones] of follows) {
    const moved = bones.map((b) => offsets.get(b)).filter((o): o is V3 => !!o);
    if (!moved.length) continue;
    const m: V3 = [0, 0, 0];
    for (const o of moved) for (let k = 0; k < 3; k++) m[k]! += o[k]! / moved.length;
    offsets.set(id, m);
  }
}
