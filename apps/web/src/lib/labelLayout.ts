/**
 * Label placement (ADR 0034, FR-EXP-06). Pure, so it is unit-tested.
 *
 * Two modes:
 *
 * - **Columns** (the body's outline leaves room beside it on screen, e.g. a full-body view): every
 *   label goes in a column just outside the outline, on its structure's side, stacked in the order
 *   of its anchor's height. Labels that don't fit are left out (fewer labels, never overlaps).
 * - **Around the anchor** (zoomed in, the outline fills the screen): six slots around each anchor on
 *   the anchor's side of the screen, then (for an anchor inside an area to avoid, e.g. a part of the
 *   selected structure) just outside that area's edge on the anchor's side.
 *
 * Either way: labels never overlap each other, an area to avoid or the insets; a leader line never
 * crosses another leader line, passes behind another label or over another label's dot. Labels
 * shown last time keep their place where they can (hysteresis). With an occupancy grid and enough
 * free screen (a whole-body view, owner review 7), labels also keep off the anatomy: they go to the
 * nearest free spot beside their structure, or are left out.
 */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface LabelCandidate {
  id: string;
  /** Anchor on screen, CSS pixels. */
  ax: number;
  ay: number;
  w: number;
  h: number;
  importance: number;
  /**
   * Other anchor points on the same structure (screen px), tried in turn when no placement works
   * from the first (owner review 8: a line kept running past another label's dot).
   */
  alts?: readonly (readonly [number, number])[];
  /**
   * Left or right structures: the body's midline on screen (x, CSS px). The label and its line stay
   * on the anchor's side of it, or the label is left out (owner review 11: "Bones of foot (left)"
   * sat on the other side, its line across the other leg).
   */
  midX?: number;
}
export interface LabelPlacement {
  id: string;
  /**
   * 0–5: a slot around the anchor; 6 / 7: left / right of an area to avoid; 8 / 9: left / right
   * column; 10 / 11: the nearest free spot left / right of the anchor (off the anatomy).
   */
  slot: number;
  box: Rect;
  /** Box position relative to the anchor (kept while the camera moves). */
  dx: number;
  dy: number;
  /** −1: the box is left of the anchor (leader line to its right edge); +1: right. */
  side: -1 | 1;
  /** Which anchor was used: 0 the first, k the k-th of `alts`. */
  anchor?: number;
}
/** Screen cells covered by visible anatomy (labels keep off them when there is room). */
export interface Occupancy {
  /** Cell size, CSS px. */
  cell: number;
  cols: number;
  rows: number;
  /** 1 where a cell is covered. */
  data: Uint8Array;
}

/** Share of a rectangle's cells that are covered (0 when there is no occupancy grid). */
export function coverOf(occ: Occupancy | undefined, r: Rect): number {
  if (!occ) return 0;
  const c0 = Math.max(0, Math.floor(r.x / occ.cell));
  const c1 = Math.min(occ.cols - 1, Math.floor((r.x + r.w) / occ.cell));
  const r0 = Math.max(0, Math.floor(r.y / occ.cell));
  const r1 = Math.min(occ.rows - 1, Math.floor((r.y + r.h) / occ.cell));
  if (c1 < c0 || r1 < r0) return 0;
  let n = 0,
    hit = 0;
  for (let y = r0; y <= r1; y++)
    for (let x = c0; x <= c1; x++) {
      n++;
      hit += occ.data[y * occ.cols + x]!;
    }
  return n ? hit / n : 0;
}

/** Distance from a point to a segment. */
export function pointSegmentDistance(px: number, py: number, s: Seg): number {
  const [x1, y1, x2, y2] = s;
  const dx = x2 - x1,
    dy = y2 - y1;
  const l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / l2)) : 0;
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/** Offsets from the anchor (CSS px); `side` −1 puts the box left of the point, +1 right. */
export const SLOTS: readonly { dx: number; dy: number; side: -1 | 1 }[] = [
  { dx: 28, dy: -26, side: 1 },
  { dx: -28, dy: -26, side: -1 },
  { dx: 28, dy: 26, side: 1 },
  { dx: -28, dy: 26, side: -1 },
  { dx: 44, dy: 0, side: 1 },
  { dx: -44, dy: 0, side: -1 },
];

/** The label box for an anchor and slot. */
export function slotBox(ax: number, ay: number, w: number, h: number, slot: number): Rect {
  const s = SLOTS[slot]!;
  const x = s.side > 0 ? ax + s.dx : ax + s.dx - w;
  return { x, y: ay + s.dy - h / 2, w, h };
}

/**
 * Where a leader line meets its label: the box edge nearest the anchor (owner review 9: a line
 * left from the far side of its label). Beside the box: its left or right edge at mid-height;
 * above or below it: its top or bottom edge, straight under or over the anchor where it can.
 * Without an anchor, the edge facing `side`.
 */
export function leaderEnd(box: Rect, side: -1 | 1, ax?: number, ay?: number): [number, number] {
  if (ax === undefined || ay === undefined)
    return [side > 0 ? box.x : box.x + box.w, box.y + box.h / 2];
  if (ax <= box.x) return [box.x, box.y + box.h / 2];
  if (ax >= box.x + box.w) return [box.x + box.w, box.y + box.h / 2];
  const x = Math.min(Math.max(ax, box.x + 6), box.x + box.w - 6);
  return [x, ay < box.y ? box.y : box.y + box.h];
}

/** Share of a leader line's length over anatomy, leaving out its first `skip` px (its own end). */
export function lineCover(occ: Occupancy | undefined, s: Seg, skip = 14): number {
  if (!occ) return 0;
  const len = Math.hypot(s[2] - s[0], s[3] - s[1]);
  if (len <= skip) return 0;
  let n = 0;
  let hit = 0;
  for (let t = skip; t <= len; t += 4) {
    const x = s[0] + ((s[2] - s[0]) * t) / len;
    const y = s[1] + ((s[3] - s[1]) * t) / len;
    const cx = Math.floor(x / occ.cell);
    const cy = Math.floor(y / occ.cell);
    n++;
    if (cx >= 0 && cy >= 0 && cx < occ.cols && cy < occ.rows && occ.data[cy * occ.cols + cx]) hit++;
  }
  return n ? hit / n : 0;
}

const overlaps = (a: Rect, b: Rect, gap: number) =>
  a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;

export type Seg = [number, number, number, number];
const orient = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number) =>
  Math.sign((bx - ax) * (cy - ay) - (by - ay) * (cx - ax));
/** Proper crossing of two segments (touching endpoints don't count). */
export function segmentsCross(a: Seg, b: Seg): boolean {
  const [x1, y1, x2, y2] = a;
  const [x3, y3, x4, y4] = b;
  const d1 = orient(x3, y3, x4, y4, x1, y1);
  const d2 = orient(x3, y3, x4, y4, x2, y2);
  const d3 = orient(x1, y1, x2, y2, x3, y3);
  const d4 = orient(x1, y1, x2, y2, x4, y4);
  return d1 * d2 < 0 && d3 * d4 < 0;
}
/** A segment passing through a rectangle (shrunk by 1 px so a line ending on its edge is fine). */
export function segmentHitsRect(s: Seg, r: Rect): boolean {
  const x0 = r.x + 1,
    y0 = r.y + 1,
    x1 = r.x + r.w - 1,
    y1 = r.y + r.h - 1;
  if (x1 <= x0 || y1 <= y0) return false;
  const inside = (x: number, y: number) => x > x0 && x < x1 && y > y0 && y < y1;
  if (inside(s[0], s[1]) || inside(s[2], s[3])) return true;
  const edges: Seg[] = [
    [x0, y0, x1, y0],
    [x1, y0, x1, y1],
    [x1, y1, x0, y1],
    [x0, y1, x0, y0],
  ];
  return edges.some((e) => segmentsCross(s, e));
}

export function layoutLabels(input: {
  candidates: readonly LabelCandidate[];
  viewport: { w: number; h: number };
  avoid?: readonly Rect[];
  /** Slot each label had in the previous layout; those labels are preferred (hysteresis). */
  previous?: ReadonlyMap<string, number>;
  max: number;
  /** Space kept clear at each edge (toolbars, a bottom sheet). Default 8 px all round. */
  insets?: Partial<Insets>;
  /** The visible body's outline on screen; columns go beside it when there is room. */
  outline?: Rect;
  /**
   * Cells covered by anatomy. When enough of the screen is free (a whole-body view), labels go only
   * where they cover none of it, or are left out; zoomed in (little free space), as before.
   */
  occupied?: Occupancy;
  gap?: number;
}): LabelPlacement[] {
  const ins: Insets = { top: 8, right: 8, bottom: 8, left: 8, ...input.insets };
  const gap = input.gap ?? 4;
  const prev = input.previous ?? new Map<string, number>();
  const order = [...input.candidates].sort(
    (a, b) => b.importance * (prev.has(b.id) ? 1.3 : 1) - a.importance * (prev.has(a.id) ? 1.3 : 1),
  );
  const o = input.outline;
  if (o && o.w < input.viewport.w * 0.7) {
    const cols = layoutColumns(order, o, input.viewport, ins, input.max, gap);
    if (cols.length) return cols;
  }
  const occ = input.occupied;
  let offAnatomy = false;
  if (occ) {
    const free =
      1 -
      coverOf(occ, {
        x: ins.left,
        y: ins.top,
        w: input.viewport.w - ins.left - ins.right,
        h: input.viewport.h - ins.top - ins.bottom,
      });
    offAnatomy = free >= FREE_SHARE;
  }
  const run = (o: readonly LabelCandidate[]) =>
    layoutAround(
      o,
      input.viewport,
      ins,
      input.avoid ?? [],
      prev,
      input.max,
      gap,
      offAnatomy ? occ : undefined,
    );
  let best = run(order);
  // A label left out though less important ones were placed: try it first (up to three such
  // labels), and keep the layout whose placed labels weigh more (owner review 10: on a phone the
  // vertebral column took the only room for the thoracic skeleton's line, and two minor labels
  // filled the space instead).
  // Weights as in the order (labels already shown count a little more).
  const imp = new Map(order.map((c) => [c.id, c.importance * (prev.has(c.id) ? 1.3 : 1)]));
  const weight = (l: readonly LabelPlacement[]) => l.reduce((n, p) => n + (imp.get(p.id) ?? 0), 0);
  let tried = 0;
  for (const c of order) {
    // A label that was tried (it outweighs a placed one) but found no room; not one the label
    // limit cut off before its turn.
    if (tried >= 3) break;
    const ids = new Set(best.map((p) => p.id));
    if (ids.has(c.id)) continue;
    const minPlaced = Math.min(...order.filter((o) => ids.has(o.id)).map((o) => imp.get(o.id)!));
    if (!(imp.get(c.id)! > minPlaced)) continue;
    tried++;
    const alt = run([c, ...order.filter((o) => o !== c)]);
    if (weight(alt) > weight(best)) best = alt;
  }
  // Most important first, as the first pass returns them.
  const rank = new Map(order.map((c, i) => [c.id, i]));
  return [...best].sort((a, b) => rank.get(a.id)! - rank.get(b.id)!);
}

/** With at least this share of the screen free of anatomy, labels keep off it (or are left out). */
export const FREE_SHARE = 0.35;
/** A label may cover this share of anatomy cells at most when keeping off it (rounding at edges). */
const MAX_COVER = 0.04;
/** A leader line keeps this far (px) from other labels' anchor dots (owner review 8: 7 px let the
 * vertebral column's line run almost through the thoracic skeleton's dot). */
const DOT_CLEARANCE = 10;

/** Column mode: beside the outline, on each structure's side, in anchor-height order. */
function layoutColumns(
  order: readonly LabelCandidate[],
  o: Rect,
  vp: { w: number; h: number },
  ins: Insets,
  max: number,
  gap: number,
): LabelPlacement[] {
  const cx = o.x + o.w / 2;
  const colGap = 18;
  const leftEdge = o.x - colGap; // boxes end here
  const rightEdge = o.x + o.w + colGap; // boxes start here
  const top = ins.top;
  const bottom = vp.h - ins.bottom;
  const chosen = new Map<-1 | 1, LabelCandidate[]>([
    [-1, []],
    [1, []],
  ]);
  for (const c of order) {
    if ([...chosen.values()].reduce((n, l) => n + l.length, 0) >= max) break;
    // A left or right structure takes the column on its own side of the body.
    const side: -1 | 1 = c.ax < (c.midX ?? cx) ? -1 : 1;
    const fits = side < 0 ? leftEdge - c.w >= ins.left : rightEdge + c.w <= vp.w - ins.right;
    if (!fits) continue;
    chosen.get(side)!.push(c);
  }
  const out: LabelPlacement[] = [];
  for (const side of [-1, 1] as const) {
    let list = chosen.get(side)!;
    // Drop the least important until the column stacks without overflow and lines don't cross.
    for (;;) {
      const placed = stack(list, side, side < 0 ? leftEdge : rightEdge, top, bottom, gap);
      if (placed) {
        const crossing = firstCrossing(placed, list);
        if (!crossing) {
          out.push(...placed);
          break;
        }
        list = list.filter((c) => c.id !== crossing);
      } else {
        list = list.slice(0, -1);
      }
      if (!list.length) break;
    }
  }
  return out;
}

/** Stacks one column top to bottom near each anchor's height; null if it overflows. */
function stack(
  list: readonly LabelCandidate[],
  side: -1 | 1,
  edge: number,
  top: number,
  bottom: number,
  gap: number,
): LabelPlacement[] | null {
  const sorted = [...list].sort((a, b) => a.ay - b.ay);
  const ys: number[] = [];
  let next = top;
  for (const c of sorted) {
    const y = Math.max(c.ay - c.h / 2, next);
    ys.push(y);
    next = y + c.h + gap;
  }
  // Pull back up from the bottom if the stack ran past it.
  let limit = bottom;
  for (let i = sorted.length - 1; i >= 0; i--) {
    ys[i] = Math.min(ys[i]!, limit - sorted[i]!.h);
    limit = ys[i]! - gap;
  }
  if (ys.length && ys[0]! < top) return null;
  return sorted.map((c, i) => {
    const box = { x: side < 0 ? edge - c.w : edge, y: ys[i]!, w: c.w, h: c.h };
    return {
      id: c.id,
      slot: side < 0 ? 8 : 9,
      box,
      dx: box.x - c.ax,
      dy: box.y - c.ay,
      side: side < 0 ? -1 : 1,
    };
  });
}

/** The least important label in the first crossing pair of leader lines, or null. */
function firstCrossing(
  placed: readonly LabelPlacement[],
  list: readonly LabelCandidate[],
): string | null {
  const byId = new Map(list.map((c) => [c.id, c]));
  const segs = placed.map((p) => {
    const c = byId.get(p.id)!;
    const [ex, ey] = leaderEnd(p.box, p.side, c.ax, c.ay);
    return { id: p.id, imp: c.importance, s: [c.ax, c.ay, ex, ey] as Seg, box: p.box };
  });
  for (let i = 0; i < segs.length; i++)
    for (let j = 0; j < segs.length; j++) {
      if (i === j) continue;
      const a = segs[i]!,
        b = segs[j]!;
      if ((j > i && segmentsCross(a.s, b.s)) || segmentHitsRect(a.s, b.box))
        return a.imp < b.imp ? a.id : b.id;
    }
  return null;
}

/** Around-the-anchor mode (zoomed in). */
function layoutAround(
  order: readonly LabelCandidate[],
  vp: { w: number; h: number },
  ins: Insets,
  avoid: readonly Rect[],
  prev: ReadonlyMap<string, number>,
  max: number,
  gap: number,
  occ?: Occupancy,
): LabelPlacement[] {
  const placed: LabelPlacement[] = [];
  const blocked: Rect[] = [...avoid];
  const lines: Seg[] = [];
  const dots: [number, number][] = order.map((c) => [c.ax, c.ay]);
  const inView = (box: Rect) =>
    box.x >= ins.left &&
    box.y >= ins.top &&
    box.x + box.w <= vp.w - ins.right &&
    box.y + box.h <= vp.h - ins.bottom;
  for (const c0 of order) {
    if (placed.length >= max) break;
    const options: (readonly [number, number])[] = [[c0.ax, c0.ay], ...(c0.alts ?? [])];
    type Try = { slot: number; box: Rect; side: -1 | 1; ai: number; d?: number };
    // Per anchor point: slots around it (and beside an area to avoid), then free spots off the
    // anatomy. Off the anatomy, the free spots of every point are ranked together by line length
    // and overlap with anatomy, so a nearer point of the structure wins (owner review 10: the
    // thoracic skeleton's line ran from the sternum across the jaw and neck on a phone, though a
    // rib near the free space was visible).
    const fixed: Try[][] = [];
    const freeAll: Try[] = [];
    const mid = vp.w / 2;
    for (let ai = 0; ai < options.length; ai++) {
      const c = { ...c0, ax: options[ai]![0], ay: options[ai]![1] };
      const list: Try[] = [];
      // The structure's half of the screen: the label stays on it (outward slots first; inward
      // when there is no room outside). Near the middle, either half.
      const half: -1 | 1 = c.ax < mid ? -1 : 1;
      const central = Math.abs(c.ax - mid) < vp.w * 0.08;
      for (const outward of [true, false])
        SLOTS.forEach((s, i) => {
          if ((s.side === half) !== outward) return;
          const box = slotBox(c.ax, c.ay, c.w, c.h, i);
          if (!central && (box.x + box.w / 2 - mid) * half < 0) return;
          list.push({ slot: i, box, side: s.side, ai });
        });
      const host = avoid.find(
        (r) => c.ax >= r.x && c.ax <= r.x + r.w && c.ay >= r.y && c.ay <= r.y + r.h,
      );
      if (host) {
        const side: -1 | 1 = c.ax - host.x < host.x + host.w - c.ax ? -1 : 1;
        for (const k of [0, -1, 1, -2, 2, -3, 3, -4, 4]) {
          const x = side < 0 ? host.x - 16 - c.w : host.x + host.w + 16;
          list.push({
            slot: side < 0 ? 6 : 7,
            box: { x, y: c.ay - c.h / 2 + k * (c.h + gap), w: c.w, h: c.h },
            side,
            ai,
          });
        }
      }
      fixed.push(list);
      // Off the anatomy: free spots at the anchor's height and a few rows above and below
      // (searching outward), and straight above or below it (e.g. under a hand, where the room
      // beside it is too narrow; owner review 8). On the structure's own half unless it is near
      // the middle; never further than a quarter of the screen's height.
      if (occ) {
        const halves: (-1 | 1)[] = [half, -half as -1 | 1];
        // The other half counts as further away.
        const away = (box: Rect) => (!central && (box.x + box.w / 2 - mid) * half < 0 ? 120 : 0);
        // Short lines that stay off other anatomy (owner review 9: a line across the pelvis and
        // the thigh): the line's length plus a cost for the share of it over anatomy.
        const reach = vp.h / 4;
        const near = (box: Rect) => Math.hypot(box.x + box.w / 2 - c.ax, box.y + box.h / 2 - c.ay);
        const cost = (box: Rect) => {
          const [ex, ey] = leaderEnd(box, 1, c.ax, c.ay);
          const line = Math.hypot(ex - c.ax, ey - c.ay);
          // A line across the screen's middle reaches over to the other side of the body (owner
          // review 10: the right tibia's line crossed the left leg on a phone, where the legs
          // count as near the middle).
          const across =
            Math.abs(c.ax - mid) > vp.w * 0.02 && (c.ax - mid) * (ex - mid) < 0 ? 120 : 0;
          return line + lineCover(occ, [c.ax, c.ay, ex, ey]) * 160 + across;
        };
        const add = (t: Try) => {
          if (near(t.box) <= reach) freeAll.push({ ...t, d: cost(t.box) + away(t.box) });
        };
        for (const side of halves)
          for (const k of [0, -1, 1, -2, 2, -3, 3, -4, 4, -5, 5, -6, 6]) {
            const y = c.ay - c.h / 2 + k * (c.h + gap);
            for (let off = 28; ; off += 12) {
              const x = side > 0 ? c.ax + off : c.ax - off - c.w;
              if (x < ins.left || x + c.w > vp.w - ins.right) break;
              const box = { x, y, w: c.w, h: c.h };
              if (coverOf(occ, box) <= MAX_COVER) {
                add({ slot: side < 0 ? 10 : 11, box, side, ai });
                break;
              }
            }
          }
        for (const k of [2, -2, 3, -3, 4, -4, 5, -5, 6, -6]) {
          const x = Math.min(Math.max(c.ax - c.w / 2, ins.left), vp.w - ins.right - c.w);
          const box = { x, y: c.ay - c.h / 2 + k * (c.h + gap), w: c.w, h: c.h };
          if (coverOf(occ, box) > MAX_COVER) continue;
          const side: -1 | 1 = x + c.w / 2 < c.ax ? -1 : 1;
          add({ slot: side < 0 ? 10 : 11, box, side, ai });
        }
      }
    }
    freeAll.sort((p, q) => p.d! - q.d!);
    // Without free-space ranking: each anchor in turn (its slots), as before. With it: the first
    // anchor's slots, then every free spot by cost, then the other anchors' slots.
    const tries: Try[] = occ ? [...fixed[0]!, ...freeAll, ...fixed.slice(1).flat()] : fixed.flat();
    const first = prev.get(c0.id);
    if (first !== undefined)
      tries.sort((a, b) => Number(b.slot === first) - Number(a.slot === first));
    const at = (t: Try) => ({ ...c0, ax: options[t.ai]![0], ay: options[t.ai]![1] });
    const found = tries.find((t) => {
      const c = at(t);
      if (!inView(t.box) || blocked.some((r) => overlaps(t.box, r, gap))) return false;
      if (c0.midX !== undefined) {
        // The whole box, and so the line to it, on the anchor's side of the body's midline.
        const s = Math.sign(c.ax - c0.midX);
        if (s !== 0 && (s > 0 ? t.box.x < c0.midX : t.box.x + t.box.w > c0.midX)) return false;
      }
      if (occ && coverOf(occ, t.box) > MAX_COVER) return false;
      const [ex, ey] = leaderEnd(t.box, t.side, c.ax, c.ay);
      const seg: Seg = [c.ax, c.ay, ex, ey];
      if (lines.some((l) => segmentsCross(seg, l))) return false;
      if (placed.some((p) => segmentHitsRect(seg, p.box))) return false;
      if (lines.some((l) => segmentHitsRect(l, t.box))) return false;
      // Lines keep clear of other labels' dots, and this dot of other lines.
      if (
        dots.some(
          ([x, y]) => (x !== c.ax || y !== c.ay) && pointSegmentDistance(x, y, seg) < DOT_CLEARANCE,
        )
      )
        return false;
      if (lines.some((l) => pointSegmentDistance(c.ax, c.ay, l) < DOT_CLEARANCE)) return false;
      return true;
    });
    const pick = found;
    const used = found?.ai ?? 0;
    const c = found ? at(found) : c0;
    if (!pick) continue;
    // Its dot is where its line now starts.
    const di = order.indexOf(c0);
    if (di >= 0) dots[di] = [c.ax, c.ay];
    placed.push({
      id: c.id,
      slot: pick.slot,
      box: pick.box,
      dx: pick.box.x - c.ax,
      dy: pick.box.y - c.ay,
      side: pick.side,
      ...(used ? { anchor: used } : {}),
    });
    const [ex, ey] = leaderEnd(pick.box, pick.side, c.ax, c.ay);
    lines.push([c.ax, c.ay, ex, ey]);
    // Later labels also keep clear of this label's anchor point.
    blocked.push(pick.box, { x: c.ax - 3, y: c.ay - 3, w: 6, h: 6 });
  }
  return placed;
}
