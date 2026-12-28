import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { Search } from "lucide-react";
import { SearchClient, type SearchHit } from "@/data/searchClient";
import { t } from "@/i18n/t";
import { log } from "@/lib/log";
import { useSelectionStore } from "@/state/selectionStore";
import { useSpeciesStore } from "@/state/speciesStore";
import { useGoTo } from "../navigation/useGoTo";

export const SEARCH_INPUT_ID = "structure-search";

/**
 * Structure search (FR-SRCH-01..06): WAI-ARIA combobox with a listbox of results.
 * Arrow keys move through results and preview them in 3D without moving the camera (FR-SRCH-05);
 * Enter goes to the structure.
 */
export function SearchBox() {
  const index = useSpeciesStore((s) => s.index);
  const speciesId = useSpeciesStore((s) => s.activeSpeciesId);
  const catalog = useSpeciesStore((s) => s.catalog);
  const goTo = useGoTo();
  const [client, setClient] = useState<SearchClient | null>(null);
  const [text, setText] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [active, setActive] = useState(0);
  const [open, setOpen] = useState(false);
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const latest = useRef(0);

  useEffect(() => {
    const entry = index?.species.find((s) => s.id === speciesId);
    if (!entry) return;
    const c = new SearchClient(entry.searchIndex);
    c.ready
      .then(() => setClient(c))
      .catch((e: unknown) => log.error("Search index failed to load", e));
    return () => {
      c.dispose();
      setClient(null);
    };
  }, [index, speciesId]);

  useEffect(() => {
    const q = text.trim();
    if (!client || !q) {
      setHits([]);
      return;
    }
    const n = ++latest.current;
    void client.search(q).then(({ hits: h }) => {
      if (n !== latest.current) return; // a newer query already went out
      setHits(h);
      setActive(0);
    });
  }, [text, client]);

  // Preview the active result with a hover highlight (no camera move).
  useEffect(() => {
    if (!open) return;
    const id = hits[active]?.id ?? null;
    useSelectionStore.getState().setHovered(id, "preview");
  }, [active, hits, open]);

  // The close after a blur waits a moment (so a click on a result still lands); typing or focusing
  // again in that moment cancels it (WebKit e2e, owner review 10: a quick second search closed).
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancelClose = () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    closeTimer.current = null;
  };
  const close = () => {
    cancelClose();
    setOpen(false);
    useSelectionStore.getState().setHovered(null);
  };
  const choose = (h: SearchHit | undefined) => {
    if (!h) return;
    close();
    setText("");
    inputRef.current?.blur();
    goTo(h.id);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") setActive((a) => Math.min(hits.length - 1, a + 1));
    else if (e.key === "ArrowUp") setActive((a) => Math.max(0, a - 1));
    else if (e.key === "Enter") choose(hits[active]);
    else if (e.key === "Escape") {
      close();
      inputRef.current?.blur();
    } else return;
    e.preventDefault();
    e.stopPropagation();
  };

  const systemName = (id: string) =>
    catalog?.manifest.systems.find((s) => s.id === id)?.name.en ?? id;
  const showList = open && text.trim().length > 0;

  return (
    <div className="relative w-full max-w-md">
      <Search
        size={15}
        className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-fg-subtle"
        aria-hidden="true"
      />
      <input
        ref={inputRef}
        id={SEARCH_INPUT_ID}
        type="text"
        autoComplete="off"
        spellCheck={false}
        role="combobox"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={showList && hits[active] ? `${listId}-${active}` : undefined}
        aria-label={t("search.label")}
        placeholder={t("search.placeholder")}
        value={text}
        disabled={!client}
        onChange={(e) => {
          cancelClose();
          setText(e.target.value);
          setOpen(true);
        }}
        onFocus={() => {
          cancelClose();
          setOpen(true);
        }}
        onBlur={() => {
          cancelClose();
          closeTimer.current = setTimeout(close, 120);
        }}
        onKeyDown={onKeyDown}
        className="h-8 w-full rounded-control border border-white/8 bg-white/[0.04] pr-14 pl-8 text-sm text-fg transition-[border-color,box-shadow,background-color] duration-150 placeholder:text-fg-subtle hover:bg-white/[0.06] focus:border-accent/80 focus:bg-white/[0.06] focus:shadow-[var(--shadow-glow)] focus:outline-none"
      />
      {!text && (
        <kbd className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 rounded border border-border-strong px-1 font-sans text-[10px] text-fg-subtle">
          {t("search.shortcut")}
        </kbd>
      )}
      {showList && (
        <ul
          id={listId}
          role="listbox"
          aria-label={t("search.results")}
          className="glass-strong absolute top-10 right-0 left-0 z-50 max-h-96 animate-pop overflow-y-auto rounded-panel p-1"
        >
          {hits.length === 0 && (
            <li className="px-3 py-2 text-sm text-fg-subtle" role="presentation">
              {t("search.empty", { query: text.trim() })}
            </li>
          )}
          {hits.map((h, i) => (
            <li
              key={h.id}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault();
                choose(h);
              }}
              onMouseEnter={() => setActive(i)}
              className={`cursor-pointer rounded-control px-3 py-1.5 transition-colors duration-100 ${i === active ? "bg-white/8" : ""}`}
            >
              <div className="truncate text-sm text-fg">{h.name}</div>
              <div className="truncate text-xs text-fg-subtle">
                {h.latin && <span className="italic">{h.latin} · </span>}
                {h.systems.map(systemName).join(", ")}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
