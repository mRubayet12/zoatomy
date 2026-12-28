import { useEffect, useRef, useState } from "react";
import { RotateCcw, ArrowLeftRight, ChevronDown, ChevronUp, Scan, X } from "lucide-react";
import { localize, t } from "@/i18n/t";
import { CUT_START, CUT_STEP, type CutAxis } from "@/lib/cut";

/** Position as a percentage on the slider's 0.5 % grid. */
const pct = (p: number) => Math.round(p * 200) / 2;
import { useSpeciesStore } from "@/state/speciesStore";
import { useToolsStore } from "@/state/toolsStore";
import { useUiStore } from "@/state/uiStore";
import { useVisibilityStore } from "@/state/visibilityStore";

const AXES: CutAxis[] = ["sagittal", "coronal", "transverse"];
const EMPTY: never[] = [];

/**
 * Cross-section controls (ADR 0035, FR-EXP-07): preset direction, position, flip, reset, and which
 * of the shown systems are cut, with a note on what the source models lack. Top left of the
 * viewport on desktop; along the bottom on phones, where it can be collapsed to its first rows and
 * the systems list says when it scrolls. Every control works by keyboard.
 */
export function CrossSectionPanel() {
  const open = useToolsStore((s) => s.cutPanel);
  const cut = useToolsStore((s) => s.cut);
  const setCut = useToolsStore((s) => s.setCut);
  const systems = useSpeciesStore((s) => s.catalog?.manifest.systems) ?? EMPTY;
  const state = useVisibilityStore((s) => s.systems);
  const phone = useUiStore((s) => s.layout === "phone");
  const [collapsed, setCollapsed] = useState(false);
  const panel = useRef<HTMLElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [scrolls, setScrolls] = useState(false);
  // The panel covers the bottom of the viewport on phones and its left side on desktop; the engine
  // frames the cut in the rest (owner review 9).
  useEffect(() => {
    const el = panel.current;
    const set = useToolsStore.getState().setCutPanelInset;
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
  // Show "scroll for more" when the systems list is cut off.
  useEffect(() => {
    const el = list.current;
    if (!el) return;
    const check = () => setScrolls(el.scrollHeight > el.clientHeight + 2);
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => ro.disconnect();
  });
  if (!open) return null;
  const shown = systems.filter((s) => state[s.id]?.visible);
  const isCut = (id: string) => cut.systems.length === 0 || cut.systems.includes(id);
  const toggleSystem = (id: string, on: boolean) => {
    const current = cut.systems.length ? cut.systems : shown.map((s) => s.id);
    const next = on ? [...new Set([...current, id])] : current.filter((x) => x !== id);
    // Every shown system cut: store as "all", so systems shown later are cut too.
    setCut({ systems: shown.every((s) => next.includes(s.id)) ? [] : next });
  };
  return (
    <section
      ref={panel}
      aria-labelledby="cut-heading"
      data-testid="cut-panel"
      className={`pointer-events-auto absolute z-10 w-64 rounded-panel glass-strong p-3 text-sm ${phone ? "right-3 bottom-3 left-3 w-auto" : "top-3 left-3"}`}
    >
      <div className="mb-2 flex items-center justify-between">
        <h2 id="cut-heading" className="font-semibold text-fg">
          {t("cut.title")}
        </h2>
        <label className="flex items-center gap-2 text-xs text-fg-muted">
          <input
            type="checkbox"
            className="accent-accent"
            checked={cut.active}
            onChange={(e) => {
              setCut({ active: e.target.checked });
              if (e.target.checked) useToolsStore.getState().frameCut();
            }}
            data-testid="cut-on"
          />
          {t("cut.on")}
        </label>
        <button
          type="button"
          aria-label={t(collapsed ? "cut.expand" : "cut.collapse")}
          aria-expanded={!collapsed}
          onClick={() => setCollapsed(!collapsed)}
          className="inline-flex size-8 items-center justify-center rounded-control text-fg-muted hover:bg-surface-3 hover:text-fg"
          data-testid="cut-collapse"
        >
          {collapsed ? (
            <ChevronUp size={14} aria-hidden="true" />
          ) : (
            <ChevronDown size={14} aria-hidden="true" />
          )}
        </button>
        <button
          type="button"
          aria-label={t("cut.close")}
          onClick={() => useToolsStore.getState().setCutPanel(false)}
          className="inline-flex size-8 items-center justify-center rounded-control text-fg-muted hover:bg-surface-3 hover:text-fg"
        >
          <X size={14} aria-hidden="true" />
        </button>
      </div>
      <div
        role="radiogroup"
        aria-label={t("cut.direction")}
        className="mb-2 grid grid-cols-3 gap-1"
      >
        {AXES.map((a) => (
          <button
            key={a}
            type="button"
            role="radio"
            aria-checked={cut.axis === a}
            onClick={() => {
              setCut({
                axis: a,
                active: true,
                ...(a !== cut.axis ? { position: CUT_START[a] } : {}),
              });
              useToolsStore.getState().frameCut();
            }}
            className="h-8 rounded-control border border-border text-xs text-fg-muted aria-checked:border-accent aria-checked:bg-accent-soft aria-checked:text-accent hover:text-fg"
            data-testid={`cut-${a}`}
          >
            {t(`cut.${a}`)}
          </button>
        ))}
      </div>
      {!collapsed && (
        <>
          <label className="mb-2 block">
            <span className="mb-1 flex justify-between text-xs text-fg-subtle">
              {t("cut.position")}
              <span className="tabular-nums">{pct(cut.position)}%</span>
            </span>
            <input
              type="range"
              min={0}
              max={100}
              step={CUT_STEP * 100}
              value={pct(cut.position)}
              onChange={(e) => setCut({ position: Number(e.target.value) / 100, active: true })}
              className="w-full accent-accent"
              data-testid="cut-position"
            />
          </label>
          {/* Four buttons on sagittal (with Midline) sit two by two, so none is cramped (owner
              review 10); three sit in one row. */}
          <div
            className={`mb-2 grid gap-1.5 ${cut.axis === "sagittal" ? "grid-cols-2" : "grid-cols-3"}`}
          >
            <button
              type="button"
              onClick={() => setCut({ flip: !cut.flip })}
              aria-pressed={cut.flip}
              className="inline-flex h-8 min-w-0 items-center justify-center whitespace-nowrap px-2 gap-1.5 rounded-control border border-border text-xs text-fg-muted hover:text-fg aria-pressed:border-accent aria-pressed:text-accent"
              data-testid="cut-flip"
            >
              <ArrowLeftRight size={13} aria-hidden="true" />
              {t("cut.flip")}
            </button>
            {cut.axis === "sagittal" && (
              <button
                type="button"
                onClick={() => setCut({ position: 0.5, active: true })}
                aria-pressed={cut.position === 0.5}
                className="inline-flex h-8 min-w-0 items-center justify-center whitespace-nowrap px-2 rounded-control border border-border text-xs text-fg-muted hover:text-fg aria-pressed:border-accent aria-pressed:text-accent"
                data-testid="cut-midline"
              >
                {t("cut.midline")}
              </button>
            )}
            <button
              type="button"
              onClick={() => useToolsStore.getState().frameCut()}
              title={t("cut.frameHint")}
              className="inline-flex h-8 min-w-0 items-center justify-center whitespace-nowrap px-2 gap-1.5 rounded-control border border-border text-xs text-fg-muted hover:text-fg"
              data-testid="cut-frame"
            >
              <Scan size={13} aria-hidden="true" />
              {t("cut.frame")}
            </button>
            <button
              type="button"
              onClick={() => useToolsStore.getState().resetCut()}
              className="inline-flex h-8 min-w-0 items-center justify-center whitespace-nowrap px-2 gap-1.5 rounded-control border border-border text-xs text-fg-muted hover:text-fg"
              data-testid="cut-reset"
            >
              <RotateCcw size={13} aria-hidden="true" />
              {t("cut.reset")}
            </button>
          </div>
          {shown.length > 1 && (
            <fieldset>
              <legend className="mb-1 text-xs text-fg-subtle">{t("cut.systems")}</legend>
              <ul
                ref={list}
                className={`grid gap-0.5 ${phone ? "max-h-16 grid-cols-2 overflow-y-auto" : "grid-cols-1"}`}
                style={
                  scrolls
                    ? { maskImage: "linear-gradient(to bottom, black 70%, transparent)" }
                    : undefined
                }
              >
                {shown.map((s) => (
                  <li key={s.id}>
                    <label className="flex min-h-7 items-center gap-2 text-xs text-fg-muted">
                      <input
                        type="checkbox"
                        className="accent-accent"
                        checked={isCut(s.id)}
                        onChange={(e) => toggleSystem(s.id, e.target.checked)}
                        data-testid={`cut-system-${s.id}`}
                      />
                      {localize(s.name)}
                    </label>
                  </li>
                ))}
              </ul>
              {scrolls && (
                <p
                  className="mt-0.5 text-right text-[11px] text-fg-subtle"
                  data-testid="cut-systems-scroll"
                >
                  {t("cut.systemsScroll")} ↓
                </p>
              )}
            </fieldset>
          )}
          <p className="mt-2 text-[11px] leading-snug text-fg-subtle" data-testid="cut-note">
            {t("cut.note")} {t("cut.oneAtATime")}
          </p>
        </>
      )}
    </section>
  );
}
