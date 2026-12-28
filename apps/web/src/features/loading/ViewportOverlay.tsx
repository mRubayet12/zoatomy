import { useEffect, useMemo } from "react";
import { AlertTriangle } from "lucide-react";
import { getCatalogIndex } from "@/data/catalogIndex";
import { localize, t } from "@/i18n/t";
import { summarizeLoading, useLoadingStore } from "@/state/loadingStore";
import { useSelectionStore } from "@/state/selectionStore";
import { useSpeciesStore } from "@/state/speciesStore";
import { useUiStore } from "@/state/uiStore";
import { Button } from "@/ui/components/Button";

/**
 * Unobtrusive in-viewport overlays: load progress, chunk errors with retry, renderer problems,
 * notices, and the aria-live announcement of the selection (CLAUDE.md §3.5, §3.7).
 */
export function ViewportOverlay() {
  const chunks = useLoadingStore((s) => s.chunks);
  const fatal = useLoadingStore((s) => s.fatal);
  const retry = useLoadingStore((s) => s.retry);
  const notice = useUiStore((s) => s.notice);
  const showNotice = useUiStore((s) => s.showNotice);
  const { loading, errors, fraction } = summarizeLoading(chunks);

  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(() => showNotice(null), 6000);
    return () => clearTimeout(id);
  }, [notice, showNotice]);

  return (
    <>
      {loading && (
        <div className="pointer-events-none absolute inset-x-0 top-0">
          <div
            className="h-0.5 bg-accent transition-[width] duration-200"
            style={{ width: `${Math.max(4, fraction * 100)}%` }}
          />
          <div
            className="mt-3 text-center text-xs text-fg-muted"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(fraction * 100)}
          >
            {t("viewport.loadingProgress", { percent: Math.round(fraction * 100) })}
          </div>
        </div>
      )}
      {(errors > 0 || fatal) && (
        <div
          className="pointer-events-auto absolute top-4 left-1/2 flex max-w-md -translate-x-1/2 items-start gap-3 glass animate-enter rounded-panel px-4 py-3 text-sm"
          role="alert"
        >
          <AlertTriangle size={16} className="mt-0.5 shrink-0 text-warning" aria-hidden="true" />
          <p className="flex-1 text-fg">{fatal ?? t("viewport.chunkErrors")}</p>
          {!fatal && <Button onClick={retry}>{t("action.retry")}</Button>}
        </div>
      )}
      {notice && (
        <div
          className="pointer-events-none absolute top-4 left-1/2 -translate-x-1/2 glass animate-enter rounded-pill px-4 py-1.5 text-xs text-fg-muted"
          role="status"
        >
          {notice}
        </div>
      )}
      <SelectionAnnouncer />
      <p id="viewport-keys" className="sr-only">
        {t("viewport.keys")}
      </p>
    </>
  );
}

function SelectionAnnouncer() {
  const catalog = useSpeciesStore((s) => s.catalog);
  const id = useSelectionStore((s) => s.selectedIds[0]);
  const index = useMemo(() => (catalog ? getCatalogIndex(catalog) : null), [catalog]);
  const name = id && index ? localize(index.get(id)?.names.preferred) : "";
  return (
    <div className="sr-only" aria-live="polite" aria-atomic="true">
      {name ? t("viewport.selected", { name }) : ""}
    </div>
  );
}
