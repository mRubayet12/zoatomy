import { describe, expect, it } from "vitest";
import { RegistryAssetSchema } from "@zoatomy/anatomy-schema";
import { assertAssetsRegistered } from "./registry.ts";

const asset = RegistryAssetSchema.parse({
  id: "nc-asset",
  source: "https://example.org",
  author: "Someone",
  license: "CC-BY-NC-4.0",
  attribution: "Someone (CC BY-NC 4.0)",
  shareAlike: false,
  nonCommercial: true,
  status: "approved",
  checkedOn: "2026-12-17",
});

describe("assertAssetsRegistered", () => {
  it("passes for registered assets", () => {
    expect(() => assertAssetsRegistered(["nc-asset"], [asset], "test")).not.toThrow();
  });
  it("refuses unregistered assets", () => {
    expect(() => assertAssetsRegistered(["unknown"], [asset], "test")).toThrow(/not in/);
  });
  it("refuses non-commercial assets with --commercial-safe", () => {
    expect(() =>
      assertAssetsRegistered(["nc-asset"], [asset], "test", { commercialSafe: true }),
    ).toThrow(/non-commercial/);
  });
});
