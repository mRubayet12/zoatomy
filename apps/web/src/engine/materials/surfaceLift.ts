import type { WebGLProgramParametersWithUniforms } from "three";

/** Shader program key for a lifted surface (one program per lift distance). */
export function surfaceLiftKey(lift: number): string {
  return `zoatomy-surface-lift-${lift}`;
}

/**
 * Pulls a surface's depth toward the camera by `lift` meters (ADR 0036), leaving its position on
 * screen unchanged: the depth is computed from the view-space point moved along the view ray, so
 * structures that poke through the surface by less than `lift` fail the depth test behind it.
 * Near the camera the lift is capped at half the distance, so it never crosses the camera.
 * Vertices marked `_inner` = 1 (the inner wall of the skin sheet, from the pipeline) aren't lifted,
 * so looking into a cross-section the inner wall never hides what lies against it. Meshes without
 * the attribute read 0 (WebGL's default) and are lifted. Uncut (`outerOnly` false) both walls are
 * lifted, so through an opening (the ear slits) the inner wall keeps its true order with the hair,
 * which is lifted too (owner review 10: the hair showed through the slits).
 */
export function applySurfaceLift(
  shader: WebGLProgramParametersWithUniforms,
  lift: number,
  inner?: { r: number; g: number; b: number },
  outerOnly = true,
): void {
  shader.vertexShader = shader.vertexShader
    .replace(
      "void main() {",
      `attribute float _inner;\n${inner ? "varying float vInnerWall;\n" : ""}void main() {${inner ? "\n  vInnerWall = _inner;" : ""}`,
    )
    .replace(
      "#include <project_vertex>",
      `#include <project_vertex>
    {
      float liftLen = max( length( mvPosition.xyz ), 1e-6 );
      float liftBy = min( ${lift.toFixed(6)}, 0.5 * liftLen ) ${outerOnly ? "* ( 1.0 - clamp( _inner, 0.0, 1.0 ) )" : ""};
      vec4 liftClip = projectionMatrix * vec4( mvPosition.xyz * ( 1.0 - liftBy / liftLen ), 1.0 );
      gl_Position.z = liftClip.z / liftClip.w * gl_Position.w;
    }`,
    );
}

/**
 * The inner wall's own colour (owner review 10): seen through the ear slits, the eye corners or the
 * nostrils, the skin's inside was lit from behind and read as dark brown. Where `_inner` is set the
 * surface gets the given colour, mostly flat (a little of the lighting keeps its shape). Colour in
 * linear space.
 */
export function applyInnerColor(
  shader: WebGLProgramParametersWithUniforms,
  c: { r: number; g: number; b: number },
): void {
  const v = `vec3( ${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)} )`;
  shader.fragmentShader = shader.fragmentShader
    .replace("void main() {", "varying float vInnerWall;\nvoid main() {")
    .replace(
      "#include <emissivemap_fragment>",
      `#include <emissivemap_fragment>
    if ( vInnerWall > 0.5 ) {
      diffuseColor.rgb = ${v} * 0.45;
      totalEmissiveRadiance += ${v} * 0.6;
    }`,
    );
}
