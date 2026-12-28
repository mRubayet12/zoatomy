import { compareNames } from "./numberOrder.ts";
import type { CompiledCatalog, Structure } from "@zoatomy/anatomy-schema";
import type { SpeciesSource } from "./types.ts";

/**
 * Every build (owner review 9; the TA2 fallback of review 8 made the default): no TA2 code is
 * published (the importers write none; any left is dropped here), and the tree's sibling order is
 * our own: by body region (the species' `bodyRegions` order, head to foot; a group by the mean
 * over its parts), then by name. Names (English and Latin) stay. Pure, so it is unit-tested.
 */
export function withoutTa2(
  species: SpeciesSource,
  bodyRegions: CompiledCatalog["bodyRegions"],
): SpeciesSource {
  const regionOrder = (species.manifest.bodyRegions?.regions ?? []).map((r) => r.id);
  const rankOfRegion = (r: string | undefined) => {
    if (!r) return Number.MAX_SAFE_INTEGER;
    const i = regionOrder.indexOf(r.split(".")[0]!);
    return i < 0 ? Number.MAX_SAFE_INTEGER : i;
  };
  const byId = new Map(species.structures.map((s) => [s.id as string, s]));
  const children = new Map<string, string[]>();
  for (const s of species.structures)
    for (const p of s.parents) {
      const k = `${p.grouping}|${p.parent}`;
      const list = children.get(k);
      if (list) list.push(s.id);
      else children.set(k, [s.id]);
    }
  // A structure's rank: its own region; a group's: the mean over its parts (so the upper limb,
  // shoulder to hand, comes before the lower limb, hip to foot).
  const memo = new Map<string, { sum: number; n: number }>();
  const tally = (
    id: string,
    grouping: string,
    seen = new Set<string>(),
  ): { sum: number; n: number } => {
    const key = `${grouping}|${id}`;
    const hit = memo.get(key);
    if (hit) return hit;
    if (seen.has(id)) return { sum: 0, n: 0 };
    seen.add(id);
    const own = rankOfRegion((bodyRegions as Record<string, { r: string }> | undefined)?.[id]?.r);
    const t = own < Number.MAX_SAFE_INTEGER ? { sum: own, n: 1 } : { sum: 0, n: 0 };
    for (const c of children.get(key) ?? []) {
      const ct = tally(c, grouping, seen);
      t.sum += ct.sum;
      t.n += ct.n;
    }
    memo.set(key, t);
    return t;
  };
  const rank = (id: string, grouping: string) => {
    const t = tally(id, grouping);
    return t.n ? t.sum / t.n : Number.MAX_SAFE_INTEGER;
  };
  const name = (id: string) => byId.get(id)?.names.preferred.en ?? id;
  const order = new Map<string, number>(); // `${grouping}|${parent}|${child}` → position
  for (const [k, list] of children) {
    const grouping = k.split("|")[0]!;
    const sorted = [...list].sort(
      (a, b) =>
        rank(a, grouping) - rank(b, grouping) ||
        compareNames(name(a), name(b)) ||
        a.localeCompare(b),
    );
    sorted.forEach((id, i) => order.set(`${k}|${id}`, i + 1));
  }
  const structures: Structure[] = species.structures.map((s) => {
    const { externalIds, ...rest } = s;
    const { ta2: _ta2, ...ids } = externalIds ?? {};
    return {
      ...rest,
      ...(Object.keys(ids).length ? { externalIds: ids } : {}),
      // A species without body regions (e.g. the fixture) keeps its own order.
      parents: species.manifest.bodyRegions
        ? s.parents.map((p) => ({
            ...p,
            order: order.get(`${p.grouping}|${p.parent}|${s.id}`) ?? p.order,
          }))
        : s.parents,
    };
  });
  return { ...species, structures };
}

/**
 * Content must carry no TA2 codes (owner review 9: they are not published, and the source is to
 * become public): one issue per structure that has one.
 */
export function ta2CodeIssues(
  species: SpeciesSource,
): { rule: string; message: string; file: string }[] {
  return species.structures
    .filter((s) => s.externalIds?.ta2)
    .map((s) => ({
      rule: "ta2-code-in-content",
      message: `${s.id}: carries a TA2 code; TA2 codes are not kept in the content (re-import)`,
      file: species.dir,
    }));
}
