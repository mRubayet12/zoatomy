import { describe, expect, it } from "vitest";
import {
  coverOf,
  layoutLabels,
  leaderEnd,
  pointSegmentDistance,
  segmentHitsRect,
  segmentsCross,
  slotBox,
  type LabelCandidate,
  type LabelPlacement,
} from "./labelLayout";

const vp = { w: 800, h: 600 };
const cand = (id: string, ax: number, ay: number, importance: number, w = 80): LabelCandidate => ({
  id,
  ax,
  ay,
  w,
  h: 22,
  importance,
});
const overlap = (a: { x: number; y: number; w: number; h: number }, b: typeof a) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

describe("layoutLabels", () => {
  it("places labels without overlaps, most important first, up to the limit", () => {
    const cs = Array.from({ length: 30 }, (_, i) =>
      cand(`s${i}`, 300 + (i % 5) * 20, 300 + Math.floor(i / 5) * 10, 30 - i),
    );
    const out = layoutLabels({ candidates: cs, viewport: vp, max: 8 });
    expect(out.length).toBeGreaterThan(0);
    expect(out.length).toBeLessThanOrEqual(8);
    expect(out[0]!.id).toBe("s0");
    for (let i = 0; i < out.length; i++)
      for (let j = i + 1; j < out.length; j++)
        expect(overlap(out[i]!.box, out[j]!.box)).toBe(false);
  });
  it("labels parts of the selection just outside it, with nothing on top of it", () => {
    const avoid = [{ x: 300, y: 200, w: 200, h: 200 }];
    const out = layoutLabels({
      candidates: [cand("part1", 380, 260, 2), cand("part2", 430, 330, 1)],
      viewport: vp,
      avoid,
      max: 5,
    });
    expect(out.map((p) => p.slot).sort()).toEqual([6, 7]);
    for (const p of out) expect(overlap(p.box, avoid[0]!)).toBe(false);
  });
  it("keeps the insets clear (toolbar, bottom sheet)", () => {
    const out = layoutLabels({
      candidates: [cand("a", 400, 560, 1)],
      viewport: vp,
      max: 1,
      insets: { bottom: 80 },
    });
    for (const p of out) expect(p.box.y + p.box.h).toBeLessThanOrEqual(520);
  });
  it("keeps labels inside the viewport and off the area to avoid", () => {
    const avoid = [{ x: 300, y: 200, w: 200, h: 200 }];
    const out = layoutLabels({
      candidates: [cand("a", 310, 300, 1), cand("b", 790, 300, 1)],
      viewport: vp,
      avoid,
      max: 10,
    });
    for (const p of out) {
      expect(overlap(p.box, avoid[0]!)).toBe(false);
      expect(p.box.x + p.box.w).toBeLessThanOrEqual(792);
    }
  });
  it("prefers each label's previous slot (no jumping)", () => {
    const c = cand("a", 400, 300, 1);
    const free = layoutLabels({ candidates: [c], viewport: vp, max: 1 });
    expect(free[0]!.slot).toBe(0);
    const kept = layoutLabels({
      candidates: [c],
      viewport: vp,
      max: 1,
      previous: new Map([["a", 2]]),
    });
    expect(kept[0]!.slot).toBe(2);
    expect(kept[0]!.box).toEqual(slotBox(400, 300, 80, 22, 2));
  });
  it("prefers labels already shown when the limit is tight", () => {
    const out = layoutLabels({
      candidates: [cand("new", 200, 300, 1.2), cand("old", 600, 300, 1)],
      viewport: vp,
      max: 1,
      previous: new Map([["old", 0]]),
    });
    expect(out.map((p) => p.id)).toEqual(["old"]);
  });
});

/** Every pair of leader lines: no crossings, and no line through another label. */
function checkLines(out: LabelPlacement[], cs: LabelCandidate[]) {
  const byId = new Map(cs.map((c) => [c.id, c]));
  const segs = out.map((p) => {
    const c = byId.get(p.id)!;
    const [ex, ey] = leaderEnd(p.box, p.side, c.ax, c.ay);
    return [c.ax, c.ay, ex, ey] as [number, number, number, number];
  });
  for (let i = 0; i < out.length; i++)
    for (let j = 0; j < out.length; j++) {
      if (i === j) continue;
      expect(segmentsCross(segs[i]!, segs[j]!)).toBe(false);
      expect(segmentHitsRect(segs[i]!, out[j]!.box)).toBe(false);
    }
}

describe("layoutLabels, columns beside the body (owner review 2026-12-24)", () => {
  const outline = { x: 330, y: 40, w: 140, h: 520 };
  const body = Array.from({ length: 16 }, (_, i) =>
    cand(`s${i}`, i % 2 ? 340 + (i % 5) * 8 : 455 - (i % 5) * 8, 60 + i * 30, 16 - i, 90),
  );
  it("puts every label outside the outline, on its structure's side", () => {
    const out = layoutLabels({ candidates: body, viewport: vp, max: 24, outline });
    expect(out.length).toBeGreaterThan(8);
    for (const p of out) {
      const c = body.find((x) => x.id === p.id)!;
      expect(overlap(p.box, outline)).toBe(false);
      if (c.ax < 400) expect(p.box.x + p.box.w).toBeLessThanOrEqual(outline.x);
      else expect(p.box.x).toBeGreaterThanOrEqual(outline.x + outline.w);
    }
  });
  it("keeps leader lines from crossing or passing behind labels, and labels apart", () => {
    // Anchors at mixed depths into the body, which invites crossings.
    const tricky = Array.from({ length: 20 }, (_, i) =>
      cand(`t${i}`, 335 + ((i * 37) % 60), 80 + i * 22, 20 - i, 90),
    );
    const out = layoutLabels({ candidates: tricky, viewport: vp, max: 24, outline });
    checkLines(out, tricky);
    for (let i = 0; i < out.length; i++)
      for (let j = i + 1; j < out.length; j++)
        expect(overlap(out[i]!.box, out[j]!.box)).toBe(false);
  });
  it("shows fewer labels when a column has no room", () => {
    const many = Array.from({ length: 60 }, (_, i) => cand(`m${i}`, 340, 50 + i * 9, 60 - i, 90));
    const out = layoutLabels({ candidates: many, viewport: vp, max: 60, outline });
    expect(out.length).toBeLessThan(60);
    expect(out.every((p) => p.box.y >= 8 && p.box.y + p.box.h <= 592)).toBe(true);
  });
});

describe("layoutLabels around anchors (zoomed in)", () => {
  it("uses an inward slot when an edge leaves no room, staying on the structure's half", () => {
    const out = layoutLabels({ candidates: [cand("edge", 30, 300, 1, 120)], viewport: vp, max: 1 });
    expect(out).toHaveLength(1);
    expect(out[0]!.box.x + out[0]!.box.w / 2).toBeLessThan(400);
  });
  it("keeps each label on its anchor's side of the screen, with no crossing lines", () => {
    const cs = Array.from({ length: 12 }, (_, i) =>
      cand(`z${i}`, 150 + (i % 4) * 160, 120 + Math.floor(i / 4) * 140, 12 - i),
    );
    const out = layoutLabels({ candidates: cs, viewport: vp, max: 12 });
    for (const p of out) {
      const c = cs.find((x) => x.id === p.id)!;
      expect((p.box.x + p.box.w / 2 - 400) * (c.ax - 400)).toBeGreaterThan(0);
    }
    checkLines(out, cs);
  });
});

describe("keeping off the anatomy (owner review 7)", () => {
  const vp = { w: 400, h: 400 };
  // A body down the middle third of the screen.
  const occ = (() => {
    const cell = 8,
      cols = 50,
      rows = 50;
    const data = new Uint8Array(cols * rows);
    for (let y = 0; y < rows; y++) for (let x = 17; x < 33; x++) data[y * cols + x] = 1;
    return { cell, cols, rows, data };
  })();
  it("puts labels where they cover no anatomy when the screen has room", () => {
    const placed = layoutLabels({
      candidates: [{ id: "a", ax: 190, ay: 200, w: 60, h: 20, importance: 1 }],
      viewport: vp,
      max: 5,
      occupied: occ,
    });
    expect(placed).toHaveLength(1);
    expect(coverOf(occ, placed[0]!.box)).toBeLessThanOrEqual(0.04);
  });
  it("uses a nearer visible point of the structure when its line is shorter (owner review 10)", () => {
    // First point deep in the body; another point at the body's right edge.
    const placed = layoutLabels({
      candidates: [{ id: "a", ax: 200, ay: 200, w: 60, h: 20, importance: 1, alts: [[262, 200]] }],
      viewport: vp,
      max: 5,
      occupied: occ,
    });
    expect(placed).toHaveLength(1);
    expect(placed[0]!.anchor).toBe(1);
  });
  it("keeps a left or right structure's label on its own side of the body (owner review 11)", () => {
    // The structure is right of the midline (x 360) near the screen's edge: no room on its side.
    const placed = layoutLabels({
      candidates: [{ id: "foot.l", ax: 380, ay: 300, w: 80, h: 20, importance: 1, midX: 360 }],
      viewport: vp,
      max: 5,
    });
    // Left out rather than placed across the midline.
    expect(placed).toEqual([]);
    const ok = layoutLabels({
      candidates: [{ id: "foot.l", ax: 230, ay: 300, w: 60, h: 20, importance: 1, midX: 200 }],
      viewport: vp,
      max: 5,
      occupied: occ,
    });
    expect(ok).toHaveLength(1);
    expect(ok[0]!.box.x).toBeGreaterThanOrEqual(200);
  });
  it("keeps a leader line clear of another label's dot", () => {
    const placed = layoutLabels({
      candidates: [
        { id: "a", ax: 100, ay: 100, w: 60, h: 20, importance: 2 },
        { id: "b", ax: 120, ay: 112, w: 60, h: 20, importance: 1 },
      ],
      viewport: vp,
      max: 5,
    });
    for (const p of placed) {
      const c = p.id === "a" ? [100, 100] : [120, 112];
      const other = p.id === "a" ? [120, 112] : [100, 100];
      const [ex, ey] = leaderEnd(p.box, p.side, c[0]!, c[1]!);
      expect(
        pointSegmentDistance(other[0]!, other[1]!, [c[0]!, c[1]!, ex, ey]),
      ).toBeGreaterThanOrEqual(7);
    }
  });
});

describe("leaderEnd", () => {
  const box = { x: 100, y: 100, w: 80, h: 20 };
  it("meets the edge nearest the anchor", () => {
    expect(leaderEnd(box, 1, 60, 110)).toEqual([100, 110]);
    expect(leaderEnd(box, 1, 220, 50)).toEqual([180, 110]);
    // Under the label: its bottom edge, straight above the anchor.
    expect(leaderEnd(box, -1, 130, 200)).toEqual([130, 120]);
    expect(leaderEnd(box, -1, 130, 40)).toEqual([130, 100]);
  });
});
