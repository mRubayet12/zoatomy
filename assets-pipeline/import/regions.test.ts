import { describe, expect, it } from "vitest";
import { contactSphere } from "./regions.ts";

/** Points on a line segment along x, 1 mm apart. */
const line = (x0: number, x1: number, y = 0) => {
  const out: number[] = [];
  for (let x = x0; x <= x1 + 1e-9; x += 0.001) out.push(x, y, 0);
  return out;
};

describe("contactSphere", () => {
  it("centres on where two meshes meet", () => {
    // Two rods meeting end to end at x = 0.
    const s = contactSphere(line(-0.1, 0), line(0.002, 0.1), { contact: 0.005, margin: 0.01 })!;
    expect(s.center[0]).toBeCloseTo(0.001, 3);
    expect(s.radius).toBeGreaterThan(0.01);
    expect(s.radius).toBeLessThan(0.02);
  });

  it("measures only the host's vertices with onlyA (e.g. the skin over an organ)", () => {
    // A long host rod and a short organ rod lying 3 mm away from part of it.
    const host = line(-0.1, 0.1);
    const organ = line(0.02, 0.04, 0.003);
    const s = contactSphere(host, organ, { contact: 0.005, margin: 0, onlyA: true })!;
    // Centred on the host's points next to the organ, on the host's line (y = 0).
    expect(s.center[0]).toBeCloseTo(0.03, 2);
    expect(s.center[1]).toBeCloseTo(0, 6);
  });

  it("returns null when the meshes don't come close", () => {
    expect(contactSphere(line(-0.1, 0), line(0.05, 0.1))).toBeNull();
  });
});
