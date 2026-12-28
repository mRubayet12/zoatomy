import { describe, expect, it } from "vitest";
import { BufferAttribute, BufferGeometry } from "three";
import { layoutKey } from "./GeometryPreupload";

const geo = (normal: BufferAttribute) =>
  new BufferGeometry()
    .setAttribute("position", new BufferAttribute(new Int16Array(9), 3, true))
    .setAttribute("normal", normal);

describe("layoutKey", () => {
  it("is the same for geometries with the same attribute formats", () => {
    const a = geo(new BufferAttribute(new Int8Array(9), 3, true));
    const b = geo(new BufferAttribute(new Int8Array(9), 3, true));
    expect(layoutKey(a)).toBe(layoutKey(b));
  });
  it("differs when an attribute's component type or set differs", () => {
    const a = geo(new BufferAttribute(new Int8Array(9), 3, true));
    const b = geo(new BufferAttribute(new Float32Array(9), 3));
    expect(layoutKey(a)).not.toBe(layoutKey(b));
    b.setAttribute("fiber", new BufferAttribute(new Int8Array(9), 3, true));
    expect(layoutKey(b)).toContain("fiber:3:Int8Array:1");
  });
});
