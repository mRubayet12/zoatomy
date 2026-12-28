import { describe, expect, it } from "vitest";
import { licenseLabel } from "./licenseLabel";

describe("licenseLabel", () => {
  it("formats Creative Commons identifiers", () => {
    expect(licenseLabel("CC-BY-SA-4.0")).toBe("CC BY-SA 4.0");
    expect(licenseLabel("CC-BY-4.0")).toBe("CC BY 4.0");
    expect(licenseLabel("CC-BY-NC-SA-4.0")).toBe("CC BY-NC-SA 4.0");
    expect(licenseLabel("CC0-1.0")).toBe("CC0 1.0");
  });
  it("leaves other labels as they are", () => {
    expect(licenseLabel("Public domain")).toBe("Public domain");
  });
});
