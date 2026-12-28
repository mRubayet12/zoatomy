import { useEffect, useMemo, useRef, useState } from "react";
import { getCatalogIndex } from "@/data/catalogIndex";
import { localize } from "@/i18n/t";
import { useSelectionStore } from "@/state/selectionStore";
import { useSpeciesStore } from "@/state/speciesStore";
import { motion } from "@/ui/tokens/motion";

/** Name tooltip next to the pointer for the hovered structure, after a 150 ms delay (FR-SEL-02). */
export function HoverTooltip() {
  // Pointer hover only; search previews highlight in 3D without a tooltip.
  const hoveredId = useSelectionStore((s) => (s.hoverSource === "pointer" ? s.hoveredId : null));
  const catalog = useSpeciesStore((s) => s.catalog);
  const index = useMemo(() => (catalog ? getCatalogIndex(catalog) : null), [catalog]);
  const [shown, setShown] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const pos = useRef({ x: 0, y: 0 });

  useEffect(() => {
    const move = (e: PointerEvent) => {
      pos.current = { x: e.clientX, y: e.clientY };
      if (ref.current)
        ref.current.style.transform = `translate(${e.clientX + 14}px, ${e.clientY + 16}px)`;
    };
    window.addEventListener("pointermove", move);
    return () => window.removeEventListener("pointermove", move);
  }, []);

  useEffect(() => {
    setShown(null);
    if (!hoveredId) return;
    const t = setTimeout(() => setShown(hoveredId), motion.hoverDelayMs);
    return () => clearTimeout(t);
  }, [hoveredId]);

  const name = shown && index ? localize(index.get(shown)?.names.preferred) : "";
  if (!name) return null;
  return (
    <div
      ref={ref}
      aria-hidden="true"
      className="glass-strong pointer-events-none fixed top-0 left-0 z-40 rounded-control px-2 py-1 text-xs font-medium text-fg"
      style={{ transform: `translate(${pos.current.x + 14}px, ${pos.current.y + 16}px)` }}
      data-testid="hover-tooltip"
    >
      {name}
    </div>
  );
}
