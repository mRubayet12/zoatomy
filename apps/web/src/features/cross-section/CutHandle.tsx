import { useEffect, useRef } from "react";
import { MoveVertical } from "lucide-react";
import { t } from "@/i18n/t";
import { useCutHandleStore } from "@/state/cutHandleStore";
import { useToolsStore } from "@/state/toolsStore";

/**
 * The cross-section plane's drag handle (ADR 0035): drawn beside the cut on screen; drag it
 * (mouse, pen or touch) to move the plane along its normal. A keyboard slider too: arrow keys
 * move it (Shift: faster), Home/End go to the ends. It takes the pointer before the camera does.
 */
export function CutHandle() {
  const active = useToolsStore((s) => s.cut.active);
  const position = useToolsStore((s) => s.cut.position);
  const ref = useRef<HTMLButtonElement>(null);
  const drag = useRef<{ x: number; y: number; start: number } | null>(null);

  useEffect(() => {
    const place = (h: ReturnType<typeof useCutHandleStore.getState>) => {
      const el = ref.current;
      if (!el) return;
      el.style.visibility = h.on ? "visible" : "hidden";
      el.style.transform = `translate(${h.x}px, ${h.y}px) translate(-50%, -50%) rotate(${Math.atan2(h.ny, h.nx) + Math.PI / 2}rad)`;
    };
    place(useCutHandleStore.getState());
    return useCutHandleStore.subscribe(place);
  }, [active]);

  if (!active) return null;
  const set = (p: number) =>
    useToolsStore.getState().setCut({ position: Math.min(1, Math.max(0, p)) });
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      <button
        ref={ref}
        type="button"
        role="slider"
        aria-label={t("cut.handle")}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(position * 100)}
        aria-orientation="vertical"
        data-testid="cut-handle"
        className="pointer-events-auto absolute top-0 left-0 flex size-11 touch-none items-center justify-center rounded-full border-2 border-accent bg-label-bg text-accent shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = {
            x: e.clientX,
            y: e.clientY,
            start: useToolsStore.getState().cut.position,
          };
          useToolsStore.getState().setCutDragging(true);
          e.stopPropagation();
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          const h = useCutHandleStore.getState();
          const along = (e.clientX - d.x) * h.nx + (e.clientY - d.y) * h.ny;
          set(d.start + along / h.pxPerUnit);
        }}
        onPointerUp={(e) => {
          drag.current = null;
          e.currentTarget.releasePointerCapture(e.pointerId);
          useToolsStore.getState().setCutDragging(false);
        }}
        onKeyDown={(e) => {
          const step = e.shiftKey ? 0.05 : 0.01;
          const p = useToolsStore.getState().cut.position;
          if (e.key === "ArrowUp" || e.key === "ArrowRight") set(p + step);
          else if (e.key === "ArrowDown" || e.key === "ArrowLeft") set(p - step);
          else if (e.key === "Home") set(0);
          else if (e.key === "End") set(1);
          else return;
          e.preventDefault();
          e.stopPropagation();
        }}
      >
        <MoveVertical size={18} aria-hidden="true" />
      </button>
    </div>
  );
}
