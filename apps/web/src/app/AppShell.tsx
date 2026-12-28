import { useEffect, useRef, useState } from "react";
import { Tooltip } from "radix-ui";
import { X } from "lucide-react";
import { Viewport } from "@/engine/scene/Viewport";
import { HoverTooltip } from "@/features/hover/HoverTooltip";
import { InfoPanel } from "@/features/info-panel/InfoPanel";
import { SheetHandle, sheetHeight } from "@/features/info-panel/SheetHandle";
import { PerfOverlay } from "@/features/perf/PerfOverlay";
import { AttributionsDialog } from "@/features/attributions/AttributionsDialog";
import { CutHandle } from "@/features/cross-section/CutHandle";
import { CrossSectionPanel } from "@/features/cross-section/CrossSectionPanel";
import { ExplodePanel } from "@/features/explode/ExplodePanel";
import { LabelOverlay } from "@/features/labels/LabelOverlay";
import { HelpDialog } from "@/features/onboarding/HelpDialog";
import { Onboarding } from "@/features/onboarding/Onboarding";
import { ViewCube } from "@/features/toolbar/ViewCube";
import { SystemList } from "@/features/layers/SystemList";
import { ViewportOverlay } from "@/features/loading/ViewportOverlay";
import { ViewportToolbar } from "@/features/toolbar/ViewportToolbar";
import { Tree } from "@/features/tree/Tree";
import { t } from "@/i18n/t";
import { summarizeLoading, useLoadingStore } from "@/state/loadingStore";
import { useSpeciesStore } from "@/state/speciesStore";
import { PANEL_LIMITS, useUiStore } from "@/state/uiStore";
import { useSettled } from "./useSettled";
import { Button } from "@/ui/components/Button";
import { ResizeHandle } from "@/ui/components/ResizeHandle";
import { Spinner } from "@/ui/components/Spinner";
import { TopBar } from "./TopBar";
import { useHotkeys } from "./useHotkeys";
import { useLayoutMode } from "./useLayoutMode";
import { useSpeciesLoader } from "./useSpeciesLoader";
import { useUrlSync } from "./useUrlSync";

/**
 * Caps the panels together at half the window, so the viewport keeps at least 50 % when the user
 * widens a panel (CLAUDE.md §3.1, relaxed from 60 % at the owner's request on 2026-12-18 so the
 * sidebar can actually be widened on a 1440 px window).
 */
function useViewportShare() {
  const [w, setW] = useState(() => window.innerWidth);
  useEffect(() => {
    const on = () => setW(window.innerWidth);
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return w * 0.5;
}

const showPerf = new URLSearchParams(window.location.search).get("perf") === "1";

export function AppShell() {
  const [attempt, setAttempt] = useState(0);
  const [resizing, setResizing] = useState(false);
  useSpeciesLoader(attempt);
  useUrlSync();
  useHotkeys();
  useLayoutMode();
  const layout = useUiStore((s) => s.layout);
  const sheet = useUiStore((s) => s.sheet);
  const compact = layout !== "desktop";
  const phone = layout === "phone";
  const rowRef = useRef<HTMLDivElement>(null);
  const [rowHeight, setRowHeight] = useState(600);
  const [dragHeight, setDragHeight] = useState<number | null>(null);
  useEffect(() => {
    const el = rowRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setRowHeight(el.clientHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const status = useSpeciesStore((s) => s.status);
  // Exposed for tests: nothing on screen is still moving (owner review 12).
  const settled = useSettled();
  // Exposed for tests and tooling: true once every chunk has loaded.
  const sceneReady = useLoadingStore((s) => {
    const list = Object.values(s.chunks);
    return (
      list.length > 0 &&
      !summarizeLoading(s.chunks).loading &&
      list.every((c) => c.status === "loaded")
    );
  });
  const error = useSpeciesStore((s) => s.error);
  const { sidebarOpen, infoOpen, sidebarWidth, infoWidth, setPanelWidth, setPanelOpen } =
    useUiStore();
  const maxPanels = useViewportShare();
  // The sidebar has priority: widening it shrinks the info panel down to its minimum.
  const sidebarMax = Math.min(
    PANEL_LIMITS.sidebar.max,
    Math.max(PANEL_LIMITS.sidebar.min, maxPanels - (infoOpen ? PANEL_LIMITS.info.min : 0)),
  );
  const sidebarW = Math.min(sidebarWidth, sidebarMax);
  const infoMax = Math.min(
    PANEL_LIMITS.info.max,
    Math.max(PANEL_LIMITS.info.min, maxPanels - (sidebarOpen ? sidebarW : 0)),
  );
  const infoW = Math.min(infoWidth, infoMax);

  return (
    <Tooltip.Provider delayDuration={400}>
      <div className="flex h-full flex-col">
        <TopBar />
        <div ref={rowRef} className="relative flex min-h-0 flex-1" data-layout={layout}>
          {/*
            Panels stay mounted in every layout (so the viewport never remounts); closed panels are
            inert. Desktop: docked, animated width (§3.1). Tablet: slide-over overlays, one at a time.
            Phone: the sidebar is a full-height drawer and the info panel a bottom sheet (§3.2).
          */}
          {phone && sidebarOpen && (
            <button
              type="button"
              aria-label={t("panel.close")}
              tabIndex={-1}
              onClick={() => setPanelOpen("sidebar", false)}
              className="absolute inset-0 z-20 animate-enter bg-black/45"
            />
          )}
          <aside
            aria-label={t("layers.heading")}
            aria-hidden={!sidebarOpen}
            inert={!sidebarOpen}
            data-testid="sidebar"
            className={
              compact
                ? "glass-strong absolute inset-y-0 left-0 z-30 overflow-hidden transition-transform duration-[var(--duration-panel)] ease-[var(--ease-standard)]"
                : `shrink-0 overflow-hidden bg-linear-to-b from-surface to-bg shadow-panel ${resizing ? "" : "transition-[width] duration-[var(--duration-panel)] ease-[var(--ease-standard)]"}`
            }
            style={
              compact
                ? {
                    width: phone
                      ? "min(360px, calc(100vw - 48px))"
                      : PANEL_LIMITS.sidebar.default + 20,
                    transform: sidebarOpen ? "none" : "translateX(-100%)",
                  }
                : { width: sidebarOpen ? sidebarW : 0 }
            }
          >
            <div className="flex h-full flex-col" style={{ width: compact ? "100%" : sidebarW }}>
              {compact && (
                <div className="flex justify-end px-2 pt-2">
                  <button
                    type="button"
                    aria-label={t("panel.close")}
                    onClick={() => setPanelOpen("sidebar", false)}
                    className="inline-flex size-8 items-center justify-center rounded-control text-fg-muted hover:bg-white/[0.06] hover:text-fg focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
                  >
                    <X size={16} />
                  </button>
                </div>
              )}
              {status === "ready" && (
                <>
                  <SystemList />
                  <Tree />
                </>
              )}
            </div>
          </aside>
          {!compact && sidebarOpen && (
            <ResizeHandle
              label={t("panel.resize")}
              side="left"
              value={sidebarW}
              min={PANEL_LIMITS.sidebar.min}
              max={sidebarMax}
              defaultValue={PANEL_LIMITS.sidebar.default}
              onChange={(w) => setPanelWidth("sidebar", w)}
              onDragChange={setResizing}
            />
          )}

          <main
            data-scene-ready={sceneReady}
            data-settled={sceneReady && settled}
            className="viewport-backdrop relative min-w-0 flex-1 overflow-hidden"
          >
            {status === "ready" && <Viewport />}
            <div className="pointer-events-none absolute inset-0" data-testid="viewport-ui">
              {status === "loading" && (
                <div className="absolute inset-0 flex items-center justify-center gap-3 text-sm text-fg-muted">
                  <Spinner />
                  {t("app.loading")}
                </div>
              )}
              {status === "error" && (
                <div className="pointer-events-auto absolute inset-0 flex flex-col items-center justify-center gap-3 text-center text-sm">
                  <p className="text-fg">{t("app.loadFailed")}</p>
                  {error && <p className="max-w-md text-fg-subtle">{error}</p>}
                  <Button onClick={() => setAttempt((a) => a + 1)}>{t("action.retry")}</Button>
                </div>
              )}
              {status === "ready" && (
                <>
                  <ViewportOverlay />
                  <LabelOverlay />
                  <CutHandle />
                  <CrossSectionPanel />
                  <ExplodePanel />
                  <ViewportToolbar />
                  <ViewCube />
                  <Onboarding />
                  {showPerf && <PerfOverlay />}
                </>
              )}
            </div>
          </main>

          {!compact && infoOpen && (
            <ResizeHandle
              label={t("panel.resize")}
              side="right"
              value={infoW}
              min={PANEL_LIMITS.info.min}
              max={infoMax}
              defaultValue={PANEL_LIMITS.info.default}
              onChange={(w) => setPanelWidth("info", w)}
              onDragChange={setResizing}
            />
          )}
          <aside
            aria-label={t("info.description")}
            aria-hidden={!infoOpen}
            inert={!infoOpen}
            className={
              phone
                ? `absolute inset-x-0 bottom-0 z-30 flex flex-col border-t border-glass-edge bg-sheet shadow-lg overflow-hidden rounded-t-panel ${dragHeight === null ? "transition-[height,transform] duration-[var(--duration-panel)] ease-[var(--ease-standard)]" : ""}`
                : compact
                  ? "absolute inset-y-0 right-0 z-30 overflow-hidden border-l border-glass-edge bg-sheet shadow-lg transition-transform duration-[var(--duration-panel)] ease-[var(--ease-standard)]"
                  : `shrink-0 overflow-hidden bg-linear-to-b from-surface to-bg ${resizing ? "" : "transition-[width] duration-[var(--duration-panel)] ease-[var(--ease-standard)]"}`
            }
            style={
              phone
                ? {
                    height: dragHeight ?? sheetHeight(sheet, rowHeight),
                    transform: infoOpen ? "none" : "translateY(100%)",
                  }
                : compact
                  ? {
                      width: PANEL_LIMITS.info.default,
                      transform: infoOpen ? "none" : "translateX(100%)",
                    }
                  : { width: infoOpen ? infoW : 0 }
            }
            data-testid="info-panel"
            data-sheet={phone ? sheet : undefined}
          >
            {phone && <SheetHandle available={rowHeight} onDrag={setDragHeight} />}
            {compact && (
              <button
                type="button"
                aria-label={t("panel.close")}
                onClick={() => setPanelOpen("info", false)}
                className="absolute top-2 right-2 z-10 inline-flex size-8 items-center justify-center rounded-control text-fg-muted hover:bg-white/[0.06] hover:text-fg focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
              >
                <X size={16} />
              </button>
            )}
            <div
              className="min-h-0 flex-1 overflow-y-auto"
              style={{ width: compact ? "100%" : infoW, height: phone ? undefined : "100%" }}
            >
              {status === "ready" && <InfoPanel />}
            </div>
          </aside>
        </div>
      </div>
      <HoverTooltip />
      <HelpDialog />
      <AttributionsDialog />
    </Tooltip.Provider>
  );
}
