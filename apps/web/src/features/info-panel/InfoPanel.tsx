import { pairPartner } from "@/lib/pairPartner";
import { useMemo, useState } from "react";
import { ChevronRight, Crosshair, EyeOff, Link2, Eye, ListTree, Focus } from "lucide-react";
import { getCatalogIndex } from "@/data/catalogIndex";
import { localize, t } from "@/i18n/t";
import { useCameraStore } from "@/state/cameraStore";
import { useSelectionStore } from "@/state/selectionStore";
import { useSpeciesStore } from "@/state/speciesStore";
import { useUiStore } from "@/state/uiStore";
import { useVisibilityStore } from "@/state/visibilityStore";
import { Button } from "@/ui/components/Button";
import { Chip } from "@/ui/components/Chip";
import { useGoTo } from "../navigation/useGoTo";
import { NodeOpacity } from "../tree/NodeOpacity";
import { useNodeVisibility } from "../tree/useNodeVisibility";

/** Information about the selected structure (FR-INFO-01..05). */
/** A licence ID as people read it (e.g. CC-BY-SA-4.0 → CC BY-SA 4.0). */
function licenceName(id: string): string {
  if (!id.startsWith("CC-")) return id;
  return id
    .replace(/-/g, " ")
    .replace(/\b(BY|NC) (SA|NC|ND)\b/g, "$1-$2")
    .replace(/\b(NC) (SA)\b/g, "$1-$2");
}

export function InfoPanel() {
  const catalog = useSpeciesStore((s) => s.catalog);
  const descriptions = useSpeciesStore((s) => s.descriptions);
  const index = useMemo(() => (catalog ? getCatalogIndex(catalog) : null), [catalog]);
  const selectedIds = useSelectionStore((s) => s.selectedIds);
  const select = useSelectionStore((s) => s.select);
  const request = useCameraStore((s) => s.request);
  const { isVisible, setVisible, opacityOf, hasOwnOpacity, setOpacity } = useNodeVisibility(index);
  const [copied, setCopied] = useState(false);
  const goTo = useGoTo();
  const isolated = useVisibilityStore((v) => v.isolation.active);

  const id = selectedIds[0];
  const s = id && index ? index.get(id) : undefined;

  if (!index || !s || !id) {
    return (
      <div className="animate-enter p-5">
        <h2 className="text-base font-semibold text-fg">{t("info.empty.title")}</h2>
        <p className="mt-1 text-sm text-fg-muted">{t("info.empty.body")}</p>
      </div>
    );
  }

  const name = localize(s.names.preferred);
  const leaves = index.leaves(id);
  const path = index.path(id);
  const parentId = path.length > 1 ? path[path.length - 2] : undefined;
  const children = index.children(id);
  // Typed relations (FR-INFO-03, FR-REL-02): outgoing by type label; incoming (asymmetric types
  // only, since symmetric ones are already expanded both ways) by the inverse label.
  const relationGroups = new Map<string, string[]>();
  for (const rt of catalog!.manifest.relationTypes) {
    const out = catalog!.relations
      .filter((r) => r.from === id && r.type === rt.id)
      .map((r) => r.to as string);
    if (out.length) relationGroups.set(localize(rt.label), out);
    if (!rt.symmetric) {
      const inc = catalog!.relations
        .filter((r) => r.to === id && r.type === rt.id)
        .map((r) => r.from as string);
      if (inc.length)
        relationGroups.set(
          rt.inverseLabel ? localize(rt.inverseLabel) : `${localize(rt.label)} ←`,
          inc,
        );
    }
  }
  // A left or right structure shows its pair group's description when it has none of its own
  // (owner review 10: descriptions are written once, for "Femur", not for each side), labelled as
  // describing the group (owner review 13). Only for left/right pairs, not other child parts.
  const siblingNodes = parentId
    ? index.children(parentId).flatMap((cid) => {
        const c = index.get(cid);
        return c
          ? [
              {
                id: cid,
                laterality: c.laterality,
                pairedWith: c.pairedWith,
                name: localize(c.names.preferred),
              },
            ]
          : [];
      })
    : [];
  const pairParent =
    parentId &&
    pairPartner(
      { id, laterality: s.laterality, pairedWith: s.pairedWith, name: localize(s.names.preferred) },
      siblingNodes,
    )
      ? parentId
      : undefined;
  const ownDescription = descriptions?.descriptions[id];
  const groupDescription =
    !ownDescription && pairParent ? descriptions?.descriptions[pairParent] : undefined;
  const description = ownDescription ?? groupDescription;
  const descriptionSources = (description?.sources ?? [])
    .map((sid) => catalog!.sources.find((x) => x.id === sid))
    .filter((x) => !!x);
  const visible = isVisible(id);
  const hasMesh = index.leaves(id).length > 0;
  // The structure's sources plus those its notes cite, once each.
  const sources = [...new Set([...s.sources, ...(s.notes ?? []).flatMap((n) => n.sources)])]
    .map((sid) => catalog!.sources.find((x) => x.id === sid))
    .filter((x) => !!x);
  const regionOf = s.region?.of ?? [];

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard unavailable (e.g. insecure context): nothing else to do.
    }
  };

  return (
    <article
      key={id}
      className="flex animate-enter flex-col gap-4 p-5"
      aria-labelledby="info-title"
    >
      <nav aria-label="Breadcrumb">
        <ol className="flex flex-wrap items-center gap-0.5 text-xs text-fg-subtle">
          {path.map((pid, i) => (
            <li key={pid} className="flex items-center gap-0.5">
              {i > 0 && <ChevronRight size={12} aria-hidden="true" />}
              {i < path.length - 1 ? (
                <button
                  type="button"
                  className="inline-flex min-h-6 items-center rounded px-0.5 hover:text-fg"
                  onClick={() => select([pid])}
                >
                  {localize(index.get(pid)?.names.preferred)}
                </button>
              ) : (
                <span aria-current="location" className="text-fg-muted">
                  {name}
                </span>
              )}
            </li>
          ))}
        </ol>
      </nav>

      <header>
        <div className="flex items-start justify-between gap-3">
          <h2
            id="info-title"
            className="text-lg leading-tight font-semibold text-fg"
            data-testid="info-title"
          >
            {name}
          </h2>
        </div>
        {s.names.latin && (
          <p className="mt-0.5 text-sm text-fg-muted italic" lang="la">
            <span className="sr-only">{t("info.latin")}: </span>
            {s.names.latin}
          </p>
        )}
        {selectedIds.length > 1 && (
          <p className="mt-1 text-xs text-fg-subtle">
            {t("info.selectionCount", { count: selectedIds.length })}
          </p>
        )}
      </header>

      {!hasMesh && <p className="text-sm text-fg-subtle">{t("info.noMesh")}</p>}
      {hasMesh && !visible && (
        <div className="flex items-center justify-between gap-3 rounded-control border border-border bg-surface-2 px-3 py-2 text-sm">
          <span className="text-fg-muted">{t("info.hidden")}</span>
          <Button onClick={() => setVisible(id, true)}>
            <Eye size={14} aria-hidden="true" />
            {t("action.show")}
          </Button>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <Button
          variant="accent"
          disabled={!hasMesh}
          onClick={() => request({ type: "focus", ids: [id] })}
        >
          <Crosshair size={14} aria-hidden="true" />
          {t("action.focus")}
        </Button>
        {leaves.length > 0 && (
          <Button
            onClick={() => {
              const vis = useVisibilityStore.getState();
              if (isolated) vis.exitIsolation();
              else vis.isolate(leaves);
            }}
            aria-pressed={isolated}
          >
            <Focus size={14} aria-hidden="true" />
            {isolated ? t("action.exitIsolation") : t("action.isolate")}
          </Button>
        )}
        {visible && hasMesh && (
          <Button onClick={() => setVisible(id, false)}>
            <EyeOff size={14} aria-hidden="true" />
            {t("action.hide")}
          </Button>
        )}
        <Button onClick={() => useUiStore.getState().revealInTree()}>
          <ListTree size={14} aria-hidden="true" />
          {t("action.showInTree")}
        </Button>
        <Button onClick={copyLink}>
          <Link2 size={14} aria-hidden="true" />
          {copied ? t("action.linkCopied") : t("action.copyLink")}
        </Button>
      </div>

      {hasMesh && visible && (
        <NodeOpacity
          name={name}
          value={opacityOf(id)}
          canReset={hasOwnOpacity(id)}
          onChange={(v) => setOpacity(id, v)}
        />
      )}

      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
        {s.names.synonyms && s.names.synonyms.length > 0 && (
          <>
            <dt className="text-fg-subtle">{t("info.synonyms")}</dt>
            <dd className="text-fg-muted">{s.names.synonyms.map(localize).join(", ")}</dd>
          </>
        )}
        <dt className="text-fg-subtle">{t("info.systems")}</dt>
        <dd className="text-fg-muted">
          {s.systems.map((sys) => index.systemName(sys) ?? sys).join(", ")}
        </dd>
        {/* Only for one side of a pair: "Midline" misdescribed unpaired organs off the midline,
            such as the liver (owner review 11). */}
        {(s.laterality === "left" || s.laterality === "right") && (
          <>
            <dt className="text-fg-subtle">{t("info.laterality")}</dt>
            <dd className="text-fg-muted">{t(`laterality.${s.laterality}`)}</dd>
          </>
        )}
      </dl>

      {regionOf.length > 0 && (
        <section>
          <h3 className="mb-1 text-xs font-semibold tracking-wide text-fg-subtle uppercase">
            {t("info.regionOf")}
          </h3>
          <div className="flex flex-wrap gap-1.5">
            {regionOf.map((h) => (
              <Chip key={h} onClick={() => select([h])}>
                {localize(index.get(h)?.names.preferred)}
              </Chip>
            ))}
          </div>
        </section>
      )}

      <section>
        <h3 className="mb-1 text-xs font-semibold tracking-wide text-fg-subtle uppercase">
          {t("info.description")}
        </h3>
        {description ? (
          <>
            {groupDescription && pairParent && (
              <p className="mb-1 text-xs text-fg-subtle" data-testid="description-of-group">
                {t("info.describesGroup", {
                  name: localize(index.get(pairParent)?.names.preferred),
                })}
              </p>
            )}
            {description.paragraphs.map((p, i) => (
              <p key={i} className="mb-2 text-sm leading-relaxed text-fg-muted">
                {p}
              </p>
            ))}
            {descriptionSources.length > 0 && (
              <p className="text-xs text-fg-subtle" data-testid="description-credit">
                {t("info.adaptedFrom")}{" "}
                {descriptionSources.map((src, i) => (
                  <span key={src.id}>
                    {i > 0 ? ", " : ""}
                    {src.url ? (
                      <a
                        href={src.url}
                        target="_blank"
                        rel="noreferrer"
                        className="underline hover:text-fg"
                      >
                        {src.title}
                      </a>
                    ) : (
                      src.title
                    )}
                  </span>
                ))}
                {description.license ? ` · ${licenceName(description.license)}` : ""}
              </p>
            )}
          </>
        ) : (
          <p className="text-sm text-fg-subtle italic">{t("info.noDescription")}</p>
        )}
      </section>

      {/* Notes on the source model come after the description (owner review 12). */}
      {s.notes && s.notes.length > 0 && (
        <section aria-label={t("info.notes")} data-testid="info-notes">
          <h3 className="mb-1 text-xs font-semibold tracking-wide text-fg-subtle uppercase">
            {t("info.notes")}
          </h3>
          {s.notes.map((n, i) => (
            <p key={i} className="mb-2 text-sm leading-relaxed text-fg-muted">
              {localize(n.text)}
            </p>
          ))}
        </section>
      )}

      {(parentId || children.length > 0) && (
        <section className="space-y-2">
          {parentId && (
            <div>
              <h3 className="mb-1 text-xs font-semibold tracking-wide text-fg-subtle uppercase">
                {t("info.parent")}
              </h3>
              <Chip onClick={() => select([parentId])}>
                {localize(index.get(parentId)?.names.preferred)}
              </Chip>
            </div>
          )}
          {children.length > 0 && (
            <div>
              <h3 className="mb-1 text-xs font-semibold tracking-wide text-fg-subtle uppercase">
                {t("info.children")}
              </h3>
              <div className="flex flex-wrap gap-1.5">
                {children.map((c) => (
                  <Chip key={c} onClick={() => select([c])}>
                    {localize(index.get(c)?.names.preferred)}
                  </Chip>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {relationGroups.size > 0 && (
        <section aria-label={t("info.relations")} className="space-y-2">
          {[...relationGroups].map(([label, ids]) => (
            <div key={label}>
              <h3 className="mb-1 text-xs font-semibold tracking-wide text-fg-subtle uppercase">
                {label}
              </h3>
              <div className="flex flex-wrap gap-1.5">
                {ids.map((rid) => (
                  <Chip key={rid} onClick={() => goTo(rid)}>
                    {localize(index.get(rid)?.names.preferred) || rid}
                  </Chip>
                ))}
              </div>
            </div>
          ))}
        </section>
      )}

      {/* Owner review 11 (D-09 revised): no "Draft" badge; a plain line for anything not yet
          approved by an anatomy expert. */}
      {s.reviewStatus !== "approved" && (
        <p className="text-xs text-fg-subtle" data-testid="review-notice">
          {t("info.reviewNotice")}
        </p>
      )}
      <details className="text-xs text-fg-subtle">
        <summary className="cursor-pointer select-none hover:text-fg">{t("info.sources")}</summary>
        <ul className="mt-1.5 list-disc space-y-1 pl-4">
          {sources.map((src) => (
            <li key={src.id}>
              {src.url ? (
                <a
                  href={src.url}
                  target="_blank"
                  rel="noreferrer"
                  className="underline hover:text-fg"
                >
                  {src.title}
                </a>
              ) : (
                src.title
              )}
              {src.license ? ` (${src.license})` : ""}
            </li>
          ))}
        </ul>
      </details>
    </article>
  );
}
