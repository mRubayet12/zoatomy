import { ShaderChunk } from "three";

/**
 * Cross-section clipping is a per-fragment `discard` on `vClipPosition` (three.js). With MSAA, a
 * fragment at a triangle's edge is shaded at the pixel centre even when only some samples are
 * covered, so the clip position is extrapolated beyond the triangle and can land on the kept side
 * of the plane: single partly covered pixels of cut-away geometry showed as specks at silhouettes,
 * and the stencil caps miscounted there (owner review 7). `centroid` interpolation keeps the
 * position inside the triangle (GLSL ES 3.00; three defines `varying` as `in`/`out`).
 */
export function installCentroidClipping(): void {
  const mark = "centroid varying vec3 vClipPosition;";
  for (const key of ["clipping_planes_pars_vertex", "clipping_planes_pars_fragment"] as const) {
    const chunk = ShaderChunk[key];
    if (!chunk.includes(mark))
      ShaderChunk[key] = chunk.replace("varying vec3 vClipPosition;", mark);
  }
}
installCentroidClipping();
