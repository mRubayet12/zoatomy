import { useRef, type KeyboardEvent, type PointerEvent } from "react";

interface ResizeHandleProps {
  label: string;
  /** Which side of the handle the panel is on; dragging away from it grows the panel. */
  side: "left" | "right";
  value: number;
  min: number;
  max: number;
  /** Width restored on double-click. */
  defaultValue?: number;
  onChange: (width: number) => void;
  /** Called with true while dragging (callers pause width animations). */
  onDragChange?: (dragging: boolean) => void;
}

/** A keyboard-accessible vertical splitter (WAI-ARIA window splitter pattern). */
export function ResizeHandle({
  label,
  side,
  value,
  min,
  max,
  defaultValue,
  onChange,
  onDragChange,
}: ResizeHandleProps) {
  const clamp = (w: number) => Math.min(max, Math.max(min, w));
  const start = useRef<{ x: number; w: number } | null>(null);
  const dir = side === "left" ? 1 : -1;

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    start.current = { x: e.clientX, w: value };
    onDragChange?.(true);
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!start.current) return;
    onChange(clamp(start.current.w + (e.clientX - start.current.x) * dir));
  };
  const onPointerUp = () => {
    start.current = null;
    onDragChange?.(false);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 40 : 10;
    if (e.key === "ArrowLeft") onChange(clamp(value - step * dir));
    else if (e.key === "ArrowRight") onChange(clamp(value + step * dir));
    else if (e.key === "Home") onChange(min);
    else if (e.key === "End") onChange(max);
    else return;
    e.preventDefault();
  };

  // A focusable role="separator" is the WAI-ARIA window splitter pattern, which jsx-a11y doesn't model.
  /* eslint-disable jsx-a11y/no-noninteractive-element-interactions, jsx-a11y/no-noninteractive-tabindex */
  return (
    <div
      role="separator"
      aria-label={label}
      aria-orientation="vertical"
      aria-valuenow={Math.round(value)}
      aria-valuemin={min}
      aria-valuemax={max}
      tabIndex={0}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onKeyDown={onKeyDown}
      onDoubleClick={() => defaultValue !== undefined && onChange(defaultValue)}
      title={label}
      className="group relative z-10 w-1 shrink-0 cursor-col-resize bg-border outline-none transition-colors duration-150 hover:bg-accent focus-visible:bg-accent"
    >
      {/* Wider hit area than the 1 px line. */}
      <span className="absolute inset-y-0 -right-2 -left-2" />
      {/* Grip, so the handle can be found without hunting for the line. */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-1/2 h-8 w-1 -translate-x-1/2 -translate-y-1/2 rounded-pill bg-border-strong transition-colors duration-150 group-hover:bg-accent group-focus-visible:bg-accent"
      />
    </div>
  );
  /* eslint-enable jsx-a11y/no-noninteractive-element-interactions, jsx-a11y/no-noninteractive-tabindex */
}
