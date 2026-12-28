import { useEffect, useMemo } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import {
  AlwaysStencilFunc,
  BackSide,
  type BufferGeometry,
  Color,
  DoubleSide,
  Group,
  InvertStencilOp,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  NotEqualStencilFunc,
  PlaneGeometry,
  Quaternion,
  ReplaceStencilOp,
  Sphere,
  Vector2,
  Vector3,
  type Material,
} from "three";
import { getCatalogIndex } from "@/data/catalogIndex";
import { cutPlane, cutViewDirection, isCutSystem } from "@/lib/cut";
import { useSpeciesStore } from "@/state/speciesStore";
import { useCameraStore } from "@/state/cameraStore";
import { useToolsStore } from "@/state/toolsStore";
import { useCutHandleStore } from "@/state/cutHandleStore";
import { useVisibilityStore } from "@/state/visibilityStore";
import type { RegisteredStructure } from "../registry/StructureRegistry";
import { useEngine } from "../scene/EngineContext";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import { LineSegments2 } from "three/examples/jsm/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/examples/jsm/lines/LineSegmentsGeometry.js";
import { closeForCap, type Closure } from "./closure";
import { CONTOUR_SHADE, PlaneRegion, contourOf } from "./contours";
import { cutReport } from "./cutReport";

const ORDER = 1000; // after every normal opaque draw (renderOrder 0)
/** Outlines are left out for structures whose cut face is smaller than this on screen (CSS px). */
const MIN_OUTLINE_PX = 8;
/**
 * An outline segment this close to a higher-ranked structure's outline is left out too (metres on
 * the plane): a muscle wrapped tightly around a rib crosses the rib's edge back and forth and read
 * as a dashed, frayed edge (owner review 9). The rib's own outline marks that border.
 */
const OUTLINE_SHARED_EDGE = 0.0012;
/** The floating toolbar at the bottom of the viewport (CSS px), kept clear when framing. */
const TOOLBAR_PX = 80;
type Vec3T = [number, number, number];
/** Camera distance (m) up to which outlines keep their full close-up width and strength. */
const OUTLINE_FULL_DISTANCE = 0.8;
const sphere = new Sphere();
const zAxis = new Vector3(0, 0, 1);
const q = new Quaternion();
const pa = new Vector3();
const pb = new Vector3();
const pc = new Vector3();

/**
 * Size of the largest connected piece of a cut outline on the plane (the diagonal of its (u, v)
 * bounds): a nerve may cross the plane as one large trunk and several specks.
 */
function extentOf(uv: Float32Array): number {
  const n = uv.length / 4;
  const parent = Array.from({ length: n }, (_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]!]!;
    return i;
  };
  const at = new Map<string, number>();
  for (let s = 0; s < n; s++)
    for (let e = 0; e < 2; e++) {
      const k = `${Math.round(uv[s * 4 + e * 2]! * 2e5)},${Math.round(uv[s * 4 + e * 2 + 1]! * 2e5)}`;
      const j = at.get(k);
      if (j === undefined) at.set(k, s);
      else parent[find(s)] = find(j);
    }
  const box = new Map<number, number[]>();
  for (let s = 0; s < n; s++) {
    const r = find(s);
    const b = box.get(r) ?? [Infinity, Infinity, -Infinity, -Infinity];
    for (let e = 0; e < 2; e++) {
      const u = uv[s * 4 + e * 2]!,
        v = uv[s * 4 + e * 2 + 1]!;
      b[0] = Math.min(b[0]!, u);
      b[1] = Math.min(b[1]!, v);
      b[2] = Math.max(b[2]!, u);
      b[3] = Math.max(b[3]!, v);
    }
    box.set(r, b);
  }
  let best = 0;
  for (const b of box.values()) best = Math.max(best, Math.hypot(b[2]! - b[0]!, b[3]! - b[1]!));
  return best;
}

/** Its cut face is smaller on screen than its preset's `capMinPx` (owner review 9). */
function tooSmall(pr: CapProxy, pxPerMetre: number): boolean {
  return (
    pr.minPx > 0 &&
    pr.extent !== undefined &&
    Number.isFinite(pxPerMetre) &&
    pr.extent * pxPerMetre < pr.minPx
  );
}

/** One cap group: the closed meshes of one colour, their stencil proxies and their cap quad. */
interface CapGroup {
  /** Highest fill priority among its structures' presets; groups draw in priority order. */
  priority: number;
  /** Draw position among the crossing groups (later draws on top); set on each rebuild. */
  rank: number;
  stencil: MeshBasicMaterial;
  cap: MeshStandardMaterial;
  quad: Mesh;
  /** `source` gives the bounds for the crossing test (the closure proxy is its own source). */
  proxies: CapProxy[];
}

interface CapProxy {
  source: Mesh;
  mesh: Mesh;
  parts: readonly Mesh[];
  /** Crosses the plane (the mesh itself may still be hidden as too small). */
  hit?: boolean;
  /** Smallest cut face on screen that gets a fill (preset `capMinPx`, CSS px), 0 for any. */
  minPx: number;
  /** Size of its cut face on the plane (m), from the last outline pass. */
  extent?: number;
}

/**
 * Cross-section (ADR 0035, FR-EXP-07). Moves the shared clipping plane and fills cut faces:
 * - closed meshes: stencil caps per colour. The group's crossing meshes draw both faces once,
 *   inverting the stencil at each surface (so an odd count, inside a solid, leaves it non-zero),
 *   then a quad on the plane in the cap colour draws where it is not 0, and resets it;
 * - open meshes (the spec's fallback, CLAUDE.md §6.7): their back faces in the flat cap colour.
 * Only meshes whose bounding sphere crosses the plane take part. No mesh is altered.
 */
export function ClippingController() {
  const { registry, materials } = useEngine();
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const invalidate = useThree((s) => s.invalidate);
  const camera = useThree((s) => s.camera);
  const lineMaterial = useMemo(
    () =>
      new LineMaterial({ vertexColors: true, linewidth: 2, worldUnits: false, transparent: true }),
    [],
  );
  // Set by the effect: re-assembles the outlines when the zoom changes by a step.
  const outlineScale = useMemo(() => ({ update: (pxPerMetre: number) => void pxPerMetre }), []);
  const root = useMemo(() => {
    const g = new Group();
    g.name = "cross-section-caps";
    return g;
  }, []);

  useEffect(() => {
    gl.localClippingEnabled = true;
    scene.add(root);
    const groups = new Map<string, CapGroup>();
    const fallbacks: { mesh: Mesh; source: Mesh; color: string }[] = [];
    const fallbackMats = new Map<string, MeshBasicMaterial>();
    let quadSize = 4;

    const stencilMaterial = () =>
      new MeshBasicMaterial({
        side: DoubleSide,
        colorWrite: false,
        depthWrite: false,
        depthTest: false,
        clippingPlanes: [materials.clipPlane],
        stencilWrite: true,
        stencilFunc: AlwaysStencilFunc,
        stencilFail: InvertStencilOp,
        stencilZFail: InvertStencilOp,
        stencilZPass: InvertStencilOp,
      });
    const capGroup = (color: string): CapGroup => {
      let g = groups.get(color);
      if (g) return g;
      const cap = new MeshStandardMaterial({
        color: new Color(color),
        roughness: 0.85,
        metalness: 0,
        side: DoubleSide,
        stencilWrite: true,
        stencilRef: 0,
        stencilFunc: NotEqualStencilFunc,
        stencilFail: ReplaceStencilOp,
        stencilZFail: ReplaceStencilOp,
        stencilZPass: ReplaceStencilOp,
      });
      const quad = new Mesh(new PlaneGeometry(1, 1), cap);
      quad.name = `cap:${color}`;
      quad.visible = false;
      quad.raycast = () => undefined;
      root.add(quad);
      g = {
        priority: -Infinity,
        rank: 0,
        stencil: stencilMaterial(),
        cap,
        quad,
        proxies: [],
      };
      groups.set(color, g);
      return g;
    };
    const proxyOf = (source: Mesh, material: Material, order: number) => {
      const m = new Mesh(source.geometry, material);
      m.matrixAutoUpdate = false;
      m.matrix.copy(source.matrixWorld);
      m.matrixWorld.copy(source.matrixWorld);
      m.renderOrder = order;
      m.raycast = () => undefined; // never picked
      m.visible = false;
      root.add(m);
      return m;
    };

    // Outlines of each structure on the cut face (owner review 7): where its surface meets the
    // plane, a thin line a little darker than its fill. They separate neighbouring structures of
    // one colour and cover the fill's stair-stepped edge. Hidden while the plane moves; recomputed
    // when it stops.
    const lines = new LineSegments2(new LineSegmentsGeometry(), lineMaterial);
    lines.name = "cross-section-outlines";
    lines.renderOrder = ORDER + 999;
    lines.frustumCulled = false;
    lines.visible = false;
    lines.raycast = () => undefined;
    root.add(lines);
    let contourTimer: ReturnType<typeof setTimeout> | undefined;
    const lift = new Vector3();
    /**
     * Each structure's outline on the plane (one piece per cap-group structure or fallback mesh),
     * kept only where its own fill is on top (owner review 8: no outlines showing through a fill
     * drawn over them), with its size on the plane so tiny ones can be left out when far away.
     */
    /** A cut-face framing waiting for the outline pass (transverse cuts). */
    let framePending: ((box: { min: Vec3T; max: Vec3T }, points?: Vec3T[]) => void) | null = null;
    /** Screen pixels per metre at the target, from the last outline assembly. */
    let pxPerMetreNow = NaN;
    let pieces: { color: Color; kept: Float32Array; extent: number; proxy?: CapProxy }[] = [];
    /**
     * The outline work, in steps: it yields after each structure, so the runner below spreads it
     * over short time slices and no single task blocks a frame (up to ~0.3 s in all for a
     * full-body cut).
     */
    function* contourSteps(): Generator<void, void, void> {
      const cut = useToolsStore.getState().cut;
      if (!cut.active) {
        lines.visible = false;
        pieces = [];
        return;
      }
      let work = 0;
      const plane = materials.clipPlane;
      // A hair toward the camera's side, so the lines sit on top of the fill.
      lift
        .copy(plane.normal)
        .multiplyScalar(plane.distanceToPoint(camera.position) >= 0 ? 2e-4 : -2e-4);
      // Plane coordinates (u, v) for the "under a fill drawn on top" test.
      const n = plane.normal;
      const U = new Vector3()
        .crossVectors(n, Math.abs(n.y) < 0.9 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0))
        .normalize();
      const V = new Vector3().crossVectors(n, U);
      const toUV = (pos: number[]) => {
        const uv = new Float32Array((pos.length / 3) * 2);
        for (let i = 0, j = 0; i < pos.length; i += 3, j += 2) {
          uv[j] = pos[i]! * U.x + pos[i + 1]! * U.y + pos[i + 2]! * U.z;
          uv[j + 1] = pos[i]! * V.x + pos[i + 1]! * V.y + pos[i + 2]! * V.z;
        }
        return uv;
      };
      type Raw = {
        rank: number;
        color: Color;
        pos: number[];
        uv: Float32Array;
        proxy?: CapProxy;
      };
      const raw: Raw[] = [];
      const byRank = new Map<number, Float32Array[]>();
      for (const [color, g] of groups) {
        if (!g.quad.visible) continue;
        const shade = new Color(color).multiplyScalar(CONTOUR_SHADE);
        for (const pr of g.proxies) {
          if (!pr.hit) continue;
          const pos: number[] = [];
          const t = performance.now();
          for (const m of pr.parts) contourOf(m, plane, null, pos, null, lift);
          work += performance.now() - t;
          yield;
          if (!pos.length) {
            pr.extent = 0;
            continue;
          }
          const uv = toUV(pos);
          pr.extent = extentOf(uv);
          raw.push({ rank: g.rank, color: shade, pos, uv, proxy: pr });
          const list = byRank.get(g.rank);
          if (list) list.push(uv);
          else byRank.set(g.rank, [uv]);
        }
      }
      // Fallbacks (open meshes, thin sheets) draw under every cap.
      for (const f of fallbacks)
        if (f.mesh.visible) {
          const pos: number[] = [];
          const t = performance.now();
          contourOf(f.source, plane, null, pos, null, lift);
          work += performance.now() - t;
          yield;
          if (pos.length)
            raw.push({
              rank: -1,
              color: new Color(f.color).multiplyScalar(CONTOUR_SHADE),
              pos,
              uv: toUV(pos),
            });
        }
      // Each cap group's filled region (all its crossing structures, as its stencil sees them).
      const regions = [...byRank]
        .map(([rank, parts]) => {
          const all = new Float32Array(parts.reduce((a, p) => a + p.length, 0));
          let o = 0;
          for (const p of parts) {
            all.set(p, o);
            o += p.length;
          }
          return { rank, region: new PlaneRegion(all) };
        })
        .sort((a, b) => a.rank - b.rank);
      let filterMs = 0;
      let kept = 0;
      const next: typeof pieces = [];
      for (const r of raw) {
        yield;
        const tFilter = performance.now();
        const above = regions.filter((x) => x.rank > r.rank).map((x) => x.region);
        // Kept segments, then joined into connected pieces (shared end points), each with its size
        // on the plane: a structure nearly flat in the plane leaves scattered fragments, and tiny
        // ones read as specks (owner review 8).
        const keptIdx: number[] = [];
        for (let s = 0; s < r.uv.length; s += 4) {
          const mu = (r.uv[s]! + r.uv[s + 2]!) / 2;
          const mv = (r.uv[s + 1]! + r.uv[s + 3]!) / 2;
          if (!above.some((g) => g.contains(mu, mv) || g.near(mu, mv, OUTLINE_SHARED_EDGE)))
            keptIdx.push(s / 4);
        }
        kept += keptIdx.length;
        if (!keptIdx.length) continue;
        const parent = keptIdx.map((_, i) => i);
        const find = (i: number): number => {
          while (parent[i] !== i) i = parent[i] = parent[parent[i]!]!;
          return i;
        };
        const at = new Map<string, number>();
        keptIdx.forEach((seg, i) => {
          for (let e = 0; e < 2; e++) {
            const k = `${Math.round(r.uv[seg * 4 + e * 2]! * 2e5)},${Math.round(r.uv[seg * 4 + e * 2 + 1]! * 2e5)}`;
            const j = at.get(k);
            if (j === undefined) at.set(k, i);
            else parent[find(i)] = find(j);
          }
        });
        const comps = new Map<number, number[]>();
        keptIdx.forEach((_, i) => {
          const root = find(i);
          const c = comps.get(root);
          if (c) c.push(i);
          else comps.set(root, [i]);
        });
        for (const members of comps.values()) {
          let minU = Infinity,
            maxU = -Infinity,
            minV = Infinity,
            maxV = -Infinity;
          const out = new Float32Array(members.length * 6);
          members.forEach((i, m) => {
            const seg = keptIdx[i]!;
            for (let e = 0; e < 2; e++) {
              const u = r.uv[seg * 4 + e * 2]!,
                v = r.uv[seg * 4 + e * 2 + 1]!;
              minU = Math.min(minU, u);
              maxU = Math.max(maxU, u);
              minV = Math.min(minV, v);
              maxV = Math.max(maxV, v);
            }
            out.set(r.pos.slice(seg * 6, seg * 6 + 6), m * 6);
          });
          next.push({
            color: r.color,
            kept: out,
            extent: Math.hypot(maxU - minU, maxV - minV),
            ...(r.proxy ? { proxy: r.proxy } : {}),
          });
        }
        filterMs += performance.now() - tFilter;
      }
      pieces = next;
      assembleKey = NaN;
      if (framePending) {
        const frame = framePending;
        framePending = null;
        // Every crossing point (sampled), including outlines under other fills.
        const pts: Vec3T[] = [];
        const total = raw.reduce((a, r) => a + r.pos.length / 3, 0);
        const step = Math.max(1, Math.floor(total / 6000));
        let i = 0;
        const lo = [Infinity, Infinity, Infinity];
        const hi = [-Infinity, -Infinity, -Infinity];
        for (const r of raw)
          for (let k = 0; k < r.pos.length; k += 3, i++) {
            if (i % step) continue;
            const p: Vec3T = [r.pos[k]!, r.pos[k + 1]!, r.pos[k + 2]!];
            pts.push(p);
            for (let c = 0; c < 3; c++) {
              lo[c] = Math.min(lo[c]!, p[c]!);
              hi[c] = Math.max(hi[c]!, p[c]!);
            }
          }
        if (pts.length) frame({ min: lo as Vec3T, max: hi as Vec3T }, pts);
      }
      cutReport.contourSegments = kept;
      cutReport.contourHidden = raw.reduce((a, r) => a + r.pos.length / 6, 0) - kept;
      cutReport.contourFilterMs = Math.round(filterMs);
      cutReport.contourMs = Math.round(work + filterMs);
      invalidate();
    }
    let contourJob = 0;
    /** Runs the outline steps in slices of about 8 ms; a newer run (or a moving plane) cancels it. */
    const computeContours = () => {
      contourTimer = undefined;
      const id = ++contourJob;
      const steps = contourSteps();
      const t0 = performance.now();
      const run = () => {
        if (id !== contourJob) return;
        const until = performance.now() + 8;
        while (performance.now() < until) {
          if (steps.next().done) {
            cutReport.contourWallMs = Math.round(performance.now() - t0);
            return;
          }
        }
        contourTimer = setTimeout(run, 0);
      };
      run();
    };
    /**
     * Builds the drawn outlines from the pieces, leaving out structures smaller than MIN_OUTLINE_PX
     * on screen at this zoom (owner review 8). Re-run when the zoom changes by a step.
     */
    let assembleKey = NaN;
    const assemble = (pxPerMetre: number) => {
      const positions: number[] = [];
      const colors: number[] = [];
      let small = 0;
      pxPerMetreNow = pxPerMetre;
      // Structures too small on screen for their preset: no fill either (owner review 9).
      let hidden = false;
      for (const g of groups.values())
        for (const pr of g.proxies) {
          const show = !!pr.hit && !tooSmall(pr, pxPerMetre);
          if (pr.mesh.visible !== show && root.visible) {
            pr.mesh.visible = show;
            hidden = true;
          }
        }
      if (hidden) invalidate();
      for (const p of pieces) {
        if (p.extent * pxPerMetre < MIN_OUTLINE_PX || (p.proxy && tooSmall(p.proxy, pxPerMetre))) {
          small++;
          continue;
        }
        for (let i = 0; i < p.kept.length; i++) positions.push(p.kept[i]!);
        for (let i = 0; i < p.kept.length; i += 3) colors.push(p.color.r, p.color.g, p.color.b);
      }
      const geo = new LineSegmentsGeometry();
      if (positions.length) {
        geo.setPositions(positions);
        geo.setColors(colors);
      }
      lines.geometry.dispose();
      lines.geometry = geo;
      lines.visible = positions.length > 0;
      cutReport.contourSmall = small;
      invalidate();
    };
    outlineScale.update = (pxPerMetre: number) => {
      if (!pieces.length || useToolsStore.getState().cutDragging) return;
      const key = Math.round(Math.log(pxPerMetre) / Math.log(1.25));
      if (key === assembleKey) return;
      assembleKey = key;
      assemble(pxPerMetre);
    };
    const noFill =
      typeof location !== "undefined" &&
      new URLSearchParams(location.search).get("capfill") === "0";
    // Measurement only: `?contours=0` leaves the outlines out.
    const noContours =
      typeof location !== "undefined" &&
      new URLSearchParams(location.search).get("contours") === "0";
    const scheduleContours = () => {
      lines.visible = false;
      pieces = [];
      contourJob++;
      if (contourTimer) clearTimeout(contourTimer);
      if (noContours) return;
      if (useToolsStore.getState().cutDragging) return;
      contourTimer = setTimeout(computeContours, 120);
    };

    // Open structures closed for the fill only (welded seams, small holes fanned), once each.
    const closures = new Map<string, Closure>();
    const closedProxy = (
      geometry: BufferGeometry,
      first: Mesh,
      material: Material,
      order: number,
    ) => {
      const m = new Mesh(geometry, material);
      m.matrixAutoUpdate = false;
      m.matrix.copy(first.matrixWorld);
      m.matrixWorld.copy(first.matrixWorld);
      m.renderOrder = order;
      m.raycast = () => undefined;
      m.visible = false;
      root.add(m);
      return m;
    };

    /** Rebuilds which meshes take part (switch, systems, visibility, loads). */
    const rebuild = () => {
      for (const g of groups.values()) {
        for (const p of g.proxies) root.remove(p.mesh);
        g.proxies = [];
        g.quad.visible = false;
        g.priority = -Infinity;
      }
      for (const f of fallbacks) root.remove(f.mesh);
      fallbacks.length = 0;
      const cut = useToolsStore.getState().cut;
      const catalog = useSpeciesStore.getState().catalog;
      cutReport.open = [];
      cutReport.closedForFill = [];
      if (!cut.active || !catalog) {
        update();
        return;
      }
      const t0 = performance.now();
      const index = getCatalogIndex(catalog);
      const order = new Map<string, number>();
      const open = new Set<string>();
      const leaveOut = new Set<string>(catalog.manifest.cutLeaveOut.map((x) => x.id));
      for (const e of registry.entries()) {
        const s = index.get(e.id);
        if (!s || !e.object.visible || leaveOut.has(e.id) || !isCutSystem(cut, s.systems)) continue;
        addEntry(e, order, open);
      }
      // Draw order: by fill priority (inner or thinner structures on top), then first seen.
      const ranked = [...groups.values()]
        .filter((g) => g.proxies.length)
        .sort(
          (a, b) =>
            a.priority - b.priority ||
            (order.get(a.cap.color.getHexString()) ?? 0) -
              (order.get(b.cap.color.getHexString()) ?? 0),
        );
      ranked.forEach((g, rank) => {
        g.rank = rank;
        g.quad.renderOrder = ORDER + rank * 2 + 1;
        for (const pr of g.proxies) pr.mesh.renderOrder = ORDER + rank * 2;
      });
      cutReport.open = [...open];
      cutReport.rebuildMs = Math.round(performance.now() - t0);
      warmDrag();
      const box = registry.boundingBox();
      if (box) quadSize = box.getSize(new Vector3()).length() * 1.2;
      update();
    };
    const addEntry = (e: RegisteredStructure, order: Map<string, number>, open: Set<string>) => {
      {
        // Thin sheets (skin, fasciae): their own back faces draw the rim (the fallback below).
        const sheet = materials.capSheet(e.meshPresets[0]!);
        const closed = !sheet && (e.object.userData as { closed?: boolean }).closed !== false;
        // All of a structure's meshes fill in one colour (its first preset), so a seam between
        // its parts (e.g. a muscle and its tendon) doesn't break the fill.
        const color = materials.capColor(e.meshPresets[0]!);
        const key = new Color(color).getHexString();
        if (!order.has(key)) order.set(key, order.size);
        const k = order.get(key)!;
        const priority = materials.capPriority(e.meshPresets[0]!);
        const minPx = materials.capMinPx(e.meshPresets[0]!);
        if (!closed && !sheet && e.meshes.length) {
          let c = closures.get(e.id);
          if (!c) {
            c = closeForCap(e.meshes);
            closures.set(e.id, c);
          }
          if (c.geometry) {
            const g = capGroup(color);
            g.priority = Math.max(g.priority, priority);
            g.quad.renderOrder = ORDER + k * 2 + 1;
            const mesh = closedProxy(c.geometry, e.meshes[0]!, g.stencil, ORDER + k * 2);
            g.proxies.push({ source: mesh, mesh, parts: e.meshes, minPx });
            cutReport.closedForFill.push({
              id: e.id,
              welded: c.welded,
              filled: c.filled,
              largestFilledMm: Math.round(c.largestFilled * 10000) / 10,
            });
            return;
          }
        }
        e.meshes.forEach((m, i) => {
          if (closed) {
            const g = capGroup(color);
            g.priority = Math.max(g.priority, priority);
            g.quad.renderOrder = ORDER + k * 2 + 1;
            g.proxies.push({
              source: m,
              mesh: proxyOf(m, g.stencil, ORDER + k * 2),
              parts: [m],
              minPx,
            });
          } else {
            const color = materials.capColor(e.meshPresets[i]!);
            let mat = fallbackMats.get(color);
            if (!mat) {
              mat = new MeshBasicMaterial({
                color: new Color(color),
                side: BackSide,
                clippingPlanes: [materials.clipPlane],
              });
              fallbackMats.set(color, mat);
            }
            fallbacks.push({ mesh: proxyOf(m, mat, 0), source: m, color });
            if (!sheet) open.add(e.id);
          }
        });
      }
    };

    const crosses = (source: Mesh) => {
      const g = source.geometry;
      if (!g.boundingSphere) g.computeBoundingSphere();
      sphere.copy(g.boundingSphere!).applyMatrix4(source.matrixWorld);
      return Math.abs(materials.clipPlane.distanceToPoint(sphere.center)) <= sphere.radius;
    };

    /** Moves the plane; shows only what crosses it. */
    const update = () => {
      const cut = useToolsStore.getState().cut;
      const catalog = useSpeciesStore.getState().catalog;
      const box = registry.boundingBox();
      if (!catalog || !box || !cut.active) {
        // Far away: nothing is clipped, even by a stale clipped variant.
        materials.clipPlane.normal.set(0, 1, 0);
        materials.clipPlane.constant = 1e6;
        for (const g of groups.values()) g.quad.visible = false;
        cutReport.crossing = 0;
        invalidate();
        return;
      }
      const p = cutPlane(cut, catalog.manifest.anatomicalFrame, {
        min: [box.min.x, box.min.y, box.min.z],
        max: [box.max.x, box.max.y, box.max.z],
      });
      materials.clipPlane.normal.set(...p.normal);
      materials.clipPlane.constant = p.constant;
      cutReport.plane = [...p.normal, p.constant];
      // Dragging: the cut materials fill their own back faces (no stencil, no outlines).
      // Measurement only: `?capfill=0` keeps the stencil fill off (as while dragging).
      if (useToolsStore.getState().cutDragging || noFill) {
        root.visible = false;
        scheduleContours();
        invalidate();
        return;
      }
      root.visible = true;
      let crossing = 0;
      for (const g of groups.values()) {
        let any = false;
        for (const pr of g.proxies) {
          const hit = crosses(pr.source);
          pr.hit = hit;
          // Until the outline pass measures it again, keep the last verdict on its size.
          pr.mesh.visible = hit && !tooSmall(pr, pxPerMetreNow);
          if (hit) {
            any = true;
            crossing++;
          }
        }
        g.quad.visible = any;
        if (any) {
          // On the plane, facing along its normal, covering the whole model.
          g.quad.position.set(...p.point);
          g.quad.quaternion.copy(q.setFromUnitVectors(zAxis, materials.clipPlane.normal));
          g.quad.scale.setScalar(quadSize);
          g.quad.updateMatrixWorld();
        }
      }
      for (const f of fallbacks) f.mesh.visible = crosses(f.source);
      cutReport.crossing = crossing;
      scheduleContours();
      invalidate();
    };

    cutReport.audit = () => {
      const out: { id: string; open: number; nonManifold: number }[] = [];
      for (const g of groups.values())
        for (const pr of g.proxies) {
          if (!pr.mesh.visible) continue;
          const geo = pr.mesh.geometry;
          const p = geo.getAttribute("position");
          const key = new Map<string, number>();
          const id = (v: number) => {
            const k = `${p.getX(v).toFixed(6)},${p.getY(v).toFixed(6)},${p.getZ(v).toFixed(6)}`;
            let r = key.get(k);
            if (r === undefined) key.set(k, (r = key.size));
            return r;
          };
          const idx = geo.getIndex();
          const n = idx ? idx.count : p.count;
          const edges = new Map<string, number>();
          for (let t = 0; t + 2 < n; t += 3) {
            const v = [0, 1, 2].map((k) => id(idx ? idx.getX(t + k) : t + k));
            if (v[0] === v[1] || v[1] === v[2] || v[0] === v[2]) continue;
            for (let k = 0; k < 3; k++) {
              const a = v[k]!,
                b = v[(k + 1) % 3]!;
              const kk = a < b ? `${a},${b}` : `${b},${a}`;
              edges.set(kk, (edges.get(kk) ?? 0) + 1);
            }
          }
          let open = 0,
            nonManifold = 0;
          for (const c of edges.values()) {
            if (c % 2 === 1) open++;
            if (c > 2) nonManifold++;
          }
          if (open || nonManifold)
            out.push({ id: registry.idForObject(pr.source) ?? pr.source.name, open, nonManifold });
        }
      return out;
    };
    // Compile the double-sided (drag) programs ahead, in idle time, so the first drag doesn't stall.
    let warmed = false;
    const warmDrag = () => {
      if (warmed) return;
      warmed = true;
      const run = () => {
        if (useToolsStore.getState().cutDragging) return;
        materials.clippedDrag(true);
        void gl.compileAsync(scene, camera).finally(() => {
          if (!useToolsStore.getState().cutDragging) materials.clippedDrag(false);
        });
      };
      if ("requestIdleCallback" in window) requestIdleCallback(run, { timeout: 2000 });
      else setTimeout(run, 500);
    };

    // Frame the cut face when the user turns the cut on or picks a direction (owner review 7): seen
    // from the cut-away side, tilted a little so its depth reads, above the panel on phones.
    const frameCut = () => {
      const cut = useToolsStore.getState().cut;
      const catalog = useSpeciesStore.getState().catalog;
      const box = registry.boundingBox();
      if (!cut.active || !catalog || !box) return;
      const f = catalog.manifest.anatomicalFrame;
      const p = cutPlane(cut, f, {
        min: [box.min.x, box.min.y, box.min.z],
        max: [box.max.x, box.max.y, box.max.z],
      });
      const n = new Vector3(...p.normal);
      const lo = new Vector3(Infinity, Infinity, Infinity);
      const hi = new Vector3(-Infinity, -Infinity, -Infinity);
      for (let i = 0; i < 8; i++) {
        pc.set(
          i & 1 ? box.max.x : box.min.x,
          i & 2 ? box.max.y : box.min.y,
          i & 4 ? box.max.z : box.min.z,
        );
        pc.addScaledVector(n, -(n.dot(pc) + p.constant));
        lo.min(pc);
        hi.max(pc);
      }
      const dir = new Vector3(...cutViewDirection(cut.axis, f, cut.flip));
      const request = (box: { min: Vec3T; max: Vec3T }, points?: Vec3T[]) => {
        const h = gl.domElement.clientHeight || 1;
        const w = gl.domElement.clientWidth || 1;
        const inset = useToolsStore.getState().cutPanelInset;
        useCameraStore.getState().request({
          type: "fit",
          box,
          direction: dir.normalize().toArray(),
          up: [...f.up],
          insetBottom: Math.max(inset.bottom, TOOLBAR_PX) / h,
          insetLeft: inset.left / w,
          ...(points ? { points } : {}),
        });
      };
      // Across the body (transverse): the cut face itself, once its outline is measured, centred
      // in the free space (owner review 9: the chest's face sat low under empty space). Along the
      // body: the whole body's outline on the plane.
      if (cut.axis === "transverse") {
        framePending = request;
        scheduleContours();
      } else request({ min: lo.toArray(), max: hi.toArray() });
    };

    rebuild();
    const unsubs = [
      useToolsStore.subscribe((s, p) => {
        if (s.cutDragging !== p.cutDragging) {
          materials.clippedDrag(s.cutDragging);
          update();
        }
        if (s.cutFrameSeq !== p.cutFrameSeq) frameCut();
        if (s.cut === p.cut) return;
        if (s.cut.active !== p.cut.active || s.cut.systems !== p.cut.systems) rebuild();
        else update();
      }),
      useVisibilityStore.subscribe(() => rebuild()),
      registry.subscribe(() => rebuild()),
    ];
    return () => {
      unsubs.forEach((u) => u());
      if (contourTimer) clearTimeout(contourTimer);
      lines.geometry.dispose();
      scene.remove(root);
      root.clear();
      for (const g of groups.values()) {
        g.stencil.dispose();
        g.cap.dispose();
        g.quad.geometry.dispose();
      }
      for (const m of fallbackMats.values()) m.dispose();
    };
  }, [registry, materials, gl, scene, root, invalidate, camera, lineMaterial, outlineScale]);

  // Outline width in device pixels (LineMaterial measures in its resolution's pixels). Thinner and
  // fainter as the camera moves away from the cut (owner review 8); full strength up close.
  const drawSize = useMemo(() => new Vector2(), []);
  const planePoint = useMemo(() => new Vector3(), []);
  useFrame(() => {
    gl.getDrawingBufferSize(drawSize);
    if (!lineMaterial.resolution.equals(drawSize)) lineMaterial.resolution.copy(drawSize);
    if (!useToolsStore.getState().cut.active) return;
    const pl = materials.clipPlane;
    planePoint
      .copy(camera.position)
      .addScaledVector(pl.normal, -pl.distanceToPoint(camera.position));
    // Distance to what the camera orbits (its resting target), else to the plane.
    const target = useCameraStore.getState().pose?.target;
    const d = Math.max(
      0.05,
      target
        ? camera.position.distanceTo(pc.set(target[0], target[1], target[2]))
        : camera.position.distanceTo(planePoint),
    );
    const s = Math.min(1, OUTLINE_FULL_DISTANCE / d);
    const width = 1.25 * gl.getPixelRatio() * Math.max(s, 0.5);
    const opacity = Math.max(s, 0.45);
    if (lineMaterial.linewidth !== width || lineMaterial.opacity !== opacity) {
      lineMaterial.linewidth = width;
      lineMaterial.opacity = opacity;
    }
    const fov = (camera as { fov?: number }).fov ?? 35;
    const pxPerMetre = gl.domElement.clientHeight / (2 * d * Math.tan((fov * Math.PI) / 360));
    outlineScale.update(pxPerMetre);
  });
  useEffect(() => () => lineMaterial.dispose(), [lineMaterial]);

  // Measurement only (`?cutanim=1`, perf/measure.spec.ts): the plane sweeps every frame, as while
  // dragging it, so the cost of a moving plane is measured render-bound (not input-paced).
  const sweep = useMemo(
    () =>
      typeof location !== "undefined" &&
      new URLSearchParams(location.search).get("cutanim") === "1",
    [],
  );
  useFrame((st) => {
    if (!sweep || !useToolsStore.getState().cut.active) return;
    // As a drag does: the drag flag on, the plane moving every frame.
    if (!useToolsStore.getState().cutDragging) useToolsStore.getState().setCutDragging(true);
    useToolsStore.getState().setCut({ position: 0.5 + 0.2 * Math.sin(st.clock.elapsedTime * 2) });
    st.invalidate();
  });

  // The drag handle's screen position: the plane's centre and the on-screen direction of moving it.
  const handleKey = useMemo(() => ({ key: "" }), []);
  useFrame(() => {
    const cut = useToolsStore.getState().cut;
    const catalog = useSpeciesStore.getState().catalog;
    const box = registry.boundingBox();
    if (!cut.active || !catalog || !box) {
      if (useCutHandleStore.getState().on)
        useCutHandleStore.getState().set({ ...useCutHandleStore.getState(), on: false });
      return;
    }
    const e = camera.matrixWorld.elements;
    const ins = useToolsStore.getState().cutPanelInset;
    const key = `${cut.axis}|${cut.position}|${cut.flip}|${ins.left},${ins.bottom}|${gl.domElement.clientWidth}x${gl.domElement.clientHeight}|${e.map((n) => n.toFixed(4)).join(",")}`;
    if (key === handleKey.key) return;
    handleKey.key = key;
    const b = {
      min: [box.min.x, box.min.y, box.min.z] as const,
      max: [box.max.x, box.max.y, box.max.z] as const,
    };
    const f = catalog.manifest.anatomicalFrame;
    const a = cutPlane(cut, f, b).point;
    const c = cutPlane({ ...cut, position: cut.position + 0.05 }, f, b).point;
    const w = gl.domElement.clientWidth || 1;
    const h = gl.domElement.clientHeight || 1;
    pa.set(...a).project(camera);
    pb.set(...c).project(camera);
    const x = (pa.x * 0.5 + 0.5) * w;
    const y = (-pa.y * 0.5 + 0.5) * h;
    const dx = (pb.x * 0.5 + 0.5) * w - x;
    const dy = (-pb.y * 0.5 + 0.5) * h - y;
    const len = Math.hypot(dx, dy);
    // Beside the body, not on it (owner reviews 7 and 8): outside the screen outline of what is
    // shown on the kept side (each structure's box): right of it, else left, else
    // above or below it, else at the screen edge.
    let minX = Infinity,
      maxX = -Infinity,
      minY = Infinity,
      maxY = -Infinity;
    const plane = materials.clipPlane;
    for (const en of registry.entries()) {
      if (!en.object.visible) continue;
      const bx = en.box;
      if (plane.distanceToPoint(en.sphere.center) < -en.sphere.radius) continue; // all cut away
      // The box's corners, those on the cut-away side moved onto the plane (the planes are
      // aligned with the box axes, so this is the kept part of the box).
      for (let i = 0; i < 8; i++) {
        pc.set(
          i & 1 ? bx.max.x : bx.min.x,
          i & 2 ? bx.max.y : bx.min.y,
          i & 4 ? bx.max.z : bx.min.z,
        );
        const dist = plane.distanceToPoint(pc);
        if (dist < 0) pc.addScaledVector(plane.normal, -dist);
        pc.project(camera);
        if (pc.z > 1) continue;
        const sx = (pc.x * 0.5 + 0.5) * w;
        const sy = (-pc.y * 0.5 + 0.5) * h;
        minX = Math.min(minX, sx);
        maxX = Math.max(maxX, sx);
        minY = Math.min(minY, sy);
        maxY = Math.max(maxY, sy);
      }
    }
    const GAP = 36;
    const EDGE = 28;
    const TOP = 72;
    // Clear of the toolbar and view cube, and of the cut panel (left on desktop, below on phones).
    const inset = useToolsStore.getState().cutPanelInset;
    const LEFT = EDGE + inset.left;
    const BOTTOM = h - Math.max(120, inset.bottom + 36);
    let hx: number;
    let hy = Math.min(Math.max(y, TOP), BOTTOM);
    if (!Number.isFinite(maxX)) hx = w - EDGE - 20;
    else if (maxX + GAP <= w - EDGE) hx = maxX + GAP;
    else if (minX - GAP >= LEFT) hx = minX - GAP;
    else {
      hx = Math.min(Math.max(x, LEFT + 20), w - EDGE - 20);
      if (minY - GAP >= TOP) hy = minY - GAP;
      else if (maxY + GAP <= BOTTOM) hy = maxY + GAP;
      else hx = w - EDGE - 20;
    }
    useCutHandleStore.getState().set({
      x: hx,
      y: hy,
      nx: len ? dx / len : 0,
      ny: len ? dy / len : -1,
      pxPerUnit: Math.max(len / 0.05, 1),
      on: pa.z < 1,
    });
  });

  return null;
}
