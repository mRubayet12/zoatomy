import type { WebGLProgramParametersWithUniforms } from "three";

/**
 * Procedural muscle fiber striations (ADR 0011), injected into three's physical material so lighting,
 * IBL, sheen and clearcoat stay three's own. No textures.
 *
 * Inputs: the `fiber` vertex attribute (each mesh's fiber axis in world space, from the pipeline's
 * principal-axis analysis) and the world position.
 * - Grooves are iso-lines of the distance across the axis: two sets of planes that contain the axis
 *   (normals e1, e2 ⟂ axis), blended by the surface normal so the lines run along the muscle on
 *   every side of it; they fade at end caps, where the surface faces along the axis.
 * - Each groove darkens the albedo slightly, roughens it a little and tilts the normal (bump).
 * - Screen-space anti-aliasing: when one groove spans fewer than ~2–4 pixels it fades out (smooth
 *   from far away); when it spans many pixels its profile sharpens (crisp up close).
 * - A gentle value-noise wobble keeps the lines organic rather than ruled.
 */
export const FIBER_SHADER_KEY = "zoatomy-fibers-v1";

const VERTEX_PARS = /* glsl */ `
attribute vec3 fiber;
varying vec3 vZfPos;
varying vec3 vZfAxis;
`;

const VERTEX_MAIN = /* glsl */ `
{
  vec4 zfp = vec4( transformed, 1.0 );
  #ifdef USE_BATCHING
    zfp = batchingMatrix * zfp;
  #endif
  #ifdef USE_INSTANCING
    zfp = instanceMatrix * zfp;
  #endif
  vZfPos = ( modelMatrix * zfp ).xyz;
  vZfAxis = fiber;
}
`;

const FRAGMENT_PARS = /* glsl */ `
varying vec3 vZfPos;
varying vec3 vZfAxis;
uniform float uFiberPeriod;
uniform float uFiberStrength;
float zfHash( vec3 p ) { p = fract( p * 0.3183099 + 0.1 ); p *= 17.0; return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) ); }
float zfNoise( vec3 x ) {
  vec3 i = floor( x ); vec3 f = fract( x ); f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( mix( zfHash( i ), zfHash( i + vec3( 1, 0, 0 ) ), f.x ), mix( zfHash( i + vec3( 0, 1, 0 ) ), zfHash( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
              mix( mix( zfHash( i + vec3( 0, 0, 1 ) ), zfHash( i + vec3( 1, 0, 1 ) ), f.x ), mix( zfHash( i + vec3( 0, 1, 1 ) ), zfHash( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z );
}
// One set of grooves at coordinate c (in periods). Returns (groove depth 0..1, slope) after
// screen-space anti-aliasing: fades below ~2.5 px per period, sharpens above ~12 px.
vec2 zfGroove( float c ) {
  float px = fwidth( c );
  float visible = 1.0 - smoothstep( 0.2, 0.4, px );
  float crisp = 1.0 - smoothstep( 0.03, 0.12, px );
  float s = sin( 6.2831853 * c );
  float k = mix( 1.0, 0.45, crisp );
  float shaped = sign( s ) * pow( abs( s ), k );
  return vec2( ( 0.5 - 0.5 * shaped ) * visible, cos( 6.2831853 * c ) * visible );
}
`;

const FRAGMENT_COLOR = /* glsl */ `
float zfGrooveAmt = 0.0;
vec3 zfSlopeW = vec3( 0.0 );
{
  float axisLen = length( vZfAxis );
  if ( axisLen > 0.5 ) {
    vec3 d = vZfAxis / axisLen;
    vec3 nW = inverseTransformDirection( normalize( vNormal ), viewMatrix );
    vec3 ref = abs( d.y ) < 0.9 ? vec3( 0.0, 1.0, 0.0 ) : vec3( 1.0, 0.0, 0.0 );
    vec3 e1 = normalize( cross( d, ref ) );
    vec3 e2 = cross( d, e1 );
    // Planes with normal e1 cut the surface along the axis where the surface faces e2, and vice versa.
    float w1 = pow( abs( dot( nW, e2 ) ), 4.0 );
    float w2 = pow( abs( dot( nW, e1 ) ), 4.0 );
    float ws = w1 + w2 + 1e-4;
    w1 /= ws; w2 /= ws;
    float cap = 1.0 - pow( abs( dot( nW, d ) ), 2.0 );
    float wob = ( zfNoise( vZfPos * 55.0 ) - 0.5 ) * 0.7;
    float c1 = dot( vZfPos, e1 ) / uFiberPeriod + wob;
    float c2 = dot( vZfPos, e2 ) / uFiberPeriod + wob;
    vec2 g1 = zfGroove( c1 ); vec2 g2 = zfGroove( c2 );
    // A finer octave adds detail only when close enough to resolve it.
    vec2 f1 = zfGroove( c1 * 2.7 + 0.31 ); vec2 f2 = zfGroove( c2 * 2.7 + 0.31 );
    float amt = cap * uFiberStrength;
    zfGrooveAmt = amt * ( w1 * ( g1.x + 0.4 * f1.x ) + w2 * ( g2.x + 0.4 * f2.x ) ) / 1.4;
    zfSlopeW = amt * ( w1 * ( g1.y + 0.4 * f1.y ) * e1 + w2 * ( g2.y + 0.4 * f2.y ) * e2 );
    diffuseColor.rgb *= 1.0 - 0.22 * zfGrooveAmt;
  }
}
`;

export function applyFiberShader(
  shader: WebGLProgramParametersWithUniforms,
  fibers: { period: number; strength: number },
): void {
  shader.uniforms.uFiberPeriod = { value: fibers.period };
  shader.uniforms.uFiberStrength = { value: fibers.strength };
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", `#include <common>\n${VERTEX_PARS}`)
    .replace("#include <worldpos_vertex>", `#include <worldpos_vertex>\n${VERTEX_MAIN}`);
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", `#include <common>\n${FRAGMENT_PARS}`)
    .replace("#include <color_fragment>", `#include <color_fragment>\n${FRAGMENT_COLOR}`)
    .replace(
      "#include <roughnessmap_fragment>",
      "#include <roughnessmap_fragment>\nroughnessFactor = clamp( roughnessFactor + 0.12 * zfGrooveAmt, 0.0, 1.0 );",
    )
    .replace(
      "#include <normal_fragment_maps>",
      "#include <normal_fragment_maps>\nnormal = normalize( normal - 0.28 * ( viewMatrix * vec4( zfSlopeW, 0.0 ) ).xyz );",
    );
}
