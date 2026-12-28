import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronUp, RotateCcw, X } from "lucide-react";
import { t } from "@/i18n/t";
import { useSelectionStore } from "@/state/selectionStore";
import { useToolsStore } from "@/state/toolsStore";
import { useUiStore } from "@/state/uiStore";

/**
 * Exploded view controls (ADR 0038, FR-EXP-08): amount (0–100 %, animated, keyboard arrows on the
 * slider), scope (whole body or the selection), reset. Top left on desktop, along the bottom on
 * phones, where it collapses to its first rows (owner review 8). It says that the cross-section and
 * the exploded view work one at a time, and reports the space it covers so the parts are framed
 * clear of it.
 */
export function ExplodePanel() {
  const open = useToolsStore((s) => s.explodePanel);
  const ex = useToolsStore((s) => s.explode);
  const setExplode = useToolsStore((s) => s.changeExplode);
  const hasSelection = useSelectionStore((s) => s.selectedIds.length > 0);
  const phone = useUiStore((s) => s.layout === "phone");
  const [collapsed, setCollapsed] = useState(false);
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    const set = useToolsStore.getState().setExplodePanelInset;
    if (!el) {
      set({ bottom: 0, left: 0 });
      return;
    }
    const measure = () => {
      const r = el.getBoundingClientRect();
      set(phone ? { bottom: r.height + 12, left: 0 } : { bottom: 0, left: r.width + 12 });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => {
      ro.disconnect();
      set({ bottom: 0, left: 0 });
    };
  }, [phone, open]);
  if (!open) return null;
  return (
    <section
      ref={ref}
      aria-labelledby="explode-heading"
      data-testid="explode-panel"
      className={`pointer-events-auto absolute z-10 w-64 rounded-panel glass-strong p-3 text-sm ${phone ? "right-3 bottom-3 left-3 w-auto" : "top-3 left-3"}`}
    >
      <div className="mb-2 flex items-center justify-between">
        <h2 id="explode-heading" className="font-semibold text-fg">
          {t("explode.title")}
        </h2>
        <span className="flex-1" />
        {phone && (
          <button
            type="button"
            aria-label={t(collapsed ? "explode.expand" : "explode.collapse")}
            aria-expanded={!collapsed}
            onClick={() => setCollapsed(!collapsed)}
            className="inline-flex size-8 items-center justify-center rounded-control text-fg-muted hover:bg-surface-3 hover:text-fg"
            data-testid="explode-collapse"
          >
            {collapsed ? (
              <ChevronUp size={14} aria-hidden="true" />
            ) : (
              <ChevronDown size={14} aria-hidden="true" />
            )}
          </button>
        )}
        <button
          type="button"
          aria-label={t("explode.close")}
          onClick={() => useToolsStore.getState().toggleExplode()}
          className="inline-flex size-8 items-center justify-center rounded-control text-fg-muted hover:bg-surface-3 hover:text-fg"
        >
          <X size={14} aria-hidden="true" />
        </button>
      </div>
      <label className="mb-2 block">
        <span className="mb-1 flex justify-between text-xs text-fg-subtle">
          {t("explode.amount")}
          <span className="tabular-nums">{Math.round(ex.amount * 100)}%</span>
        </span>
        <input
          type="range"
          min={0}
          max={100}
          step={1}
          value={Math.round(ex.amount * 100)}
          onChange={(e) => setExplode({ amount: Number(e.target.value) / 100 })}
          className="w-full accent-accent"
          data-testid="explode-amount"
        />
      </label>
      {!collapsed && (
        <>
          <div
            role="radiogroup"
            aria-label={t("explode.scope")}
            className="mb-2 grid grid-cols-2 gap-1"
          >
            {(["all", "selection"] as const).map((sc) => (
              <button
                key={sc}
                type="button"
                role="radio"
                aria-checked={ex.scope === sc}
                disabled={sc === "selection" && !hasSelection}
                onClick={() => setExplode({ scope: sc })}
                className="h-8 rounded-control border border-border text-xs text-fg-muted disabled:opacity-40 aria-checked:border-accent aria-checked:bg-accent-soft aria-checked:text-accent hover:text-fg"
                data-testid={`explode-scope-${sc}`}
              >
                {t(`explode.${sc}`)}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setExplode({ amount: 0 })}
            className="mb-2 inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-control border border-border text-xs text-fg-muted hover:text-fg"
            data-testid="explode-reset"
          >
            <RotateCcw size={13} aria-hidden="true" />
            {t("explode.reset")}
          </button>
          <p className="text-[11px] leading-snug text-fg-subtle" data-testid="explode-note">
            {t("explode.oneAtATime")}
          </p>
        </>
      )}
    </section>
  );
}
