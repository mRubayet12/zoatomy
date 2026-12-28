import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { useVirtualizer } from "@tanstack/react-virtual";
import { Popover } from "radix-ui";
import { ChevronRight, Ellipsis, Eye, EyeOff } from "lucide-react";
import { getCatalogIndex } from "@/data/catalogIndex";
import { localize, t } from "@/i18n/t";
import { useSelectionStore } from "@/state/selectionStore";
import { useSpeciesStore } from "@/state/speciesStore";
import { useUiStore } from "@/state/uiStore";
import { flattenTree, keysToReveal } from "./flattenTree";
import { NodeOpacity } from "./NodeOpacity";
import { useNodeVisibility } from "./useNodeVisibility";

const ROW_HEIGHT = 30;
const domId = (key: string) => `tree-row-${key.replace(/[^a-z0-9-]/gi, "_")}`;

/**
 * The anatomical hierarchy, generated from data (FR-NAV-01). Virtualized for 5,000+ nodes
 * (FR-NAV-03). Keyboard: arrows move/expand/collapse, Enter/Space selects, V toggles visibility
 * (WAI-ARIA tree with aria-activedescendant; rows and their buttons are not tab stops).
 */
export function Tree() {
  const catalog = useSpeciesStore((s) => s.catalog);
  const index = useMemo(() => (catalog ? getCatalogIndex(catalog) : null), [catalog]);
  const selectedIds = useSelectionStore((s) => s.selectedIds);
  const select = useSelectionStore((s) => s.select);
  const { isVisible, setVisible, opacityOf, hasOwnOpacity, setOpacity } = useNodeVisibility(index);

  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const rows = useMemo(() => (index ? flattenTree(index, expanded) : []), [index, expanded]);
  const scrollRef = useRef<HTMLDivElement>(null);
  // Full name of a row whose label is cut off, shown over it on hover or keyboard focus (owner
  // review 11). Drawn in a portal so the sidebar's edge doesn't clip it.
  const [peek, setPeek] = useState<{ text: string; rect: DOMRect } | null>(null);
  const [treeFocused, setTreeFocused] = useState(false);
  const [hoverKey, setHoverKey] = useState<string | null>(null);
  const showPeek = useCallback((key: string | null, text: string) => {
    if (!key) return setPeek(null);
    const el = document.getElementById(domId(key))?.querySelector<HTMLElement>("[data-label]");
    if (!el || el.scrollWidth <= el.clientWidth + 1) return setPeek(null);
    setPeek({ text, rect: el.getBoundingClientRect() });
  }, []);

  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 10,
    initialRect: { width: 300, height: 600 },
  });

  // The full name follows the pointer, else the keyboard's active row while the tree has focus.
  const peekKey = hoverKey ?? (treeFocused ? activeKey : null);
  useEffect(() => {
    const row = rows.find((r) => r.key === peekKey);
    // Hide at once; only measuring a row waits for it to render.
    if (!row) {
      setPeek(null);
      return;
    }
    const st = index?.get(row.id);
    const text = localize(st?.names.preferred) || row.id;
    // Measure now if the row is on screen; otherwise after it renders (scrolled into view).
    if (document.getElementById(domId(row.key))) {
      showPeek(peekKey, text);
      return;
    }
    const id = requestAnimationFrame(() => showPeek(peekKey, text));
    return () => cancelAnimationFrame(id);
  }, [peekKey, rows, index, showPeek]);

  // Start with the top level expanded, once per species.
  useEffect(() => {
    if (index) setExpanded(new Set(index.roots()));
  }, [index]);

  // Reveal the selection in the tree: expand ancestors and scroll into view (FR-SEL-04).
  const selected = selectedIds[0];
  useEffect(() => {
    if (!index || !selected) return;
    const keys = keysToReveal(index, selected);
    setExpanded((prev) => (keys.every((k) => prev.has(k)) ? prev : new Set([...prev, ...keys])));
  }, [index, selected]);
  useEffect(() => {
    if (!selected) return;
    const i = rows.findIndex((r) => r.id === selected);
    if (i >= 0) {
      setActiveKey(rows[i]!.key);
      virtualizer.scrollToIndex(i, { align: "auto" });
    }
    // Only react to selection changes and row changes caused by revealing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, rows.length]);

  // "Show in tree" (FR-INFO-04): after the sidebar opens, scroll to the selection and focus the tree.
  const revealToken = useUiStore((s) => s.revealToken);
  useEffect(() => {
    if (!revealToken || !selected) return;
    const raf = requestAnimationFrame(() => {
      const i = rows.findIndex((r) => r.id === selected);
      if (i >= 0) {
        setActiveKey(rows[i]!.key);
        virtualizer.scrollToIndex(i, { align: "center" });
      }
      document.querySelector<HTMLElement>("[data-testid='structure-tree']")?.focus();
    });
    return () => cancelAnimationFrame(raf);
    // Only on a new reveal request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revealToken]);

  if (!index) return null;

  const toggle = (key: string, open?: boolean) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      const shouldOpen = open ?? !next.has(key);
      if (shouldOpen) next.add(key);
      else next.delete(key);
      return next;
    });

  const activeIndex = Math.max(
    0,
    rows.findIndex((r) => r.key === activeKey),
  );
  const moveTo = (i: number) => {
    const r = rows[Math.min(rows.length - 1, Math.max(0, i))];
    if (!r) return;
    setActiveKey(r.key);
    virtualizer.scrollToIndex(rows.indexOf(r), { align: "auto" });
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const row = rows[activeIndex];
    if (!row) return;
    switch (e.key) {
      case "ArrowDown":
        moveTo(activeIndex + 1);
        break;
      case "ArrowUp":
        moveTo(activeIndex - 1);
        break;
      case "ArrowRight":
        if (row.hasChildren && !row.expanded) toggle(row.key, true);
        else if (row.hasChildren) moveTo(activeIndex + 1);
        break;
      case "ArrowLeft":
        if (row.expanded) toggle(row.key, false);
        else if (row.parentKey) moveTo(rows.findIndex((r) => r.key === row.parentKey));
        break;
      case "Home":
        moveTo(0);
        break;
      case "End":
        moveTo(rows.length - 1);
        break;
      case "Enter":
      case " ":
        select([row.id]);
        break;
      case "v":
      case "V":
        setVisible(row.id, !isVisible(row.id));
        break;
      default:
        return;
    }
    e.preventDefault();
    e.stopPropagation();
  };

  return (
    <section aria-labelledby="tree-heading" className="flex min-h-0 flex-1 flex-col pt-3">
      <h2
        id="tree-heading"
        className="mb-1 px-4 text-xs font-semibold tracking-wide text-fg-subtle uppercase"
      >
        {t("tree.heading")}
      </h2>
      <div
        ref={scrollRef}
        role="tree"
        aria-label={t("tree.label")}
        aria-activedescendant={rows[activeIndex] ? domId(rows[activeIndex].key) : undefined}
        tabIndex={0}
        onKeyDown={onKeyDown}
        onFocus={() => {
          setTreeFocused(true);
          if (!activeKey && rows[0]) setActiveKey(rows[0].key);
        }}
        onBlur={() => setTreeFocused(false)}
        onScroll={() => setPeek(null)}
        className="min-h-0 flex-1 overflow-y-auto px-2 pb-3 outline-none focus-visible:outline-offset-[-2px]"
        data-testid="structure-tree"
      >
        <div style={{ height: virtualizer.getTotalSize(), position: "relative" }}>
          {virtualizer.getVirtualItems().map((vi) => {
            const row = rows[vi.index]!;
            const s = index.get(row.id);
            const name = localize(s?.names.preferred) || row.id;
            // Compact label where the source name repeats its parent; full name on hover.
            const label = localize(s?.names.short) || name;
            const isSelected = selectedIds.includes(row.id);
            const isActive = rows[activeIndex]?.key === row.key;
            const visible = isVisible(row.id);
            return (
              // Keyboard interaction is handled by the tree container (aria-activedescendant pattern).
              // eslint-disable-next-line jsx-a11y/click-events-have-key-events
              <div
                key={row.key}
                id={domId(row.key)}
                role="treeitem"
                aria-level={row.depth + 1}
                aria-expanded={row.hasChildren ? row.expanded : undefined}
                aria-selected={isSelected}
                aria-label={name}
                tabIndex={-1}
                onMouseEnter={() => setHoverKey(row.key)}
                onMouseLeave={() => setHoverKey((k) => (k === row.key ? null : k))}
                data-structure-id={row.id}
                onClick={() => {
                  setActiveKey(row.key);
                  select([row.id]);
                }}
                className={`group absolute right-0 left-0 flex cursor-pointer items-center gap-1 rounded-control pr-1 text-[13px] transition-colors duration-150 ${
                  isSelected
                    ? "bg-accent-soft text-fg"
                    : "text-fg-muted hover:bg-surface-2 hover:text-fg"
                } ${isActive ? "ring-1 ring-border-strong ring-inset" : ""}`}
                style={{ top: vi.start, height: ROW_HEIGHT, paddingLeft: 4 + row.depth * 14 }}
              >
                {/* Mouse shortcut only (aria-hidden); keyboard users expand with the arrow keys. */}
                <span
                  aria-hidden="true"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (row.hasChildren) toggle(row.key);
                  }}
                  className={`inline-flex size-5 shrink-0 items-center justify-center rounded text-fg-subtle ${row.hasChildren ? "hover:text-fg" : "invisible"}`}
                >
                  <ChevronRight
                    size={14}
                    className={`transition-transform duration-150 ${row.expanded ? "rotate-90" : ""}`}
                  />
                </span>
                <span data-label className={`flex-1 truncate ${visible ? "" : "opacity-50"}`}>
                  {label}
                </span>
                {/* Overflow menu: opacity (FR-NAV-02). Keyboard users get the same control in the info panel. */}
                <Popover.Root>
                  <Popover.Trigger
                    tabIndex={-1}
                    aria-label={t("tree.more", { name })}
                    onClick={(e) => e.stopPropagation()}
                    className={`inline-flex size-6 shrink-0 items-center justify-center rounded text-fg-subtle hover:text-fg data-[state=open]:text-fg data-[state=open]:opacity-100 ${
                      hasOwnOpacity(row.id)
                        ? "text-accent"
                        : "opacity-0 group-hover:opacity-100 focus:opacity-100"
                    }`}
                  >
                    <Ellipsis size={14} />
                  </Popover.Trigger>
                  <Popover.Portal>
                    <Popover.Content
                      side="right"
                      align="start"
                      sideOffset={6}
                      onClick={(e) => e.stopPropagation()}
                      className="glass-strong z-50 w-64 animate-pop data-[state=closed]:animate-none rounded-panel p-3"
                    >
                      <p className="mb-2 truncate text-xs font-medium text-fg" title={name}>
                        {name}
                      </p>
                      <NodeOpacity
                        name={name}
                        value={opacityOf(row.id)}
                        canReset={hasOwnOpacity(row.id)}
                        onChange={(v) => setOpacity(row.id, v)}
                      />
                    </Popover.Content>
                  </Popover.Portal>
                </Popover.Root>
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label={visible ? t("tree.hide", { name }) : t("tree.show", { name })}
                  onClick={(e) => {
                    e.stopPropagation();
                    setVisible(row.id, !visible);
                  }}
                  className={`inline-flex size-6 shrink-0 items-center justify-center rounded text-fg-subtle hover:text-fg ${
                    visible ? "opacity-0 group-hover:opacity-100 focus:opacity-100" : ""
                  }`}
                >
                  {visible ? <Eye size={14} /> : <EyeOff size={14} />}
                </button>
              </div>
            );
          })}
        </div>
        {rows.length === 0 && <p className="px-2 text-sm text-fg-subtle">{t("tree.empty")}</p>}
      </div>
      {peek &&
        createPortal(
          <div
            aria-hidden="true"
            data-testid="tree-full-name"
            className="pointer-events-none fixed z-50 flex items-center rounded-control border border-border-strong bg-surface-3 px-1.5 text-[13px] whitespace-nowrap text-fg shadow-lg"
            style={{
              left: peek.rect.left - 6,
              top: peek.rect.top - 2,
              minHeight: peek.rect.height + 4,
            }}
          >
            {peek.text}
          </div>,
          document.body,
        )}
    </section>
  );
}
