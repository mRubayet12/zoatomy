import { describe, expect, it } from "vitest";
import { DEBOUNCE_MS, MAX_WAIT_MS, writeDelay } from "./useUrlSync";

describe("URL write delay", () => {
  it("waits the debounce after a first change", () => {
    expect(writeDelay(1000, null)).toBe(DEBOUNCE_MS);
  });
  it("restarts the debounce on further changes, but never past the maximum wait", () => {
    expect(writeDelay(1200, 1000)).toBe(DEBOUNCE_MS);
    expect(writeDelay(1000 + MAX_WAIT_MS - 100, 1000)).toBe(100);
    expect(writeDelay(1000 + MAX_WAIT_MS + 50, 1000)).toBe(0);
  });
});
