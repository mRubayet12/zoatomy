import { describe, expect, it } from "vitest";
import type { Color } from "three";
import { type MeshStandardMaterial } from "three";
import type { MaterialPreset } from "@zoatomy/anatomy-schema";
import { MaterialLibrary, SELECTED_TINT } from "./MaterialLibrary";

const liver = {
  id: "liver",
  name: { en: "Liver" },
  color: "#7D3A30",
  roughness: 0.4,
  metalness: 0,
} as unknown as MaterialPreset;

describe("selected material (owner review item 12)", () => {
  it("keeps the structure's own hue and adds only a light tint", () => {
    const lib = new MaterialLibrary([liver]);
    const opaque = lib.get("liver", "opaque") as MeshStandardMaterial;
    const selected = lib.get("liver", "selected") as MeshStandardMaterial;
    const hue = (c: Color) => c.getHSL({ h: 0, s: 0, l: 0 }).h;
    // The emissive tint is mostly the liver's own red-brown, not the accent teal.
    expect(Math.abs(hue(selected.emissive) - hue(opaque.color))).toBeLessThan(0.05);
    expect(selected.emissiveIntensity).toBe(SELECTED_TINT);
    expect(selected.emissiveIntensity).toBeLessThanOrEqual(0.2);
    // The base colour itself is unchanged.
    expect(selected.color.getHexString()).toBe(opaque.color.getHexString());
  });
});

describe("natural preset when selected or isolated (owner review, eye)", () => {
  it("swaps to the named preset, and keeps others as they are", () => {
    const pigment = {
      ...liver,
      id: "zonule-pigment",
      color: "#2E2622",
      naturalPreset: "liver",
    } as unknown as MaterialPreset;
    const lib = new MaterialLibrary([liver, pigment]);
    expect(lib.naturalPreset("zonule-pigment")).toBe("liver");
    expect(lib.naturalPreset("liver")).toBe("liver");
  });
});

describe("outer surface lift (owner review 7, ADR 0036)", () => {
  const skin = { ...liver, id: "skin", surfaceLift: 0.009 } as unknown as MaterialPreset;
  const lib = new MaterialLibrary([liver, skin]);
  const lift = (m: unknown) =>
    (m as MeshStandardMaterial).userData.surfaceLift as number | undefined;
  it("lifts the opaque, selected and hover variants only", () => {
    expect(lift(lib.get("skin", "opaque"))).toBe(0.009);
    expect(lift(lib.get("skin", "selected"))).toBe(0.009);
    expect(lift(lib.get("skin", "hover"))).toBe(0.009);
  });
  it("does not lift when transparent or ghosted, nor other presets", () => {
    expect(lift(lib.get("skin", "transparent", { opacity: 0.4 }))).toBeUndefined();
    expect(lift(lib.get("skin", "ghost"))).toBeUndefined();
    expect(lift(lib.get("liver", "opaque"))).toBeUndefined();
  });
  it("lifts a cut skin too, but never its inner wall (vertices marked _inner)", () => {
    expect(lift(lib.get("skin", "opaque", { clipped: true }))).toBe(0.009);
    const m = lib.get("skin", "opaque", { clipped: true }) as MeshStandardMaterial;
    const shader = {
      vertexShader: "void main() {\n#include <project_vertex>",
      fragmentShader: "",
      uniforms: {},
    };
    m.onBeforeCompile(shader as never, undefined as never);
    expect(shader.vertexShader).toContain("attribute float _inner;");
    expect(shader.vertexShader).toContain("1.0 - clamp( _inner, 0.0, 1.0 )");
  });
  it("adds the depth lift to the vertex shader", () => {
    const m = lib.get("skin", "opaque") as MeshStandardMaterial;
    const shader = {
      vertexShader: "void main() {\n#include <project_vertex>",
      fragmentShader: "",
      uniforms: {},
    };
    m.onBeforeCompile(shader as never, undefined as never);
    expect(shader.vertexShader).toContain("gl_Position.z");
    expect(shader.vertexShader).toContain("0.009000");
  });
});
