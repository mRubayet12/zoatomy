/**
 * Shareable view state in the URL query string (CLAUDE.md §4.6, FR-EXP-10).
 *
 *   ?v=1&sp=<species>&sel=<id,id>&sys=<system>[:<opacity>],...&iso=1&xr=1&lb=1&la=1&ex=<0-100>[:s]
 *
 * `sys` lists the visible systems; when it is absent, every system uses its default.
 * `cam=px,py,pz,tx,ty,tz` is the camera position and target in meters (written when motion stops).
 * Parsing is tolerant: malformed parts are dropped, never thrown.
 */
export const URL_STATE_VERSION = 1;

export interface UrlState {
  speciesId?: string;
  selected: string[];
  /** Visible systems with their opacity (0–1). Undefined means "not specified". */
  systems?: { id: string; opacity: number }[];
  isolate: boolean;
  /** X-ray mode (FR-EXP-05). Optional so older callers keep working. */
  xray?: boolean;
  /** Cross-section (ADR 0035), encoded by lib/cut.ts. */
  cut?: string;
  /** Exploded view (ADR 0040): amount 0–1 and scope ("selection" or the whole body). */
  explode?: { amount: number; scope: "all" | "selection" };
  /** Labels on (ADR 0034), and Latin names on them. */
  labels?: boolean;
  latin?: boolean;
  camera?: { position: [number, number, number]; target: [number, number, number] };
}

const ID = /^[a-z0-9]+(?:[.-][a-z0-9]+)*$/;

export function parseUrlState(search: string): UrlState {
  const p = new URLSearchParams(search);
  const state: UrlState = { selected: [], isolate: p.get("iso") === "1" };
  if (p.get("xr") === "1") state.xray = true;
  if (p.get("lb") === "1") state.labels = true;
  const cut = p.get("cut");
  if (cut && /^[a-z0-9.:+-]+$/.test(cut)) state.cut = cut;
  if (p.get("la") === "1") state.latin = true;
  // `ex=<percent>[:s]`: exploded amount, ":s" for the selection only (owner review 8).
  const ex = p.get("ex")?.match(/^(\d{1,3})(:s)?$/);
  if (ex) {
    const amount = Math.min(100, Number(ex[1])) / 100;
    if (amount > 0) state.explode = { amount, scope: ex[2] ? "selection" : "all" };
  }
  const sp = p.get("sp");
  if (sp && ID.test(sp)) state.speciesId = sp;
  const sel = p.get("sel");
  if (sel) state.selected = sel.split(",").filter((id) => ID.test(id));
  const sys = p.get("sys");
  if (sys !== null) {
    state.systems = sys
      .split(",")
      .filter(Boolean)
      .flatMap((part) => {
        const [id = "", op] = part.split(":");
        if (!ID.test(id)) return [];
        const opacity = op === undefined ? 1 : Number(op);
        if (!Number.isFinite(opacity)) return [];
        return [{ id, opacity: Math.min(1, Math.max(0, opacity)) }];
      });
  }
  const cam = p.get("cam")?.split(",").map(Number);
  if (cam && cam.length === 6 && cam.every(Number.isFinite)) {
    state.camera = { position: [cam[0]!, cam[1]!, cam[2]!], target: [cam[3]!, cam[4]!, cam[5]!] };
  }
  return state;
}

export function encodeUrlState(state: UrlState): string {
  const p = new URLSearchParams();
  p.set("v", String(URL_STATE_VERSION));
  if (state.speciesId) p.set("sp", state.speciesId);
  if (state.selected.length) p.set("sel", state.selected.join(","));
  if (state.systems) {
    p.set(
      "sys",
      state.systems
        .map((s) => (s.opacity >= 1 ? s.id : `${s.id}:${Number(s.opacity.toFixed(2))}`))
        .join(","),
    );
  }
  if (state.isolate) p.set("iso", "1");
  if (state.xray) p.set("xr", "1");
  if (state.cut) p.set("cut", state.cut);
  if (state.explode && state.explode.amount > 0)
    p.set(
      "ex",
      `${Math.round(state.explode.amount * 100)}${state.explode.scope === "selection" ? ":s" : ""}`,
    );
  if (state.labels) p.set("lb", "1");
  if (state.latin) p.set("la", "1");
  if (state.camera)
    p.set(
      "cam",
      [...state.camera.position, ...state.camera.target].map((n) => Number(n.toFixed(3))).join(","),
    );
  // Keep commas and colons readable in shared links.
  return "?" + p.toString().replace(/%2C/g, ",").replace(/%3A/g, ":");
}
