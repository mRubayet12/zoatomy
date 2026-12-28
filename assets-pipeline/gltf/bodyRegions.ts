/**
 * Body regions for the exploded view (owner review 8, ADR 0040). Pure decisions, unit-tested; the
 * geometry (nearest bones, the diaphragm, the pelvic brim) is measured by run-body-regions.ts.
 */
export type Vec3 = [number, number, number];

/** A paired region gets the side of the point (+x is the subject's left in the human frame). */
export function sided(region: string, paired: boolean, x: number, leftAxisX = 1): string {
  if (!paired) return region;
  return x * leftAxisX >= 0 ? `${region}.l` : `${region}.r`;
}

/**
 * The trunk split for a point whose nearest reference bone is in the thorax, abdomen or pelvis:
 * - below the pelvic brim plane: pelvis;
 * - else under the diaphragm (it lies above the point): abdomen;
 * - else over the diaphragm (it lies below the point): thorax;
 * - else (outside the diaphragm's footprint) the nearest bone's region stands.
 */
export function trunkRegion(
  nearest: string,
  t: { thorax: string; abdomen: string; pelvis: string },
  diaphragm: "above-point" | "below-point" | null,
  belowBrim: boolean,
): string {
  if (nearest !== t.thorax && nearest !== t.abdomen && nearest !== t.pelvis) return nearest;
  if (belowBrim && nearest !== t.thorax) return t.pelvis;
  if (diaphragm === "above-point") return belowBrim ? t.pelvis : t.abdomen;
  if (diaphragm === "below-point") return t.thorax;
  return nearest;
}

/** The pelvic brim as a plane containing the left-right axis: through the promontory and the
 * top of the pubic symphysis. Returns a signed-distance function (negative: below the brim). */
export function brimPlane(promontory: Vec3, symphysisTop: Vec3): (p: Vec3) => number {
  // Line in the sagittal plane (y, z); the normal points up and forward of it.
  const dy = symphysisTop[1] - promontory[1];
  const dz = symphysisTop[2] - promontory[2];
  const len = Math.hypot(dy, dz) || 1;
  // Normal perpendicular to the line, with a positive y component.
  let ny = dz / len;
  let nz = -dy / len;
  if (ny < 0) {
    ny = -ny;
    nz = -nz;
  }
  return (p) => (p[1] - promontory[1]) * ny + (p[2] - promontory[2]) * nz;
}

/** The main region of a structure from its points' regions; share = its fraction of them. */
export function mainRegion(votes: ReadonlyMap<string, number>): { region: string; share: number } {
  let best = "";
  let n = 0;
  let total = 0;
  for (const [r, c] of votes) {
    total += c;
    if (c > n || (c === n && r < best)) {
      best = r;
      n = c;
    }
  }
  return { region: best, share: total ? n / total : 0 };
}

/**
 * Bones a structure moves with: those nearest to at least `minShare` of its touching points (within
 * the contact distance), most-touched first, at most `max`.
 */
export function followBones(
  touches: ReadonlyMap<string, number>,
  samples: number,
  max = 4,
  minShare = 0.03,
): string[] {
  return [...touches]
    .filter(([, c]) => c / Math.max(1, samples) >= minShare)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, max)
    .map(([id]) => id);
}
