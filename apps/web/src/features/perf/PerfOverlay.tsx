import { usePerfStore } from "@/state/perfStore";
import { effectiveQuality, useSettingsStore } from "@/state/settingsStore";

/** Developer performance overlay, shown with `?perf=1` (CLAUDE.md §8.5). Not translated on purpose. */
export function PerfOverlay() {
  const s = usePerfStore((st) => st.stats);
  const quality = useSettingsStore((st) => effectiveQuality(st));
  if (!s) return null;
  const rows: [string, string | number][] = [
    ["FPS", s.fps || "idle"],
    ["frame ms", s.frameMs],
    ["p95 ms", s.p95Ms],
    ["draw calls", s.calls],
    ["triangles", s.triangles.toLocaleString("en")],
    ["geometries", s.geometries],
    ["textures", s.textures],
    ["programs", s.programs],
    ["DPR", s.dpr],
    ["structures", s.structures],
    ["LOD (light)", s.lodActive],
    ["quality", quality],
  ];
  return (
    <div
      className="pointer-events-none absolute top-3 left-3 rounded-control border border-border bg-surface/90 px-3 py-2 font-mono text-[11px] leading-4 text-fg-muted tabular-nums shadow-floating"
      data-testid="perf-overlay"
    >
      {rows.map(([k, v]) => (
        <div key={k} className="flex justify-between gap-4">
          <span>{k}</span>
          <span className="text-fg">{v}</span>
        </div>
      ))}
    </div>
  );
}
