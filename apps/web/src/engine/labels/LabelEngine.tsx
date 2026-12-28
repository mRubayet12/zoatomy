import { useEffect, useMemo } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Box3, MathUtils, Raycaster, Vector3, type PerspectiveCamera } from "three";
import { getCatalogIndex } from "@/data/catalogIndex";
import { layoutLabels, type LabelCandidate, type Occupancy, type Rect } from "@/lib/labelLayout";
import { useLabelsStore, type LabelItem, type LabelScreen } from "@/state/labelsStore";
import { useMotionStore } from "@/state/motionStore";
import { useSelectionStore } from "@/state/selectionStore";
import { useSpeciesStore } from "@/state/speciesStore";
import { sheetHeight, useUiStore } from "@/state/uiStore";
import { useVisibilityStore } from "@/state/visibilityStore";
import { BATCHED_LAYER } from "../batching/BatchSet";
import { ensureBoundsTrees } from "../picking/bvh";
import { firstVisibleHit } from "../clipping/visibleHit";
import { useEngine } from "../scene/EngineContext";

const raycaster = new Raycaster();
raycaster.firstHitOnly = true;
raycaster.layers.enable(BATCHED_LAYER);
const v = new Vector3();
const camPos = new Vector3();
const dir = new Vector3();
const box = new Box3();
const SETTLE_MS = 200;
const MAX_RAYS = 40;

/** Text width in CSS px, measured once per string and font. */
const widthCache = new Map<string, number>();
let measureCtx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null = null;
function textWidth(text: string, font: string): number {
  const key = `${font}|${text}`;
  const hit = widthCache.get(key);
  if (hit !== undefined) return hit;
  measureCtx ??=
    typeof OffscreenCanvas !== "undefined"
      ? new OffscreenCanvas(1, 1).getContext("2d")
      : document.createElement("canvas").getContext("2d");
  let w = text.length * 7;
  if (measureCtx) {
    measureCtx.font = font;
    w = measureCtx.measureText(text).width;
  }
  widthCache.set(key, w);
  return w;
}

function fontReady(font: string): boolean {
  if (typeof document === "undefined" || !document.fonts) return true;
  try {
    return document.fonts.check(font);
  } catch {
    return true;
  }
}

/**
 * Chooses and places labels when the view settles, and keeps them on their anchors while the camera
 * moves (ADR 0034, FR-EXP-06). Writes to the labels store; the overlay draws them.
 */
export function LabelEngine() {
  const { registry, materials } = useEngine();
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);
  const state = useMemo(() => ({ key: "", timer: 0 as ReturnType<typeof setTimeout> | 0 }), []);

  const project = (items: readonly LabelItem[]) => {
    const w = gl.domElement.clientWidth || 1;
    const h = gl.domElement.clientHeight || 1;
    const screen: LabelScreen = {};
    for (const it of items) {
      v.set(...it.anchor).project(camera);
      const x = (v.x * 0.5 + 0.5) * w;
      const y = (-v.y * 0.5 + 0.5) * h;
      screen[it.id] = { x, y, on: v.z < 1 && x > -40 && x < w + 40 && y > -40 && y < h + 40 };
    }
    useLabelsStore.getState().setScreen(screen);
  };

  const layout = () => {
    const ls = useLabelsStore.getState();
    const catalog = useSpeciesStore.getState().catalog;
    if (!ls.enabled || !catalog) return;
    const index = getCatalogIndex(catalog);
    const phone = useUiStore.getState().layout === "phone";
    const tablet = useUiStore.getState().layout === "tablet";
    const max = phone ? 12 : tablet ? 14 : 24;
    const minRadiusPx = phone ? 16 : 12;
    // The UI's own font (tokens.css --font-sans), so widths match what the overlay draws.
    const family = `"Inter Variable", ui-sans-serif, system-ui, sans-serif`;
    const font = phone ? `500 13px ${family}` : `500 12px ${family}`;
    const boxH = phone ? 32 : 24;
    const w = gl.domElement.clientWidth || 1;
    const h = gl.domElement.clientHeight || 1;
    const cam = camera as PerspectiveCamera;
    const pxPerMeterAt1m = h / (2 * Math.tan(MathUtils.degToRad(cam.fov) / 2));
    cam.getWorldPosition(camPos);
    const selected = new Set(
      useSelectionStore.getState().selectedIds.flatMap((id) => index.leaves(id)),
    );

    // Label groups (species data): while a group (per side) is small on screen it is labelled as
    // one, unless one of its parts is selected; closer in, its parts are labelled.
    const groupMembers: {
      key: string;
      name: string;
      latin?: string | undefined;
      side?: "left" | "right";
      ids: Set<string>;
    }[] = [];
    for (const g of catalog.manifest.labelGroups ?? []) {
      const rx = g.members ? new RegExp(g.members) : null;
      const leaves = g.node
        ? index.leaves(g.node)
        : catalog.structures
            .filter((st) => rx!.test(st.id) && st.meshStatus === "present")
            .map((st) => st.id);
      const node = g.node ? index.get(g.node) : undefined;
      const base = node ? node.names.preferred.en : (g.name?.en ?? "");
      const latin = node ? node.names.latin : g.latin;
      // A group with midline parts (the thoracic skeleton, the vertebral column) is one label; a
      // fully paired group (hands, feet, hip bones) is labelled per side.
      const lat = (id: string) => index.get(id)?.laterality;
      const hasMidline = leaves.some((id) => lat(id) !== "left" && lat(id) !== "right");
      const sides = hasMidline || g.bothSides ? [undefined] : (["left", "right"] as const);
      for (const side of sides) {
        const ids = new Set(side ? leaves.filter((id) => lat(id) === side) : leaves);
        if (ids.size < 2) continue;
        groupMembers.push({
          key: `group:${g.node ?? base}:${side ?? "all"}`,
          name: side ? `${base} (${side})` : base,
          latin,
          ...(side ? { side } : {}),
          ids,
        });
      }
    }

    type Unit = {
      id: string;
      /** Structure to select when the label is clicked (a group's own node, else its first part). */
      target: string;
      members: Set<string>;
      center: Vector3;
      radius: number;
      text: string;
      importance: number;
      /** Left or right structure: its label stays on that side of the body (owner review 11). */
      side?: "left" | "right";
      /** Left/right pair: both labelled or neither (owner review 7). */
      pair?: string;
    };
    const sideMark = (lat: string | undefined) =>
      lat === "left" ? " (L)" : lat === "right" ? " (R)" : "";
    const registryEntries = [...registry.entries()];
    const visible = new Map<string, (typeof registryEntries)[number]>();
    for (const e of registryEntries) if (e.object.visible && e.pickable) visible.set(e.id, e);
    const units: Unit[] = [];
    const grouped = new Set<string>();
    // Phones label groups until they are large on screen (owner review 7: group names first).
    const groupSwitchPx = phone ? 220 : 130;
    for (const g of groupMembers) {
      const shown = [...g.ids].filter((id) => visible.has(id));
      if (shown.length < 2 || shown.some((id) => selected.has(id))) continue;
      box.makeEmpty();
      for (const id of shown) box.union(visible.get(id)!.box);
      const center = box.getCenter(new Vector3());
      const radius = box.getSize(dir).length() / 2;
      const dist = camPos.distanceTo(center);
      const radiusPx = (radius * pxPerMeterAt1m) / Math.max(dist, 1e-6);
      if (radiusPx >= groupSwitchPx) continue;
      shown.forEach((id) => grouped.add(id));
      const nodeId = g.key.split(":")[1]!;
      units.push({
        id: g.key,
        target: index.get(nodeId) ? nodeId : shown[0]!,
        members: new Set(shown),
        center,
        radius,
        text: ls.latin && g.latin ? `${g.latin}${sideMark(g.side)}` : g.name,
        // Phones: group names before single structures (owner reviews 7 and 8: hands, feet and
        // the pelvis were left out for the long bones).
        importance: phone ? radiusPx * 4 : radiusPx,
        ...(g.side ? { pair: g.key.replace(/:(left|right)$/, ""), side: g.side } : {}),
      });
    }
    for (const e of visible.values()) {
      if (grouped.has(e.id)) continue;
      const st = index.get(e.id);
      if (!st) continue;
      const dist = camPos.distanceTo(e.sphere.center);
      if (dist <= 0) continue;
      const radiusPx = (e.sphere.radius * pxPerMeterAt1m) / dist;
      const isSelected = selected.has(e.id);
      units.push({
        id: e.id,
        target: e.id,
        members: new Set([e.id]),
        center: e.sphere.center,
        radius: e.sphere.radius,
        text:
          ls.latin && st.names.latin
            ? `${st.names.latin}${sideMark(st.laterality)}`
            : st.names.preferred.en,
        importance: isSelected ? 1e6 + radiusPx : radiusPx,
        ...(st.pairedWith ? { pair: [e.id, st.pairedWith].sort().join("|") } : {}),
        ...(st.laterality === "left" || st.laterality === "right" ? { side: st.laterality } : {}),
      });
    }

    // 1–2. On screen, large enough (unless selected), most important first. Importance is the
    //    structure's size on screen times the share of it that is on screen (owner review 8: the
    //    tibia, running off the bottom of a zoomed view, lost to smaller bones fully in view).
    const meshes = registry.pickableMeshes();
    const onScreen = new Map<string, Vector3[]>();
    const insetTop = phone ? 64 : 8;
    const pointsOf = (u: Unit): Vector3[] => {
      const ms = [...u.members].flatMap((id) => visible.get(id)?.meshes ?? []);
      const pts: Vector3[] = [];
      const per = Math.max(1, Math.ceil(48 / Math.max(1, Math.min(ms.length, 24))));
      for (const m of ms.slice(0, 24)) {
        const pos = m.geometry.getAttribute("position");
        if (!pos) continue;
        const step = Math.max(1, Math.floor(pos.count / per));
        for (let i = 0; i < pos.count; i += step)
          pts.push(new Vector3(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(m.matrixWorld));
      }
      return pts;
    };
    const ranked = units
      .filter((u) => {
        const pts = pointsOf(u);
        const inView = pts.filter((p) => {
          v.copy(p).project(camera);
          if (v.z > 1) return false;
          const x = (v.x * 0.5 + 0.5) * w;
          const y = (-v.y * 0.5 + 0.5) * h;
          return x > 8 && x < w - 8 && y > insetTop && y < h - 8;
        });
        if (!inView.length) return false;
        onScreen.set(u.id, inView);
        if (u.importance < 1e6) u.importance *= inView.length / pts.length;
        return u.importance >= 1e6 || u.importance >= minRadiusPx;
      })
      .sort((a, b) => b.importance - a.importance);

    // 3. Visibility: rays toward nine of the unit's own on-screen surface points (nearest their
    //    middle first, then spread). It is visible when at least three of them first hit the unit
    //    itself; the anchor is its first such hit, so the line ends on a visible part of it.
    const samplePoints = (u: Unit): Vector3[] => {
      const pts = [...(onScreen.get(u.id) ?? [])];
      const mid = new Vector3();
      for (const p of pts) mid.add(p);
      mid.multiplyScalar(1 / Math.max(1, pts.length));
      pts.sort((a, b) => a.distanceToSquared(mid) - b.distanceToSquared(mid));
      const out = pts.slice(0, 1);
      for (let k = 1; out.length < 9 && k < 9; k++) {
        const p = pts[Math.floor((k / 9) * pts.length)];
        if (p) out.push(p);
      }
      return out;
    };
    // The body's midline on screen at an anchor's height: the anchor moved onto the midsagittal
    // plane (left/right coordinate 0 in the species' frame).
    const leftAxis = new Vector3(...catalog.manifest.anatomicalFrame.left).normalize();
    const onMid = new Vector3();
    const midlineX = (p: Vector3) => {
      onMid.copy(p).addScaledVector(leftAxis, -p.dot(leftAxis)).project(camera);
      return (onMid.x * 0.5 + 0.5) * w;
    };
    const candidates: (LabelCandidate & {
      anchor: [number, number, number];
      altAnchors: [number, number, number][];
      text: string;
      target: string;
      pair?: string;
    })[] = [];
    let rays = 0;
    for (const u of ranked) {
      if (rays >= MAX_RAYS * 9 || candidates.length >= max * 3) break;
      let hits = 0;
      let anchor: Vector3 | null = null;
      const others: Vector3[] = [];
      const pts = samplePoints(u);
      for (const p of pts) {
        rays++;
        // Aim slightly short of the surface point so the hit is the point itself, not behind it.
        dir.copy(p).sub(camPos);
        const len = dir.length();
        dir.normalize();
        raycaster.set(camPos, dir);
        raycaster.far = len + 0.002;
        ensureBoundsTrees(meshes, raycaster.ray);
        const hit = firstVisibleHit(raycaster, meshes, registry, materials.clipPlane);
        const hitId = hit ? registry.idForObject(hit.object) : undefined;
        if (hit && hitId && u.members.has(hitId)) {
          hits++;
          if (anchor) others.push(hit.point.clone());
          else anchor = hit.point.clone();
        }
      }
      raycaster.far = Infinity;
      if (hits < Math.min(3, pts.length) || !anchor || !u.text) continue;
      v.copy(anchor).project(camera);
      // The dot itself must be on screen (owner review 7: a line ran off the bottom edge).
      const sx = (v.x * 0.5 + 0.5) * w,
        sy = (-v.y * 0.5 + 0.5) * h;
      if (sx < 8 || sx > w - 8 || sy < 8 || sy > h - 8) continue;
      // Phones: a long name with a side wraps before the side, "Bones of hand / (right)", so it
      // fits the narrow room beside the limbs (owner review 8). Same words, two lines.
      let text = u.text;
      let tw = textWidth(text, font);
      let th = boxH;
      const cut = text.lastIndexOf(" (");
      if (phone && tw > 120 && cut > 0) {
        const a = text.slice(0, cut);
        const b = text.slice(cut + 1);
        text = `${a}\n${b}`;
        tw = Math.max(textWidth(a, font), textWidth(b, font));
        th = boxH + 16;
      }
      // Other visible points of it, on screen: tried when no line from the first one is clear.
      const alts: [number, number][] = [];
      const altAnchors: [number, number, number][] = [];
      for (const o of others) {
        const q = o.clone().project(camera);
        const qx = (q.x * 0.5 + 0.5) * w,
          qy = (-q.y * 0.5 + 0.5) * h;
        if (q.z > 1 || qx < 8 || qx > w - 8 || qy < 8 || qy > h - 8) continue;
        if (Math.hypot(qx - sx, qy - sy) < 16) continue;
        alts.push([qx, qy]);
        altAnchors.push([o.x, o.y, o.z]);
      }
      candidates.push({
        id: u.id,
        target: u.target,
        alts,
        altAnchors,
        text,
        anchor: [anchor.x, anchor.y, anchor.z],
        ax: (v.x * 0.5 + 0.5) * w,
        ay: (-v.y * 0.5 + 0.5) * h,
        // Text plus the box's 8 px padding on each side and its 1 px border (owner review 7: the
        // old 10 % margin left extra space on the right). Until the web font has loaded, a fallback
        // font is narrower, so keep a margin then; the layout runs again when the font is ready.
        w: Math.ceil(tw * (fontReady(font) ? 1 : 1.1)) + 18,
        h: th,
        importance: u.importance,
        ...(u.pair ? { pair: u.pair } : {}),
        ...(u.side ? { midX: midlineX(anchor) } : {}),
      });
    }

    // The visible body's outline on screen (columns go beside it when there is room).
    box.makeEmpty();
    for (const e of visible.values()) box.union(e.box);
    let outline: Rect | undefined;
    if (!box.isEmpty()) {
      let x0 = Infinity,
        y0 = Infinity,
        x1 = -Infinity,
        y1 = -Infinity;
      for (let i = 0; i < 8; i++) {
        v.set(
          i & 1 ? box.max.x : box.min.x,
          i & 2 ? box.max.y : box.min.y,
          i & 4 ? box.max.z : box.min.z,
        ).project(camera);
        const x = (v.x * 0.5 + 0.5) * w,
          y = (-v.y * 0.5 + 0.5) * h;
        x0 = Math.min(x0, x);
        y0 = Math.min(y0, y);
        x1 = Math.max(x1, x);
        y1 = Math.max(y1, y);
      }
      outline = {
        x: Math.max(0, x0),
        y: Math.max(0, y0),
        w: Math.min(w, x1) - Math.max(0, x0),
        h: Math.min(h, y1) - Math.max(0, y0),
      };
    }

    // The selection's rectangle on screen: labels keep off it.
    const avoid: Rect[] = [];
    if (selected.size) {
      box.makeEmpty();
      for (const id of selected) {
        const e = registry.get(id);
        if (e?.object.visible) box.union(e.box);
      }
      if (!box.isEmpty()) {
        let x0 = Infinity,
          y0 = Infinity,
          x1 = -Infinity,
          y1 = -Infinity;
        for (let i = 0; i < 8; i++) {
          v.set(
            i & 1 ? box.max.x : box.min.x,
            i & 2 ? box.max.y : box.min.y,
            i & 4 ? box.max.z : box.min.z,
          ).project(camera);
          const x = (v.x * 0.5 + 0.5) * w,
            y = (-v.y * 0.5 + 0.5) * h;
          x0 = Math.min(x0, x);
          y0 = Math.min(y0, y);
          x1 = Math.max(x1, x);
          y1 = Math.max(y1, y);
        }
        // Only when it is not most of the screen (zoomed into the selection).
        if ((x1 - x0) * (y1 - y0) < 0.4 * w * h)
          avoid.push({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
      }
    }

    // Screen cells covered by the visible anatomy (sampled vertices, one cell around each), so
    // labels can keep off it where there is room (owner review 7).
    const CELL = 8;
    const cols = Math.ceil(w / CELL);
    const rows = Math.ceil(h / CELL);
    const occ = new Uint8Array(cols * rows);
    for (const e of visible.values()) {
      const dist = camPos.distanceTo(e.sphere.center);
      const rPx = (e.sphere.radius * pxPerMeterAt1m) / Math.max(dist, 1e-6);
      const want = Math.min(1500, Math.max(6, Math.round((rPx * rPx) / 30)));
      for (const m of e.meshes) {
        const pos = m.geometry.getAttribute("position");
        if (!pos) continue;
        const step = Math.max(1, Math.floor(pos.count / want));
        for (let i = 0; i < pos.count; i += step) {
          v.set(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(m.matrixWorld).project(camera);
          if (v.z > 1) continue;
          const cx = Math.floor(((v.x * 0.5 + 0.5) * w) / CELL);
          const cy = Math.floor(((-v.y * 0.5 + 0.5) * h) / CELL);
          for (let yy = cy - 1; yy <= cy + 1; yy++)
            for (let xx = cx - 1; xx <= cx + 1; xx++)
              if (xx >= 0 && yy >= 0 && xx < cols && yy < rows) occ[yy * cols + xx] = 1;
        }
      }
    }
    const occupied: Occupancy = { cell: CELL, cols, rows, data: occ };

    // Spread over the body: candidates taken in turn from four bands down the outline (each band
    // most important first), so the upper body gets labels too (owner review 7).
    if (outline && outline.h > 0) {
      const bands = new Map<number, typeof candidates>();
      for (const c of candidates) {
        const b = Math.min(3, Math.max(0, Math.floor(((c.ay - outline.y) / outline.h) * 4)));
        (bands.get(b) ?? bands.set(b, []).get(b)!).push(c);
      }
      for (const list of bands.values()) list.sort((a, b) => b.importance - a.importance);
      const turn: typeof candidates = [];
      for (let k = 0; turn.length < candidates.length; k++)
        for (let b = 0; b < 4; b++) {
          const c = bands.get(b)?.[k];
          if (c) turn.push(c);
        }
      // Phones: every group label gets its turn before single structures (owner review 8).
      if (phone) {
        const isGroup = (c: (typeof candidates)[number]) => c.id.startsWith("group:");
        turn.sort((a, b) => Number(isGroup(b)) - Number(isGroup(a)));
      }
      // A pair's two sides are tried one after the other, so the second finds room next to
      // where the first went (owner review 8: one hand placed, the other not, so neither).
      const seq: typeof candidates = [];
      const done = new Set<string>();
      for (const c of turn) {
        if (done.has(c.id)) continue;
        seq.push(c);
        done.add(c.id);
        const mate = c.pair ? turn.find((o) => o.pair === c.pair && !done.has(o.id)) : undefined;
        if (mate) {
          seq.push(mate);
          done.add(mate.id);
        }
      }
      turn.splice(0, turn.length, ...seq);
      // Selected structures stay first; then the turns.
      turn.forEach((c, i) => {
        if (c.importance < 1e6) c.importance = 1e5 - i;
      });
    }

    // 4–5. Placement, preferring the previous labels and slots. Left/right pairs: both or neither
    // (when both are in view): a label whose partner was found but not placed is dropped, and the
    // layout runs again without it.
    const previous = new Map(ls.items.map((it) => [it.id, it.slot]));
    const inViewPairs = new Map<string, number>();
    for (const u of ranked) if (u.pair) inViewPairs.set(u.pair, (inViewPairs.get(u.pair) ?? 0) + 1);
    const candidatePairs = new Map<string, number>();
    for (const c of candidates)
      if (c.pair) candidatePairs.set(c.pair, (candidatePairs.get(c.pair) ?? 0) + 1);
    // Both sides on screen but one not visible: neither.
    let pool = candidates.filter(
      (c) => !c.pair || (inViewPairs.get(c.pair) ?? 0) < 2 || candidatePairs.get(c.pair) === 2,
    );
    // Keep clear of the toolbar (bottom centre on desktop and tablets, top right on phones) and, on
    // phones, of the info sheet when it is open.
    const ui = useUiStore.getState();
    const insets = phone
      ? { top: 64, bottom: ui.infoOpen ? sheetHeight(ui.sheet, h) + 8 : 8 }
      : { bottom: 76 };
    let placed: ReturnType<typeof layoutLabels> = [];
    let firstRound: string[] = [];
    for (let round = 0; round < 8; round++) {
      placed = layoutLabels({
        candidates: pool,
        viewport: { w, h },
        avoid,
        previous,
        max,
        insets,
        occupied,
        ...(outline ? { outline } : {}),
      });
      if (round === 0) firstRound = placed.map((p) => p.id);
      const shown = new Set(placed.map((p) => p.id));
      const pairOf = new Map(pool.map((c) => [c.id, c.pair]));
      const placedPairs = new Map<string, number>();
      for (const p of placed) {
        const k = pairOf.get(p.id);
        if (k) placedPairs.set(k, (placedPairs.get(k) ?? 0) + 1);
      }
      const lonely = pool.filter(
        (c) =>
          c.pair &&
          shown.has(c.id) &&
          (candidatePairs.get(c.pair) ?? 0) === 2 &&
          placedPairs.get(c.pair) === 1,
      );
      if (!lonely.length) break;
      const drop = new Set(lonely.map((c) => c.pair));
      pool = pool.filter((c) => !c.pair || !drop.has(c.pair));
    }
    // All candidates: after the last round the pool may have lost a pair that `placed` still has.
    const byId = new Map(candidates.map((c) => [c.id, c]));
    // Still one side of a pair whose other side is a candidate: leave it out (both or neither).
    const placedPairCount = new Map<string, number>();
    for (const p of placed) {
      const k = byId.get(p.id)?.pair;
      if (k) placedPairCount.set(k, (placedPairCount.get(k) ?? 0) + 1);
    }
    placed = placed.filter((p) => {
      const k = byId.get(p.id)?.pair;
      return !k || candidatePairs.get(k) !== 2 || placedPairCount.get(k) === 2;
    });
    const items: LabelItem[] = placed.map((p) => {
      const c = byId.get(p.id)!;
      return {
        id: p.id,
        target: c.target,
        text: c.text,
        slot: p.slot,
        anchor: p.anchor ? (c.altAnchors[p.anchor - 1] ?? c.anchor) : c.anchor,
        w: c.w,
        h: c.h,
        dx: p.dx,
        dy: p.dy,
        side: p.side,
      };
    });
    useLabelsStore.getState().setItems(items);
    project(items);
    // Measurement only (?perf=1): what was ranked, which passed the visibility rays, what placed.
    if (typeof location !== "undefined" && new URLSearchParams(location.search).get("perf") === "1")
      (window as unknown as { __zoatomyLabels?: unknown }).__zoatomyLabels = {
        ranked: ranked.map((u) => `${u.text} ${Math.round(u.importance)}`),
        candidates: candidates.map((c) => c.text),
        points: candidates.map((c) => ({
          text: c.text,
          at: [Math.round(c.ax), Math.round(c.ay)],
          alts: (c.alts ?? []).map(([x, y]) => [Math.round(x), Math.round(y)]),
        })),
        placed: items.map((it) => it.text),
        firstRound,
        order: pool
          .slice()
          .sort((a, b) => b.importance - a.importance)
          .map((c) => c.id),
      };
  };

  // A pending layout counts as motion for `data-settled` (owner review 12).
  const schedule = () => {
    if (state.timer) clearTimeout(state.timer);
    useMotionStore.getState().setBusy("labels", true);
    state.timer = setTimeout(() => {
      state.timer = 0;
      layout();
      useMotionStore.getState().setBusy("labels", false);
    }, SETTLE_MS);
  };

  useEffect(() => {
    const unsubs = [
      useLabelsStore.subscribe((s, p) => {
        if (s.enabled !== p.enabled || s.latin !== p.latin) {
          if (s.enabled) schedule();
          else {
            if (state.timer) clearTimeout(state.timer);
            state.timer = 0;
            useMotionStore.getState().setBusy("labels", false);
          }
        }
      }),
      useVisibilityStore.subscribe(() => useLabelsStore.getState().enabled && schedule()),
      useSelectionStore.subscribe((s, p) => {
        if (s.selectedIds !== p.selectedIds && useLabelsStore.getState().enabled) schedule();
      }),
      registry.subscribe(() => useLabelsStore.getState().enabled && schedule()),
      useUiStore.subscribe((s, p) => {
        if (
          (s.layout !== p.layout || s.sheet !== p.sheet || s.infoOpen !== p.infoOpen) &&
          useLabelsStore.getState().enabled
        )
          schedule();
      }),
    ];
    if (useLabelsStore.getState().enabled) schedule();
    // Text widths measured with a fallback font are thrown away once the web font is ready.
    void document.fonts?.ready.then(() => {
      widthCache.clear();
      if (useLabelsStore.getState().enabled) schedule();
    });
    return () => {
      unsubs.forEach((u) => u());
      if (state.timer) clearTimeout(state.timer);
      useMotionStore.getState().setBusy("labels", false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [registry]);

  // While the camera moves: keep the same labels on their anchors; lay out again once it settles.
  useFrame(() => {
    const ls = useLabelsStore.getState();
    if (!ls.enabled) return;
    const e = camera.matrixWorld.elements;
    // The exploded view moves structures: lay out again when it settles (ADR 0038).
    const key = `${gl.domElement.clientWidth}x${gl.domElement.clientHeight}|${registry.displayVersion}|${e.map((n) => n.toFixed(5)).join(",")}`;
    if (key === state.key) return;
    state.key = key;
    if (ls.items.length) project(ls.items);
    schedule();
  });

  return null;
}
