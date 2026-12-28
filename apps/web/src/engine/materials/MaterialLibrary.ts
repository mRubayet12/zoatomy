import {
  Color,
  DoubleSide,
  FrontSide,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  type Material,
  Plane,
  Vector3,
} from "three";
import type { MaterialPreset } from "@zoatomy/anatomy-schema";
import { FIBER_SHADER_KEY, applyFiberShader } from "./fiberShader";
import { applyInnerColor, applySurfaceLift, surfaceLiftKey } from "./surfaceLift";
// Before any clipped material compiles: MSAA-safe clipping (owner review 7).
import "../clipping/centroidClipping";

/** Selection tint: share of the accent in the emissive colour, and its strength. */
export const SELECTED_ACCENT_MIX = 0.05;
export const SELECTED_TINT = 0.16;

/** Ghost look (ADR 0031): neutral colour; opacity scaled from face-on to edge-on. */
export const GHOST_COLOR = "#c4c7cc";
export const GHOST_ALPHA = 0.08;
export const GHOST_FACE = 0.3;
export const GHOST_RIM = 1.2;

export type MaterialState = "opaque" | "selected" | "hover" | "transparent" | "ghost";
export type MaterialTier = "rich" | "simple";

/** Reads a color token from the CSS design tokens so 3D and UI share one source (CLAUDE.md §3.4). */
export function readColorToken(name: string, fallback: string): Color {
  const value =
    typeof document !== "undefined"
      ? getComputedStyle(document.documentElement).getPropertyValue(name).trim()
      : "";
  return new Color(value || fallback);
}

export interface MaterialOptions {
  opacity?: number;
  /** Cut by the cross-section plane (ADR 0035): the variant with `clippingPlanes`. */
  clipped?: boolean;
}

/**
 * One shared material per preset × state × tier (CLAUDE.md §6.4). Never per mesh.
 * - "rich" (Standard/High): MeshPhysicalMaterial with sheen/clearcoat from the preset: clean,
 *   smooth and slightly glossy (ADR 0007). Stock shaders, plus fiber striations for presets that
 *   ask for them (ADR 0011).
 * - "simple" (Low): MeshStandardMaterial, no extras.
 * Transparent variants are bucketed by opacity (steps of 0.05) so they can still be shared.
 */
export class MaterialLibrary {
  private presets: Map<string, MaterialPreset>;
  /** The cross-section plane, shared by every clipped variant (moved in place, ADR 0035). */
  readonly clipPlane = new Plane(new Vector3(0, 1, 0), 0);
  private cache = new Map<string, Material>();
  private accent: Color;
  private tier: MaterialTier = "rich";
  /** Hover materials, whose emissive fades in (hover polish). */
  private hoverMaterials = new Set<MeshStandardMaterial>();

  constructor(presets: readonly MaterialPreset[]) {
    this.presets = new Map(presets.map((p) => [p.id as string, p]));
    this.accent = readColorToken("--color-accent", "#2dd4bf");
  }

  /** Returns true if the tier changed (callers then reassign materials). */
  setTier(tier: MaterialTier): boolean {
    if (tier === this.tier) return false;
    this.tier = tier;
    return true;
  }

  /** The preset to use while a structure is selected or isolated (itself when none is named). */
  /** Smallest on-screen size in CSS pixels for this preset's structures, if it has one. */
  minScreenPx(presetId: string): number | undefined {
    return this.presets.get(presetId)?.minScreenPx;
  }

  naturalPreset(presetId: string): string {
    return this.presets.get(presetId)?.naturalPreset ?? presetId;
  }

  get(presetId: string, state: MaterialState, opts: MaterialOptions = {}): Material {
    const bucket = state === "transparent" ? Math.round((opts.opacity ?? 1) * 20) / 20 : 1;
    const key = `${presetId}|${state}|${bucket}|${this.tier}${opts.clipped ? "|c" : ""}`;
    const hit = this.cache.get(key);
    if (hit) return hit;
    const m = this.create(presetId, state, bucket, opts.clipped ?? false);
    if (opts.clipped) {
      m.clippingPlanes = [this.clipPlane];
      if (state !== "transparent" && state !== "ghost") this.addDragFill(m, presetId);
    }
    this.cache.set(key, m);
    return m;
  }

  /**
   * Cut variants paint their back faces flat in the preset's fill colour. They are drawn single-
   * sided normally (back faces never reach the shader); while the plane is dragged they turn
   * double-sided, so the opening reads as solid without the stencil fill's extra draw calls
   * (owner review 7: the drag ran at p95 16 ms). The shader is the same either way apart from
   * three's DOUBLE_SIDED define, compiled ahead (`clippedDrag`).
   */
  private addDragFill(m: Material, presetId: string): void {
    const fill = new Color(this.capColor(presetId)).multiplyScalar(0.9);
    const before = m.onBeforeCompile.bind(m);
    const key = m.customProgramCacheKey.bind(m);
    m.onBeforeCompile = (shader, renderer) => {
      before(shader, renderer);
      shader.uniforms.dragFill = { value: fill };
      shader.fragmentShader = shader.fragmentShader
        .replace("void main() {", "uniform vec3 dragFill;\nvoid main() {")
        .replace(/}\s*$/, "\tif ( ! gl_FrontFacing ) gl_FragColor = vec4( dragFill, 1.0 );\n}");
    };
    m.customProgramCacheKey = () => `${key()}|drag-fill`;
    this.dragFill.add(m);
  }
  private dragFill = new Set<Material>();

  /** Cut variants double-sided (while the plane is dragged) or single-sided (ADR 0035). */
  clippedDrag(on: boolean): void {
    const side = on ? DoubleSide : FrontSide;
    for (const m of this.dragFill) if (m.side !== side) m.side = side;
  }

  /** Colour of a cross-section's cut face for this preset (§6.7): `capColor`, else its colour. */
  /** A thin sheet: its cut is drawn by its own back faces, not the stencil fill. */
  capSheet(presetId: string): boolean {
    return this.presets.get(presetId)?.capSheet ?? false;
  }

  /** Cross-section fill order for this preset (higher is drawn later, on top). */
  /** Smallest cut face (CSS px across) that gets a fill and outline, 0 for any size. */
  capMinPx(presetId: string): number {
    return this.presets.get(presetId)?.capMinPx ?? 0;
  }
  capPriority(presetId: string): number {
    return this.presets.get(presetId)?.capPriority ?? 0;
  }

  capColor(presetId: string): string {
    const p = this.presets.get(presetId);
    return p?.capColor ?? p?.color ?? "#cccccc";
  }

  /** Eases hover emissive toward its target; returns true while still animating. */
  stepHover(dt: number): boolean {
    let animating = false;
    for (const m of this.hoverMaterials) {
      const target = 0.1;
      if (m.emissiveIntensity < target) {
        m.emissiveIntensity = Math.min(target, m.emissiveIntensity + dt * 0.8);
        animating = true;
      }
    }
    return animating;
  }

  /** Restarts the hover fade (called when the hovered structure changes). */
  resetHover(instant = false): void {
    for (const m of this.hoverMaterials) m.emissiveIntensity = instant ? 0.1 : 0;
  }

  private create(
    presetId: string,
    state: MaterialState,
    opacity: number,
    clipped: boolean,
  ): Material {
    const p = this.presets.get(presetId);
    const color = new Color(p?.color ?? "#cccccc");
    const name = `${presetId}:${state}`;
    if (state === "ghost") {
      // Faint, unlit context that never competes with the focus (CLAUDE.md §6.6): one neutral
      // colour for every preset, and soft edges (owner review 2026-12-24). Blending happens in
      // linear light, so a small opacity already reads clearly on the dark background; the rim term
      // makes silhouettes read and faces fade instead of a flat cut-out.
      const m = new MeshBasicMaterial({
        name,
        color: new Color(GHOST_COLOR),
        transparent: true,
        opacity: GHOST_ALPHA,
        depthWrite: false,
      });
      m.onBeforeCompile = (shader) => {
        shader.vertexShader = shader.vertexShader
          .replace("void main() {", "varying vec3 vGhostN;\nvarying vec3 vGhostV;\nvoid main() {")
          .replace(
            "#include <project_vertex>",
            `#include <project_vertex>
            vec3 ghostN = vec3( normal );
            #ifdef USE_BATCHING
              ghostN = mat3( batchingMatrix ) * ghostN;
            #endif
            vGhostN = normalize( normalMatrix * ghostN );
            vGhostV = normalize( -mvPosition.xyz );`,
          );
        shader.fragmentShader = shader.fragmentShader
          .replace("void main() {", "varying vec3 vGhostN;\nvarying vec3 vGhostV;\nvoid main() {")
          .replace(
            "vec4 diffuseColor = vec4( diffuse, opacity );",
            `vec4 diffuseColor = vec4( diffuse, opacity );
            float ghostRim = 1.0 - abs( dot( normalize( vGhostN ), normalize( vGhostV ) ) );
            diffuseColor.a *= mix( ${GHOST_FACE.toFixed(2)}, ${GHOST_RIM.toFixed(2)}, ghostRim * ghostRim );`,
          );
      };
      m.customProgramCacheKey = () => "zoatomy-ghost-rim";
      return m;
    }
    const base = {
      name,
      color,
      roughness: p?.roughness ?? 0.6,
      metalness: p?.metalness ?? 0,
    };
    let m: MeshStandardMaterial;
    if (this.tier === "rich") {
      m = new MeshPhysicalMaterial({
        ...base,
        sheen: p?.sheen ?? 0,
        sheenColor: new Color(p?.sheenColor ?? "#ffffff"),
        sheenRoughness: p?.sheenRoughness ?? 0.5,
        clearcoat: p?.clearcoat ?? 0,
        clearcoatRoughness: p?.clearcoatRoughness ?? 0.3,
        specularIntensity: p?.specular ?? 1,
      });
      // Muscle fiber striations (ADR 0011); the Low tier ("simple") skips them.
      const fibers = p?.fibers;
      if (fibers) {
        m.onBeforeCompile = (shader) => applyFiberShader(shader, fibers);
        m.customProgramCacheKey = () => FIBER_SHADER_KEY;
      }
    } else {
      m = new MeshStandardMaterial(base);
    }
    if (state === "hover") {
      m.emissive = new Color(0xffffff);
      m.emissiveIntensity = 0;
      this.hoverMaterials.add(m);
    }
    if (state === "selected") {
      // Gentle tint under the screen-space outline (FR-SEL-03): mostly the structure's own colour
      // with a touch of the accent, so a selected organ keeps its natural colour (a pure accent
      // glow washed dark organs out to grey; owner review item 12). The outline shows selection.
      m.emissive = m.color.clone().lerp(this.accent, SELECTED_ACCENT_MIX);
      m.emissiveIntensity = SELECTED_TINT;
    }
    if (state === "transparent") {
      m.transparent = true;
      m.opacity = opacity;
      m.depthWrite = false;
    }
    // An outer surface drawn opaque (ADR 0036): depth pulled toward the camera, so what pokes
    // through it by less than the lift stays hidden. Transparent and ghost variants aren't lifted;
    // cut ones are, on the outer wall only (the shader skips vertices marked as inner wall); uncut
    // ones on both walls (owner review 10).
    const lift = p?.surfaceLift;
    if (lift && state !== "transparent") {
      const before = m.onBeforeCompile.bind(m);
      const fibers = p?.fibers && this.tier === "rich";
      const inner = p?.innerColor ? new Color(p.innerColor) : undefined;
      m.onBeforeCompile = (shader, renderer) => {
        before(shader, renderer);
        applySurfaceLift(shader, lift, inner, clipped);
        if (inner) applyInnerColor(shader, inner);
      };
      m.customProgramCacheKey = () =>
        `${fibers ? FIBER_SHADER_KEY : ""}|${surfaceLiftKey(lift)}${clipped ? "|outer" : ""}${inner ? `|inner-${p.innerColor}` : ""}`;
      m.userData.surfaceLift = lift;
    }
    return m;
  }

  dispose(): void {
    for (const m of this.cache.values()) m.dispose();
    this.cache.clear();
    this.dragFill.clear();
    this.hoverMaterials.clear();
  }
}
