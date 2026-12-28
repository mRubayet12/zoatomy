import { useEffect, useState } from "react";
import { Dialog } from "radix-ui";
import { ExternalLink, X } from "lucide-react";
import type { Attributions } from "@zoatomy/anatomy-schema";
import { loadAttributions } from "@/data/speciesRepository";
import { t } from "@/i18n/t";
import { useSpeciesStore } from "@/state/speciesStore";
import { useUiStore } from "@/state/uiStore";
import { licenseLabel } from "./licenseLabel";

/**
 * Attributions (CLAUDE.md §6.8, FR-INFO-05): every 3D source and every source of names and notes,
 * generated from the asset registry and sources.yaml at build time, so it can't go out of date.
 * Full screen on phones. Opened from Help or with #attributions.
 */
export function AttributionsDialog() {
  const open = useUiStore((s) => s.attributionsOpen);
  const setOpen = useUiStore((s) => s.setAttributionsOpen);
  const index = useSpeciesStore((s) => s.index);
  const speciesId = useSpeciesStore((s) => s.activeSpeciesId);
  const sources = useSpeciesStore((s) => s.catalog?.sources);
  const [data, setData] = useState<Attributions | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!open || data) return;
    const entry = index?.species.find((s) => s.id === speciesId);
    if (!entry) return;
    let cancelled = false;
    loadAttributions(entry)
      .then((a) => !cancelled && setData(a))
      .catch(() => !cancelled && setError(true));
    return () => {
      cancelled = true;
    };
  }, [open, data, index, speciesId]);

  // Keep #attributions in the address bar while open, so the page can be linked.
  useEffect(() => {
    const has = location.hash === "#attributions";
    if (open && !has)
      history.replaceState(null, "", `${location.pathname}${location.search}#attributions`);
    if (!open && has) history.replaceState(null, "", `${location.pathname}${location.search}`);
  }, [open]);

  const link = (href: string | undefined, text: string) =>
    href ? (
      <a
        href={href}
        target="_blank"
        rel="noreferrer noopener"
        className="inline-flex items-center gap-1 text-accent underline-offset-2 hover:underline focus-visible:rounded focus-visible:outline-2 focus-visible:outline-accent"
      >
        {text}
        <ExternalLink size={12} aria-hidden="true" />
      </a>
    ) : (
      <span>{text}</span>
    );

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 animate-[enter_160ms_ease-out_both] bg-black/45 backdrop-blur-[2px]" />
        <Dialog.Content
          className="fixed inset-0 z-50 overflow-y-auto p-4 glass-strong sm:top-1/2 sm:left-1/2 sm:inset-auto sm:max-h-[85vh] sm:w-[min(720px,calc(100vw-32px))] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-panel sm:p-6 animate-pop data-[state=closed]:animate-none"
          data-testid="attributions"
        >
          <div className="mb-3 flex items-center justify-between gap-3">
            <Dialog.Title className="text-base font-semibold text-fg">
              {t("attributions.title")}
            </Dialog.Title>
            <Dialog.Close
              aria-label={t("attributions.close")}
              className="inline-flex size-10 shrink-0 items-center justify-center rounded-control text-fg-muted hover:bg-surface-3 hover:text-fg sm:size-8"
            >
              <X size={16} aria-hidden="true" />
            </Dialog.Close>
          </div>
          <Dialog.Description className="mb-5 text-sm text-fg-muted">
            {t("attributions.intro")}
          </Dialog.Description>

          <h3 className="mb-2 text-xs font-semibold tracking-wide text-fg-subtle uppercase">
            {t("attributions.models")}
          </h3>
          {error && <p className="text-sm text-fg-muted">{t("attributions.error")}</p>}
          {!data && !error && <p className="text-sm text-fg-muted">{t("attributions.loading")}</p>}
          <ul className="mb-6 space-y-4">
            {data?.assets.map((a) => (
              <li
                key={a.id}
                className="rounded-control border border-border p-3 text-sm"
                data-testid="attribution-asset"
              >
                <p className="font-medium text-fg">{link(a.url, a.title ?? a.attribution)}</p>
                <dl className="mt-2 grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-[max-content_1fr]">
                  <dt className="text-fg-subtle">{t("attributions.authors")}</dt>
                  <dd className="text-fg-muted">{a.author}</dd>
                  <dt className="text-fg-subtle">{t("attributions.license")}</dt>
                  <dd className="text-fg-muted">{link(a.licenseUrl, licenseLabel(a.license))}</dd>
                  {a.adaptedLicense && (
                    <>
                      <dt className="text-fg-subtle">{t("attributions.adapted")}</dt>
                      <dd className="text-fg-muted">
                        {link(a.adaptedLicenseUrl, licenseLabel(a.adaptedLicense))}{" "}
                        {a.shareAlike ? t("attributions.shareAlike") : ""}
                      </dd>
                    </>
                  )}
                  <dt className="text-fg-subtle">{t("attributions.credit")}</dt>
                  <dd className="text-fg-muted">{a.attribution}</dd>
                  <dt className="text-fg-subtle">{t("attributions.used")}</dt>
                  <dd className="text-fg-muted">
                    {t("attributions.structures", { count: a.structures.length })}
                  </dd>
                </dl>
                <details className="mt-2">
                  <summary className="cursor-pointer text-fg-subtle hover:text-fg">
                    {t("attributions.changes")}
                  </summary>
                  <p className="mt-1 text-fg-muted">{a.modifications}</p>
                </details>
              </li>
            ))}
          </ul>

          <h3 className="mb-2 text-xs font-semibold tracking-wide text-fg-subtle uppercase">
            {t("attributions.names")}
          </h3>
          <ul className="mb-6 space-y-2 text-sm" data-testid="attribution-sources">
            {sources?.map((s) => (
              <li key={s.id}>
                <span className="text-fg">{link(s.url, s.title)}</span>
                {s.license ? (
                  <span className="text-fg-muted"> · {licenseLabel(s.license)}</span>
                ) : null}
                {s.citation ? (
                  <span className="block text-xs text-fg-subtle" data-testid="attribution-citation">
                    {t("attributions.cite")} {s.citation}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
          {/* No licence is stated for the app's own code (owner review 10: not chosen yet). */}
          <p className="text-xs text-fg-subtle">
            {t("attributions.code")}{" "}
            <a
              href={`${import.meta.env.BASE_URL}third-party-notices.txt`}
              target="_blank"
              rel="noreferrer"
              className="underline hover:text-fg"
              data-testid="third-party-notices"
            >
              {t("attributions.notices")}
            </a>
            .
          </p>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
