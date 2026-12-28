import { useEffect, useMemo, useRef } from "react";
import { localize, t } from "@/i18n/t";
import {
  AXES,
  FACE_MIN_FACING,
  FACE_TRANSFORM,
  axisOf,
  cubeMatrix3d,
  faceFacing,
  type Axis,
} from "@/lib/viewCube";
import { useCameraStore } from "@/state/cameraStore";
import { useUiStore } from "@/state/uiStore";
import { useSpeciesStore } from "@/state/speciesStore";

const SIZE = 46;

/**
 * Orientation cube (CLAUDE.md §3.1). Faces are the species' predefined views (from data), so a
 * human shows A/P/L/R/S/I and other species show their own directions. Clicking a face animates
 * to that view. The cube follows the camera through a transient store subscription (no React
 * re-render per frame).
 */
export function ViewCube() {
  const views = useSpeciesStore((s) => s.catalog?.manifest.views);
  // Phones get the views from the toolbar's "More" menu instead (§3.2).
  const phone = useUiStore((s) => s.layout === "phone");
  const cubeRef = useRef<HTMLDivElement>(null);
  const faces = useMemo(() => {
    const out: { axis: Axis; viewId: string; short: string; label: string }[] = [];
    for (const v of views ?? []) {
      const axis = axisOf(v.direction);
      if (!axis) continue;
      const label = localize(v.label);
      out.push({ axis, viewId: v.id, short: v.short ?? label.slice(0, 1), label });
    }
    return out;
  }, [views]);

  useEffect(() => {
    const apply = (q: readonly [number, number, number, number]) => {
      const cube = cubeRef.current;
      if (!cube) return;
      cube.style.transform = cubeMatrix3d(q);
      // Faces turned away are hidden here, not only by CSS backface-visibility: WebKit flattens the
      // cube (the drop-shadow filter) and drew the posterior face, mirrored, over the anterior one
      // (owner review 11). Faces turned mostly away are slivers: no click or Tab target (their
      // views stay in the Views menu and on keys 1–6).
      for (const el of cube.querySelectorAll<HTMLElement>("[data-axis]")) {
        const facing = faceFacing(q, el.dataset.axis as Axis);
        const shown = facing > 0.02 ? "1" : "0";
        if (el.dataset.shown !== shown) {
          // Written only on change: this runs on every camera move.
          el.dataset.shown = shown;
          el.style.visibility = shown === "1" ? "" : "hidden";
        }
        if (!(el instanceof HTMLButtonElement)) continue;
        const on = facing >= FACE_MIN_FACING;
        if (el.dataset.facing === String(on)) continue;
        el.dataset.facing = String(on);
        el.tabIndex = on ? 0 : -1;
        el.style.pointerEvents = on ? "" : "none";
        if (on) el.removeAttribute("aria-hidden");
        else el.setAttribute("aria-hidden", "true");
      }
    };
    apply(useCameraStore.getState().orientation);
    return useCameraStore.subscribe((s, p) => {
      if (s.orientation !== p.orientation) apply(s.orientation);
    });
  }, [faces]);

  if (!faces.length) return null;
  const request = useCameraStore.getState().request;
  if (phone) return null;
  return (
    <div
      role="group"
      aria-label={t("viewcube.label")}
      className="pointer-events-auto absolute right-5 bottom-5 [filter:drop-shadow(var(--shadow-cube))]"
      style={{ width: SIZE, height: SIZE, perspective: 400 }}
    >
      <div
        ref={cubeRef}
        className="relative h-full w-full"
        style={{ transformStyle: "preserve-3d" }}
      >
        {(Object.keys(AXES) as Axis[]).map((axis) => {
          const f = faces.find((x) => x.axis === axis);
          const style = {
            transform: `${FACE_TRANSFORM[axis]} translateZ(${SIZE / 2}px)`,
            backfaceVisibility: "hidden" as const,
          };
          return f ? (
            <button
              key={axis}
              type="button"
              data-axis={axis}
              title={f.label}
              aria-label={`${f.short} – ${t("viewcube.face", { view: f.label })}`}
              onClick={() => request({ type: "view", viewId: f.viewId })}
              className="absolute inset-0 flex items-center justify-center rounded-[7px] border border-white/10 bg-cube-face text-[10px] font-semibold tracking-wide text-fg-muted shadow-inset-top transition-colors duration-150 hover:bg-accent/25 hover:text-accent focus-visible:text-accent"
              style={style}
            >
              {f.short}
            </button>
          ) : (
            <div
              key={axis}
              data-axis={axis}
              aria-hidden="true"
              className="absolute inset-0 rounded-[7px] border border-white/6 bg-cube-blank"
              style={style}
            />
          );
        })}
      </div>
    </div>
  );
}
