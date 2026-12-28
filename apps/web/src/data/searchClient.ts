import type { SearchHit, WorkerRequest, WorkerResponse } from "./search.worker";
import { assetUrl } from "./speciesRepository";

export type { SearchHit };

/** Main-thread client for the search worker. One worker per loaded species index. */
export class SearchClient {
  private worker: Worker;
  private nextId = 1;
  private pending = new Map<number, (r: { hits: SearchHit[]; ms: number }) => void>();
  readonly ready: Promise<void>;

  constructor(indexPath: string) {
    this.worker = new Worker(new URL("./search.worker.ts", import.meta.url), { type: "module" });
    this.ready = new Promise((resolve, reject) => {
      this.worker.onmessage = (e: MessageEvent<WorkerResponse>) => {
        const m = e.data;
        if (m.type === "loaded") resolve();
        else if (m.type === "error") reject(new Error(m.message));
        else {
          this.pending.get(m.id)?.({ hits: m.hits, ms: m.ms });
          this.pending.delete(m.id);
        }
      };
    });
    this.send({ type: "load", url: assetUrl(indexPath) });
  }

  private send(m: WorkerRequest) {
    this.worker.postMessage(m);
  }

  search(text: string, limit = 20): Promise<{ hits: SearchHit[]; ms: number }> {
    const id = this.nextId++;
    return new Promise((resolve) => {
      this.pending.set(id, resolve);
      this.send({ type: "query", id, text, limit });
    });
  }

  dispose() {
    this.worker.terminate();
    this.pending.clear();
  }
}
