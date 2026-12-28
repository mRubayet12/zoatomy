/// <reference lib="webworker" />
/**
 * Search worker (CLAUDE.md §2.6, §8.3 item 9): loads the prebuilt MiniSearch index off the main
 * thread and answers queries. Case- and diacritic-insensitive, prefix and typo-tolerant (FR-SRCH-02).
 */
import MiniSearch from "minisearch";
import {
  SEARCH_FIELDS,
  SEARCH_STORE_FIELDS,
  normalizeSearchTerm,
  type SearchDocument,
} from "@zoatomy/anatomy-schema/search";

export type WorkerRequest =
  { type: "load"; url: string } | { type: "query"; id: number; text: string; limit: number };
export type SearchHit = {
  id: string;
  name: string;
  latin: string;
  systems: string[];
  laterality: string;
  score: number;
};
export type WorkerResponse =
  | { type: "loaded" }
  | { type: "error"; message: string }
  | { type: "results"; id: number; hits: SearchHit[]; ms: number };

let index: MiniSearch<SearchDocument> | null = null;
const post = (m: WorkerResponse) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(m);

self.onmessage = async (e: MessageEvent<WorkerRequest>) => {
  const msg = e.data;
  if (msg.type === "load") {
    try {
      const res = await fetch(msg.url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      index = MiniSearch.loadJSON<SearchDocument>(await res.text(), {
        fields: [...SEARCH_FIELDS],
        storeFields: [...SEARCH_STORE_FIELDS],
        processTerm: normalizeSearchTerm,
      });
      post({ type: "loaded" });
    } catch (err) {
      post({ type: "error", message: err instanceof Error ? err.message : String(err) });
    }
    return;
  }
  if (!index) return post({ type: "results", id: msg.id, hits: [], ms: 0 });
  const t0 = performance.now();
  const hits = index
    .search(msg.text, {
      prefix: true,
      fuzzy: (term) => (term.length > 3 ? 0.2 : false),
      boost: { name: 3, latin: 2 },
      combineWith: "AND",
    })
    .slice(0, msg.limit)
    .map((r) => ({
      id: r.id as string,
      name: r.name as string,
      latin: (r.latin as string) ?? "",
      systems: (r.systems as string[]) ?? [],
      laterality: (r.laterality as string) ?? "",
      score: r.score,
    }));
  post({ type: "results", id: msg.id, hits, ms: performance.now() - t0 });
};
