import "@testing-library/jest-dom/vitest";
import { afterEach } from "vitest";
import { cleanup } from "@testing-library/react";

// jsdom lacks ResizeObserver (used by the virtualized tree).
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver ??= ResizeObserverStub as unknown as typeof ResizeObserver;

afterEach(() => cleanup());

// jsdom has no layout. Give elements a fixed size so the virtualized tree renders rows.
Object.defineProperty(HTMLElement.prototype, "getBoundingClientRect", {
  configurable: true,
  value: () => ({
    x: 0,
    y: 0,
    top: 0,
    left: 0,
    right: 300,
    bottom: 600,
    width: 300,
    height: 600,
    toJSON: () => ({}),
  }),
});
for (const prop of ["offsetHeight", "clientHeight"] as const) {
  Object.defineProperty(HTMLElement.prototype, prop, { configurable: true, get: () => 600 });
}
for (const prop of ["offsetWidth", "clientWidth"] as const) {
  Object.defineProperty(HTMLElement.prototype, prop, { configurable: true, get: () => 300 });
}
