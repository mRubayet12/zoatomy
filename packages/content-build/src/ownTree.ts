import { compareNames } from "./numberOrder.ts";
import type { CompiledCatalog, Structure } from "@zoatomy/anatomy-schema";
import type { SpeciesSource } from "./types.ts";

type BodyRegions = NonNullable<CompiledCatalog["bodyRegions"]>;

/** Source of the tree's own groups (system, body region): this project's arrangement. */
export const TREE_SOURCE = "zoatomy-tree";

/**
 * Our own tree (owner review 10, decision a): system → body region → structure. The source's
 * group headings and their arrangement (Z-Anatomy's, shaped by TA2) are not published. Kept from
 * the source: every structure with a mesh (and its named regions and mesh parts), each left/right
 * pair under its shared parent (FR-NAV-06), and the species' listed wholes (one organ or one
 * structure the source splits into several meshes, e.g. the heart). Every other group is dropped;
 * what hung from it moves up to the nearest kept node, or to its system's region group.
 *
 * A structure's region is its body region from the asset pipeline (ADR 0040); a structure with
 * less than `spanShare` of itself in one region, or a kept group whose parts are mostly not in one
 * region, goes under "several regions". Sibling order: regions as listed, then by name; left
 * before right. The species' references to dropped groups (label groups, hidden-at-start nodes,
 * presets) become lists of their structures (`retired` maps each dropped group to them; it is not
 * published, since it would carry the source's arrangement). Pure, so it is unit-tested.
 */
export function ownTree(
  species: SpeciesSource,
  bodyRegions: BodyRegions | undefined,
): { species: SpeciesSource; retired: Record<string, string[]> } {
  const cfg = species.manifest.tree;
  if (!cfg || !bodyRegions) return { species, retired: {} };
  const regionsById = bodyRegions as Record<string, { r: string; s: number }>;
  const grouping = "by-system" as Structure["parents"][number]["grouping"];
  const byId = new Map(species.structures.map((s) => [s.id as string, s]));
  const children = new Map<string, string[]>();
  for (const s of species.structures)
    for (const p of s.parents)
      if (p.grouping === grouping) {
        const l = children.get(p.parent);
        if (l) l.push(s.id);
        else children.set(p.parent, [s.id]);
      }
  const systemOfRoot = new Map(species.manifest.systems.map((s) => [s.rootNode as string, s.id]));
  const isPair = (id: string) => {
    const s = byId.get(id);
    const c = children.get(id) ?? [];
    if (s?.kind !== "group" || c.length !== 2) return false;
    // One structure's two sides: "Femur" over "Femur (left)" and "Femur (right)" (a heading that
    // happens to hold two sides of something else, e.g. "Bones of hand", is not a pair).
    const name = s.names.preferred.en;
    const names = new Set(c.map((x) => byId.get(x)?.names.preferred.en));
    const ids = new Set(c);
    return (
      (names.has(`${name} (left)`) && names.has(`${name} (right)`)) ||
      (ids.has(`${id}.l`) && ids.has(`${id}.r`))
    );
  };
  const wholes = new Set<string>(cfg.wholes);
  const kept = (id: string) => {
    const s = byId.get(id);
    if (!s) return false;
    return s.kind !== "group" || systemOfRoot.has(id) || isPair(id) || wholes.has(id);
  };
  const leafMemo = new Map<string, string[]>();
  const leavesOf = (id: string): string[] => {
    const hit = leafMemo.get(id);
    if (hit) return hit;
    const s = byId.get(id);
    const out =
      s && s.kind !== "group"
        ? [id]
        : [...new Set((children.get(id) ?? []).flatMap((c) => leavesOf(c)))];
    leafMemo.set(id, out);
    return out;
  };

  // Region of a structure or kept group: a region ID from the config, or "several".
  const SEVERAL = "several";
  const span = species.manifest.bodyRegions?.spanShare ?? 0.5;
  const leafRegion = (id: string): string => {
    const r = regionsById[id];
    if (!r || r.s < span) return SEVERAL;
    return r.r.split(".")[0]!;
  };
  const regionOf = (id: string): string => {
    const s = byId.get(id);
    if (s && s.kind !== "group") {
      // A named region (no mesh) takes its mesh parent's region.
      if (!regionsById[id] && s.kind === "region") {
        const p = s.parents.find((x) => x.grouping === grouping)?.parent;
        if (p && p !== id) return regionOf(p);
      }
      return leafRegion(id);
    }
    const counts = new Map<string, number>();
    const leaves = leavesOf(id);
    for (const l of leaves) counts.set(leafRegion(l), (counts.get(leafRegion(l)) ?? 0) + 1);
    let best = SEVERAL,
      n = 0;
    for (const [r, c] of counts)
      if (c > n) {
        best = r;
        n = c;
      }
    return n * 2 > leaves.length ? best : SEVERAL;
  };
  // Where a body region sits in the tree: [top] or [top, part]; unlisted regions: several.
  const pathOf = (region: string): string[] => {
    for (const r of cfg.regions) {
      if (r.id === region) return [r.id];
      if (r.parts?.includes(region)) return [r.id, region];
    }
    return [SEVERAL];
  };
  const regionName = (id: string) =>
    id === SEVERAL
      ? cfg.several.name
      : (cfg.regions.find((r) => r.id === id)?.name ??
        species.manifest.bodyRegions?.regions.find((r) => r.id === id)?.name ?? { en: id });
  const topOrder = [...cfg.regions.map((r) => r.id), SEVERAL];
  const partOrder = (top: string, part: string) =>
    cfg.regions.find((r) => r.id === top)?.parts?.indexOf(part) ?? 0;

  // The tree's own groups, made on first use.
  const prefix = (species.manifest.systems[0]?.rootNode ?? "x.sys").split(".")[0]!;
  const made = new Map<string, Structure>();
  const regionGroup = (system: string, root: string, path: string[]): string => {
    const id = `${prefix}.tree.${system}.${path.join(".")}`;
    if (made.has(id)) return id;
    const parent = path.length > 1 ? regionGroup(system, root, path.slice(0, 1)) : root;
    const order =
      path.length > 1 ? partOrder(path[0]!, path[1]!) + 1 : topOrder.indexOf(path[0]!) + 1;
    made.set(id, {
      id,
      kind: "group",
      names: { preferred: regionName(path[path.length - 1]!) },
      systems: [system],
      meshStatus: "none",
      parents: [{ grouping, parent: parent as Structure["id"], order }],
      sources: [TREE_SOURCE],
      reviewStatus: "draft",
    } as Structure);
    return id;
  };

  // Nearest kept ancestors of a node (through dropped groups).
  const anchors = (parent: string, seen = new Set<string>()): string[] => {
    if (seen.has(parent)) return [];
    seen.add(parent);
    if (kept(parent)) return [parent];
    const s = byId.get(parent);
    if (!s) return [];
    return s.parents.filter((p) => p.grouping === grouping).flatMap((p) => anchors(p.parent, seen));
  };

  const structures: Structure[] = [];
  const retired: Record<string, string[]> = {};
  const droppedWithNotes: string[] = [];
  for (const s of species.structures) {
    if (!kept(s.id)) {
      retired[s.id] = leavesOf(s.id);
      if (s.notes?.length) droppedWithNotes.push(s.id);
      continue;
    }
    if (systemOfRoot.has(s.id)) {
      structures.push(s);
      continue;
    }
    const parents: Structure["parents"] = [];
    const seenParent = new Set<string>();
    for (const p of s.parents) {
      if (p.grouping !== grouping) {
        parents.push(p);
        continue;
      }
      for (const a of anchors(p.parent)) {
        const system = systemOfRoot.get(a);
        const parent = system ? regionGroup(system, a, pathOf(regionOf(s.id))) : a;
        if (seenParent.has(parent)) continue;
        seenParent.add(parent);
        parents.push({ grouping, parent: parent as Structure["id"] });
      }
    }
    structures.push({ ...s, parents });
  }
  if (droppedWithNotes.length)
    throw new Error(`ownTree: notes on dropped groups (move them first): ${droppedWithNotes}`);
  const all = [...structures, ...made.values()];

  // Sibling order under each kept parent: left before right, then by name.
  const sideRank = (s: Structure) =>
    s.laterality === "left" ? 0 : s.laterality === "right" ? 1 : 2;
  const kids = new Map<string, Structure[]>();
  for (const s of all)
    for (const p of s.parents)
      if (p.grouping === grouping && !made.has(s.id)) {
        const l = kids.get(p.parent);
        if (l) l.push(s);
        else kids.set(p.parent, [s]);
      }
  const order = new Map<string, number>();
  for (const [parent, list] of kids) {
    list.sort(
      (a, b) =>
        sideRank(a) - sideRank(b) ||
        compareNames(a.names.preferred.en, b.names.preferred.en) ||
        a.id.localeCompare(b.id),
    );
    list.forEach((s, i) => order.set(`${parent}|${s.id}`, i + 1));
  }
  const ordered = all.map((s) =>
    made.has(s.id)
      ? s
      : {
          ...s,
          parents: s.parents.map((p) =>
            p.grouping === grouping
              ? { grouping, parent: p.parent, order: order.get(`${p.parent}|${s.id}`) ?? 1 }
              : p,
          ),
        },
  );

  // The species' own references to dropped groups become their structures.
  const expand = (id: string) => (retired[id] ? retired[id]! : [id]);
  const m = species.manifest;
  const rx = (ids: string[]) => `^(${ids.map((i) => i.replace(/[.\\-]/g, "\\$&")).join("|")})$`;
  const manifest = {
    ...m,
    systems: m.systems.map((sys) => ({
      ...sys,
      ...(sys.defaultHiddenNodes
        ? {
            defaultHiddenNodes: [
              ...new Set(sys.defaultHiddenNodes.flatMap((n) => expand(n))),
            ] as typeof sys.defaultHiddenNodes,
          }
        : {}),
    })),
    presets: m.presets.map((pr) => ({
      ...pr,
      ...(pr.nodes
        ? {
            nodes: pr.nodes.flatMap((n) =>
              expand(n.node).map((id) => ({ ...n, node: id as typeof n.node })),
            ),
          }
        : {}),
    })),
    labelGroups: m.labelGroups.map((g) => {
      if (!g.node || !retired[g.node]) return g;
      const node = byId.get(g.node)!;
      const { node: _node, ...rest } = g;
      return {
        ...rest,
        name: node.names.preferred,
        ...(node.names.latin ? { latin: node.names.latin } : {}),
        members: rx(retired[g.node]!),
      };
    }),
    // The pipeline's region rules name source groups; not needed (or published) in the app.
    ...(m.bodyRegions ? { bodyRegions: { ...m.bodyRegions, fromGroups: [] } } : {}),
  } as typeof m;
  return { species: { ...species, manifest, structures: ordered }, retired };
}
