import { describe, expect, it } from "vitest";
import { detectQuality, effectiveQuality, targetDpr } from "./settingsStore";
import { percentile } from "./perfStore";

describe("quality", () => {
  it("detects profiles from the device", () => {
    expect(
      detectQuality({
        renderer: "ANGLE (NVIDIA GeForce RTX 3060)",
        mobile: false,
        maxTextureSize: 16384,
      }),
    ).toBe("high");
    expect(detectQuality({ renderer: "Apple M1", mobile: false, maxTextureSize: 16384 })).toBe(
      "high",
    );
    expect(
      detectQuality({ renderer: "Apple GPU", mobile: false, touch: false, maxTextureSize: 16384 }),
    ).toBe("high");
    expect(
      detectQuality({ renderer: "Apple GPU", mobile: false, touch: true, maxTextureSize: 16384 }),
    ).toBe("standard");
    expect(detectQuality({ renderer: "Intel Iris Xe", mobile: false, maxTextureSize: 16384 })).toBe(
      "standard",
    );
    expect(
      detectQuality({
        renderer: "ANGLE (Google, SwiftShader)",
        mobile: false,
        maxTextureSize: 8192,
      }),
    ).toBe("low");
    expect(detectQuality({ renderer: "Apple GPU", mobile: true, maxTextureSize: 8192 })).toBe(
      "low",
    );
  });
  it("lets the user override and steps down adaptively", () => {
    expect(
      effectiveQuality({ qualityOverride: null, detectedQuality: "high", adaptiveDowngrade: true }),
    ).toBe("standard");
    expect(
      effectiveQuality({
        qualityOverride: "high",
        detectedQuality: "low",
        adaptiveDowngrade: true,
      }),
    ).toBe("high");
    expect(
      effectiveQuality({
        qualityOverride: null,
        detectedQuality: "standard",
        adaptiveDowngrade: false,
      }),
    ).toBe("standard");
  });
});

describe("targetDpr", () => {
  it("renders at native density up to the base profile cap", () => {
    expect(targetDpr({ qualityOverride: null, detectedQuality: "high" }, 2)).toBe(2);
    expect(targetDpr({ qualityOverride: null, detectedQuality: "high" }, 3)).toBe(3);
    expect(targetDpr({ qualityOverride: null, detectedQuality: "standard" }, 3)).toBe(2);
    expect(targetDpr({ qualityOverride: null, detectedQuality: "low" }, 3)).toBe(1.5);
    expect(targetDpr({ qualityOverride: null, detectedQuality: "high" }, 0)).toBe(1);
  });
  it("is not lowered by an adaptive downgrade", () => {
    const s = { qualityOverride: null, detectedQuality: "high" as const, adaptiveDowngrade: true };
    expect(effectiveQuality(s)).toBe("standard");
    expect(targetDpr(s, 2)).toBe(2);
  });
});

describe("percentile", () => {
  it("computes p95", () => {
    expect(
      percentile(
        Array.from({ length: 100 }, (_, i) => i + 1),
        95,
      ),
    ).toBe(95);
    expect(percentile([], 95)).toBe(0);
  });
});
