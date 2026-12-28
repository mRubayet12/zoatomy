/**
 * Structures not drawn in the current view although their visibility says shown (display only,
 * owner review 9): what lies behind fully opaque skin in the species' `skinCover` regions, and the
 * species' `displayHidden` entries while what normally covers them is drawn fully opaque.
 * Selection, hover and isolation exemptions are the caller's.
 */
export interface DisplayHiddenInput {
  skinCover?: { cover: readonly string[]; regions: readonly string[]; keep: readonly string[] };
  displayHidden: readonly { id: string; shownWhen: readonly string[] }[];
  /** Each structure's body region ID (".l"/".r" for paired regions). */
  regionOf: (id: string) => string | undefined;
  /** Spans body regions (less than the species' share inside its main region). */
  spans?: (id: string) => boolean;
  /** Axis-aligned bounds: [minX, minY, minZ, maxX, maxY, maxZ]. */
  box?: (id: string) => readonly number[] | undefined;
  /** Leaf structures under an ID (the ID itself for a leaf). */
  leaves: (id: string) => readonly string[];
  /** Every structure with a mesh, and its systems. */
  structures: Iterable<{ id: string; systems: readonly string[] }>;
  /** Drawn, fully opaque, not a ghost, not faded by the exploded view. */
  drawnOpaque: (id: string) => boolean;
  /** A cross-section, the exploded view or X-ray is on. */
  toolActive: boolean;
}

export function displayHiddenSet(input: DisplayHiddenInput): Set<string> {
  const out = new Set<string>();
  if (input.toolActive) return out;
  const sc = input.skinCover;
  const covered =
    !!sc && sc.cover.every((id) => input.leaves(id).every((leaf) => input.drawnOpaque(leaf)));
  if (sc && covered) {
    const cover = new Set(sc.cover.flatMap((id) => input.leaves(id)));
    const coverSystems = new Set<string>();
    for (const s of input.structures)
      if (cover.has(s.id)) for (const sys of s.systems) coverSystems.add(sys);
    const keep = new Set(sc.keep.flatMap((id) => input.leaves(id)));
    const inRegion = (r: string | undefined) =>
      !!r && sc.regions.some((g) => r === g || r.startsWith(`${g}.`));
    const candidates = [...input.structures].filter(
      // The covering system itself (hair, nails, the other skin parts) stays.
      (s) => !cover.has(s.id) && !keep.has(s.id) && !s.systems.some((x) => coverSystems.has(x)),
    );
    // The bounds of the regions' own structures (not those spanning regions), and everything
    // reaching into them (e.g. the vagus nerve, whose main region is the thorax).
    const area = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (const s of candidates) {
      if (!inRegion(input.regionOf(s.id))) continue;
      out.add(s.id);
      const b = input.box?.(s.id);
      if (!b || input.spans?.(s.id)) continue;
      for (let i = 0; i < 3; i++) {
        area[i] = Math.min(area[i]!, b[i]!);
        area[i + 3] = Math.max(area[i + 3]!, b[i + 3]!);
      }
    }
    for (const s of candidates) {
      if (out.has(s.id)) continue;
      const b = input.box?.(s.id);
      if (b && [0, 1, 2].every((i) => b[i]! <= area[i + 3]! && b[i + 3]! >= area[i]!))
        out.add(s.id);
    }
  }
  for (const d of input.displayHidden)
    if (d.shownWhen.every((id) => input.leaves(id).every((leaf) => input.drawnOpaque(leaf))))
      out.add(d.id);
  return out;
}
