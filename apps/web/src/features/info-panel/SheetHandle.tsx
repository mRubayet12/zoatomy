import { useRef, type PointerEvent } from "react";
import { t } from "@/i18n/t";
import { sheetHeight, useUiStore, type SheetState } from "@/state/uiStore";

const ORDER: SheetState[] = ["peek", "half", "full"];

export { sheetHeight };

/** Nearest sheet state for a dragged height. Pure. */
export function snapSheet(height: number, available: number): SheetState {
  let best: SheetState = "peek";
  let bestD = Infinity;
  for (const s of ORDER) {
    const d = Math.abs(sheetHeight(s, available) - height);
    if (d < bestD) [best, bestD] = [s, d];
  }
  return best;
}

interface SheetHandleProps {
  /** Live height while dragging (null when not dragging). */
  onDrag: (height: number | null) => void;
  available: number;
}

/**
 * Drag handle of the phone info sheet (CLAUDE.md §3.2: peek / half / full). Drag to resize (snaps on
 * release); click, Enter or Space steps to the next height. Swiping below peek closes the sheet.
 */
export function SheetHandle({ onDrag, available }: SheetHandleProps) {
  const sheet = useUiStore((s) => s.sheet);
  const start = useRef<{ y: number; h: number; moved: boolean } | null>(null);
  /** The click that follows a drag must not also step the sheet. */
  const dragged = useRef(false);

  const onPointerDown = (e: PointerEvent<HTMLButtonElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    start.current = { y: e.clientY, h: sheetHeight(sheet, available), moved: false };
    dragged.current = false;
  };
  const onPointerMove = (e: PointerEvent<HTMLButtonElement>) => {
    if (!start.current) return;
    const dy = e.clientY - start.current.y;
    if (Math.abs(dy) > 4) start.current.moved = true;
    if (start.current.moved) onDrag(Math.max(40, Math.min(available - 12, start.current.h - dy)));
  };
  const onPointerUp = (e: PointerEvent<HTMLButtonElement>) => {
    const s = start.current;
    start.current = null;
    onDrag(null);
    if (!s?.moved) return; // a tap: handled by onClick
    dragged.current = true;
    const h = s.h - (e.clientY - s.y);
    const ui = useUiStore.getState();
    if (h < sheetHeight("peek", available) * 0.6) ui.setPanelOpen("info", false);
    else ui.setSheet(snapSheet(h, available));
  };

  return (
    <button
      type="button"
      aria-label={t("sheet.resize")}
      data-testid="sheet-handle"
      data-sheet={sheet}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onClick={() => {
        if (dragged.current) {
          dragged.current = false;
          return;
        }
        const next = ORDER[(ORDER.indexOf(sheet) + 1) % ORDER.length]!;
        useUiStore.getState().setSheet(next);
      }}
      className="flex h-6 w-full shrink-0 cursor-grab touch-none items-center justify-center outline-none focus-visible:ring-2 focus-visible:ring-accent"
    >
      <span aria-hidden="true" className="h-1 w-10 rounded-pill bg-white/25" />
    </button>
  );
}
