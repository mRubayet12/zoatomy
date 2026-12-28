import { solidField, sampleField, type Field } from "./organFit.ts";

/**
 * The body enclosed by the fused skin as a voxel solid (owner review 7, ADR 0036). The skin is a
 * sheet with an outer and an inner surface about 3 mm apart (ADR 0012), joined at its openings, so
 * neither ray parity nor the nearest face's normal tells inside from outside. Instead the skin is
 * voxelized (2.5 mm) and the outside flooded from the grid's corner (with a 5 mm closing).
 *
 * The skin is open on each side of the head where the separate auricle attaches (y 1.558–1.606 m),
 * so a flood would fill the whole body through those openings. A box across the head at that level
 * (`plug`) blocks them; inside the box, a second solid made with a 15 mm closing decides (it seals
 * the openings; elsewhere it would also fill narrow gaps, such as the one between the knees).
 */
export interface BodySolid {
  /** Signed distance to the solid's surface at voxel resolution: > 0 outside, ≤ 0 inside. */
  sample(p: ArrayLike<number>): number;
  voxel: number;
}

export interface Plug {
  y0: number;
  y1: number;
  /** Half-width across the body (|x| below this). */
  x: number;
}

export const EAR_PLUG: Plug = { y0: 1.54, y1: 1.63, x: 0.074 };

export function bodySolid(
  skin: ArrayLike<number>,
  plug: Plug = EAR_PLUG,
  voxel = 0.0025,
): BodySolid {
  const main: Field = solidField(Float64Array.from([...Array.from(skin), ...boxTriangles(plug)]), {
    voxel,
    close: 2,
  });
  const sealed: Field = solidField(Float64Array.from(skin), { voxel, close: 6 });
  const inPlug = (p: ArrayLike<number>) =>
    p[1]! > plug.y0 && p[1]! < plug.y1 && Math.abs(p[0]!) < plug.x;
  return {
    voxel,
    sample: (p) => (inPlug(p) ? sampleField(sealed, p) : sampleField(main, p)),
  };
}

/** Triangles of the plug box (it spans the body front to back). */
function boxTriangles(b: Plug): number[] {
  const x = [-b.x, b.x],
    y = [b.y0, b.y1],
    z = [-0.2, 0.2];
  const c = (i: number) => [x[i & 1]!, y[(i >> 1) & 1]!, z[(i >> 2) & 1]!];
  const quads = [
    [0, 1, 3, 2],
    [4, 5, 7, 6],
    [0, 1, 5, 4],
    [2, 3, 7, 6],
    [0, 2, 6, 4],
    [1, 3, 7, 5],
  ];
  return quads.flatMap(([a, b2, c2, d]) => [
    ...c(a!),
    ...c(b2!),
    ...c(c2!),
    ...c(a!),
    ...c(c2!),
    ...c(d!),
  ]);
}
