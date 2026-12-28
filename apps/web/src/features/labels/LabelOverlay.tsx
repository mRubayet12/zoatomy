import { useEffect, useRef } from "react";
import { t } from "@/i18n/t";
import { leaderEnd } from "@/lib/labelLayout";
import { useLabelsStore, type LabelScreen } from "@/state/labelsStore";
import { useSelectionStore } from "@/state/selectionStore";
import { useUiStore } from "@/state/uiStore";

/**
 * Labels with leader lines over the viewport (ADR 0034, FR-EXP-06). Buttons: clicking one selects
 * its structure, like clicking it in 3D. Positions follow the camera through a transient store
 * subscription (no React re-render per frame).
 */
export function LabelOverlay() {
  const items = useLabelsStore((s) => s.items);
  const enabled = useLabelsStore((s) => s.enabled);
  const selected = useSelectionStore((s) => s.selectedIds);
  const phone = useUiStore((s) => s.layout === "phone");
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const lines = useRef(new Map<string, SVGLineElement>());
  const dots = useRef(new Map<string, SVGCircleElement>());
  const shadows = useRef(new Map<string, SVGLineElement>());

  useEffect(() => {
    const place = (screen: LabelScreen) => {
      for (const it of useLabelsStore.getState().items) {
        const p = screen[it.id];
        const b = buttons.current.get(it.id);
        const l = lines.current.get(it.id);
        const d = dots.current.get(it.id);
        const sh = shadows.current.get(it.id);
        if (!b || !l || !d || !sh) continue;
        const on = !!p?.on;
        b.style.visibility =
          l.style.visibility =
          d.style.visibility =
          sh.style.visibility =
            on ? "visible" : "hidden";
        if (!p || !on) continue;
        const box = { x: p.x + it.dx, y: p.y + it.dy, w: it.w, h: it.h };
        b.style.transform = `translate(${box.x}px, ${box.y}px)`;
        // Leader line from the anchor to the label's edge nearest it.
        const [ex, ey] = leaderEnd(box, it.side, p.x, p.y);
        for (const line of [sh, l]) {
          line.setAttribute("x1", String(p.x));
          line.setAttribute("y1", String(p.y));
          line.setAttribute("x2", String(ex));
          line.setAttribute("y2", String(ey));
        }
        d.setAttribute("cx", String(p.x));
        d.setAttribute("cy", String(p.y));
      }
    };
    place(useLabelsStore.getState().screen);
    return useLabelsStore.subscribe((s, prev) => {
      if (s.screen !== prev.screen || s.items !== prev.items) place(s.screen);
    });
  }, [items]);

  if (!enabled || !items.length) return null;
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" data-testid="labels">
      <svg className="absolute inset-0 size-full" aria-hidden="true">
        {items.map((it) => (
          <g key={it.id}>
            <line
              ref={(el) => {
                if (el) shadows.current.set(it.id, el);
                else shadows.current.delete(it.id);
              }}
              stroke="var(--color-label-shadow)"
              strokeWidth={3}
              strokeLinecap="round"
            />
            <line
              ref={(el) => {
                if (el) lines.current.set(it.id, el);
                else lines.current.delete(it.id);
              }}
              stroke="var(--color-label-line)"
              strokeWidth={1}
            />
            <circle
              ref={(el) => {
                if (el) dots.current.set(it.id, el);
                else dots.current.delete(it.id);
              }}
              r={3}
              fill="var(--color-label-dot)"
              stroke="var(--color-label-shadow)"
              strokeWidth={1.5}
            />
          </g>
        ))}
      </svg>
      <ul aria-label={t("labels.list")} className="absolute inset-0">
        {items.map((it) => (
          <li key={it.id}>
            <button
              type="button"
              ref={(el) => {
                if (el) buttons.current.set(it.id, el);
                else buttons.current.delete(it.id);
              }}
              onClick={() => useSelectionStore.getState().select([it.target])}
              aria-pressed={selected.includes(it.target)}
              style={{ width: it.w, height: it.h }}
              className={`pointer-events-auto absolute top-0 left-0 rounded-control border border-white/10 bg-label-bg px-2 text-center font-medium text-fg ${it.text.includes("\n") ? "leading-4 whitespace-pre-line" : "truncate whitespace-nowrap"} shadow-sm will-change-transform transition-colors duration-100 hover:border-accent/60 hover:text-white focus-visible:outline-2 focus-visible:outline-accent aria-pressed:border-accent aria-pressed:text-accent ${phone ? "text-[13px]" : "text-xs"}`}
              data-testid="label"
            >
              {it.text}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
