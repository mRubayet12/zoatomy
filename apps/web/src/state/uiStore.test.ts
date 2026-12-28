import { describe, expect, it } from "vitest";
import { layoutFor, useUiStore } from "./uiStore";

describe("layouts (CLAUDE.md §3.2)", () => {
  it("maps window widths to layouts", () => {
    expect(layoutFor(1440)).toBe("desktop");
    expect(layoutFor(1280)).toBe("desktop");
    expect(layoutFor(1279)).toBe("tablet");
    expect(layoutFor(768)).toBe("tablet");
    expect(layoutFor(767)).toBe("phone");
  });
  it("opens only one panel at a time on compact layouts, both on desktop", () => {
    const ui = useUiStore.getState();
    ui.setLayout("tablet");
    ui.setPanelOpen("sidebar", true);
    useUiStore.getState().setPanelOpen("info", true);
    expect(useUiStore.getState().sidebarOpen).toBe(false);
    expect(useUiStore.getState().infoOpen).toBe(true);
    useUiStore.getState().setLayout("desktop");
    useUiStore.getState().setPanelOpen("sidebar", true);
    useUiStore.getState().setPanelOpen("info", true);
    expect(useUiStore.getState().sidebarOpen && useUiStore.getState().infoOpen).toBe(true);
  });
  it("closes both panels when entering a compact layout", () => {
    useUiStore.getState().setLayout("desktop");
    useUiStore.getState().setLayout("phone");
    expect(useUiStore.getState().sidebarOpen || useUiStore.getState().infoOpen).toBe(false);
  });
});
