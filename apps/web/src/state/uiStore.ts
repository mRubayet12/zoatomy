import { create } from "zustand";
import { readJson, writeJson } from "@/lib/storage";

export const PANEL_LIMITS = {
  sidebar: { min: 240, max: 480, default: 300 },
  info: { min: 300, max: 480, default: 360 },
} as const;

type PanelId = keyof typeof PANEL_LIMITS;

/** Layout by window width (CLAUDE.md §3.2): desktop ≥ 1280 px, tablet 768–1279 px, phone < 768 px. */
export type LayoutMode = "desktop" | "tablet" | "phone";
/** Phone info sheet heights (§3.2): peek, half, full. */
export type SheetState = "peek" | "half" | "full";

/** Sheet heights as fractions of the available height (peek is a fixed strip). Pure. */
export function sheetHeight(state: SheetState, available: number): number {
  if (state === "peek") return Math.min(150, available * 0.4);
  if (state === "half") return available * 0.5;
  return available - 12;
}

export function layoutFor(width: number): LayoutMode {
  return width >= 1280 ? "desktop" : width >= 768 ? "tablet" : "phone";
}

interface Layout {
  sidebarOpen: boolean;
  infoOpen: boolean;
  sidebarWidth: number;
  infoWidth: number;
}

interface UiState extends Layout {
  layout: LayoutMode;
  sheet: SheetState;
  setLayout: (layout: LayoutMode) => void;
  setSheet: (sheet: SheetState) => void;
  notice: string | null;
  helpOpen: boolean;
  /** The Attributions page (opened from Help, or with #attributions). */
  attributionsOpen: boolean;
  /** Bumped by "Show in tree" (FR-INFO-04): the tree scrolls to the selection and takes focus. */
  revealToken: number;
  revealInTree: () => void;
  setHelpOpen: (open: boolean) => void;
  setAttributionsOpen: (open: boolean) => void;
  togglePanel: (panel: PanelId) => void;
  setPanelOpen: (panel: PanelId, open: boolean) => void;
  setPanelWidth: (panel: PanelId, width: number) => void;
  showNotice: (message: string | null) => void;
}

const STORAGE_KEY = "zoatomy.layout.v1";
const saved = readJson<Partial<Layout>>(STORAGE_KEY, {});
const clamp = (panel: PanelId, w: unknown) => {
  const { min, max, default: d } = PANEL_LIMITS[panel];
  return typeof w === "number" && Number.isFinite(w) ? Math.min(max, Math.max(min, w)) : d;
};

const initialLayout = layoutFor(typeof window !== "undefined" ? window.innerWidth : 1440);
const compactStart = initialLayout !== "desktop";

export const useUiStore = create<UiState>()((set) => ({
  layout: initialLayout,
  sheet: "peek",
  // Compact layouts start with both panels closed: the viewport comes first.
  sidebarOpen: compactStart ? false : (saved.sidebarOpen ?? true),
  infoOpen: compactStart ? false : (saved.infoOpen ?? true),
  setLayout: (layout) =>
    set((s) => {
      if (layout === s.layout) return {};
      if (layout === "desktop")
        return { layout, sidebarOpen: saved.sidebarOpen ?? true, infoOpen: saved.infoOpen ?? true };
      // Entering a compact layout: at most one overlay open, and start closed.
      return { layout, sidebarOpen: false, infoOpen: false };
    }),
  setSheet: (sheet) => set({ sheet }),
  sidebarWidth: clamp("sidebar", saved.sidebarWidth),
  infoWidth: clamp("info", saved.infoWidth),
  notice: null,
  helpOpen: false,
  attributionsOpen: typeof location !== "undefined" && location.hash === "#attributions",
  revealToken: 0,
  revealInTree: () =>
    set((s) => ({ ...openState(s, "sidebar", true), revealToken: s.revealToken + 1 })),
  setHelpOpen: (helpOpen) => set({ helpOpen }),
  setAttributionsOpen: (attributionsOpen) => set({ attributionsOpen }),
  togglePanel: (panel) =>
    set((s) => openState(s, panel, panel === "sidebar" ? !s.sidebarOpen : !s.infoOpen)),
  setPanelOpen: (panel, open) => set((s) => openState(s, panel, open)),
  setPanelWidth: (panel, width) =>
    set(
      panel === "sidebar"
        ? { sidebarWidth: clamp(panel, width) }
        : { infoWidth: clamp(panel, width) },
    ),
  showNotice: (notice) => set({ notice }),
}));

/** On tablet and phone only one panel is open at a time (§3.2). */
function openState(s: Pick<UiState, "layout">, panel: PanelId, open: boolean): Partial<UiState> {
  const compact = s.layout !== "desktop";
  if (panel === "sidebar")
    return { sidebarOpen: open, ...(compact && open ? { infoOpen: false } : {}) };
  return { infoOpen: open, ...(compact && open ? { sidebarOpen: false } : {}) };
}

// Persist layout (widths and open state) as a per-viewer convenience; desktop state only.
useUiStore.subscribe((s) => {
  if (s.layout !== "desktop") return;
  writeJson(STORAGE_KEY, {
    sidebarOpen: s.sidebarOpen,
    infoOpen: s.infoOpen,
    sidebarWidth: s.sidebarWidth,
    infoWidth: s.infoWidth,
  } satisfies Layout);
});
