import { useEffect, useMemo } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Vector3 } from "three";
import { getCatalogIndex } from "@/data/catalogIndex";
import {
  addOverrides,
  clampToLimb,
  explodeOffsets,
  followOffsets,
  planExplode,
  planRegions,
  unionCentre,
  type ExplodePlan,
  type V3,
} from "@/lib/explode";
import { prefersReducedMotion } from "@/lib/motion";
import { useMotionStore } from "@/state/motionStore";
import { useCameraStore, type CameraPose } from "@/state/cameraStore";
import { useSelectionStore } from "@/state/selectionStore";
import { useSpeciesStore } from "@/state/speciesStore";
import { useToolsStore } from "@/state/toolsStore";
import { useVisibilityStore } from "@/state/visibilityStore";
import { useEngine } from "../scene/EngineContext";
import { explodeFade } from "./explodeFade";

/** At 100 %, each level moves 0.6 × its distance from its group's centre (keeps the body on screen). */
const SPREAD = 0.6;
/** Seconds for the shown amount to cross the whole 0–100 % range. */
const FULL_RANGE_S = 0.6;
/** What is faded is gone (whole body) or a faint context (selection) by this amount. */
const FADE_BY = 0.15;
/** Opacity left on the rest of the body when only a selection explodes. */
const CONTEXT_FLOOR = 0.12;
/** The floating toolbar's height (CSS px) at the bottom of the viewport. */
const TOOLBAR_PX = 80;

interface Built {
  plan: ExplodePlan;
  /** Joint parts and teeth moving with the bones they touch. */
  follows: [string, string[]][];
  fade: ReadonlySet<string>;
  floor: number;
}

/**
 * Exploded view (ADR 0038, 0040; FR-EXP-08): eases the shown amount toward the slider's value and
 * moves each shown structure by its offset (registry display offsets; the display controller sets
 * the matrices).
 * - Whole body (with the species' body regions): regions move as units, then their parts separate
 *   by layer; the skin and structures spanning regions fade out as it starts.
 * - Selection: the selected groups (or a structure's label group) part from their common centre;
 *   the rest of the body fades to a faint context.
 * In both, joint parts and teeth move with their bones, limb parts never move back toward the
 * limb's root, and content overrides (e.g. the mandible) apply. After a change by the user the
 * camera frames the parts in the free space once they settle, and goes back when reset to 0.
 */
export function ExplodeController() {
  const { registry } = useEngine();
  const invalidate = useThree((s) => s.invalidate);
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);
  const state = useMemo(
    () => ({
      shown: 0,
      built: null as Built | null,
      dirty: true,
      applied: false,
      frame: false,
      saved: null as CameraPose | null,
    }),
    [],
  );

  useEffect(() => {
    const mark = () => {
      state.dirty = true;
      invalidate();
    };
    const unsubs = [
      registry.subscribe(mark),
      useVisibilityStore.subscribe(mark),
      useSelectionStore.subscribe((s, p) => {
        if (
          s.selectedIds !== p.selectedIds &&
          useToolsStore.getState().explode.scope === "selection"
        )
          mark();
      }),
      useToolsStore.subscribe((s, p) => {
        if (s.explodeFrameSeq !== p.explodeFrameSeq) {
          // A change by the user: frame once settled; remember the view to come back to.
          if (state.shown === 0 && s.explode.amount > 0)
            state.saved = useCameraStore.getState().pose;
          state.frame = true;
        }
        if (s.explode !== p.explode) {
          if (s.explode.scope !== p.explode.scope) state.dirty = true;
          useMotionStore.getState().setBusy("explode", true);
          invalidate();
        }
      }),
    ];
    return () => unsubs.forEach((u) => u());
  }, [registry, state, invalidate]);

  const buildPlan = (): Built | null => {
    const catalog = useSpeciesStore.getState().catalog;
    if (!catalog) return null;
    const index = getCatalogIndex(catalog);
    const ex = useToolsStore.getState().explode;
    const vis = useVisibilityStore.getState().systems;
    const regions = catalog.bodyRegions as
      Record<string, { r: string; s: number; f?: string[] }> | undefined;
    const br = catalog.manifest.bodyRegions;
    // Shown, counting parts hidden only by this view's own fading (e.g. a spanning disc faded on
    // the whole body, then the scope changed to the selection; owner review 9).
    const isShown = (e: { id: string; object: { visible: boolean } }) =>
      e.object.visible || explodeFade.factor(e.id) < 1;
    const shown = [...registry.entries()].filter(isShown).map((e) => e.id);
    const box = (id: string) => {
      const e = registry.get(id);
      if (!e || !isShown(e)) return undefined;
      return {
        min: [e.restBox.min.x, e.restBox.min.y, e.restBox.min.z] as V3,
        max: [e.restBox.max.x, e.restBox.max.y, e.restBox.max.z] as V3,
      };
    };
    const layers = catalog.manifest.depthLayers;
    const layerOf = (id: string) => index.get(id)?.depthLayer;
    // Stays in one piece with its region (and fades on the whole body): skin layer, or spanning.
    const whole = (id: string) =>
      !regions?.[id] || layerOf(id) === layers[0] || (br ? regions[id]!.s < br.spanShare : false);

    // Each region's centre (all its shown core members), for the limb axes.
    const centres = new Map<string, V3>();
    if (regions) {
      const members = new Map<string, { min: V3; max: V3 }[]>();
      for (const id of shown) {
        const r = regions[id];
        const b = box(id);
        if (!r || !b || whole(id)) continue;
        const list = members.get(r.r);
        if (list) list.push(b);
        else members.set(r.r, [b]);
      }
      for (const [r, bs] of members) centres.set(r, unionCentre(bs)!);
    }
    const defs = new Map((br?.regions ?? []).map((d) => [d.id, d]));
    const axisOf = (id: string): V3 | undefined => {
      const r = regions?.[id]?.r;
      if (!r) return undefined;
      const [base, side] = r.split(".") as [string, string | undefined];
      const def = defs.get(base);
      if (!def?.parent) return undefined;
      const parent = defs.get(def.parent)?.paired && side ? `${def.parent}.${side}` : def.parent;
      const a = centres.get(r);
      const b = centres.get(parent);
      return a && b ? [a[0] - b[0], a[1] - b[1], a[2] - b[2]] : undefined;
    };
    const overrides = new Map((br?.overrides ?? []).map((o) => [o.id as string, o.offset as V3]));
    const override = (id: string) =>
      (index.get(id)?.explodeOverride as V3 | undefined) ?? overrides.get(id);
    const followsOf = (id: string) => regions?.[id]?.f;

    if (ex.scope === "all" && regions) {
      const plan = planRegions({
        ids: shown,
        box,
        region: (id) => regions[id]?.r,
        whole,
        layerRank: (id) => {
          const l = layerOf(id);
          const i = l ? layers.indexOf(l) : -1;
          return i >= 0 ? i : undefined;
        },
      });
      clampToLimb(plan, axisOf, 2);
      addOverrides(plan, override, 2);
      const follows = shown.flatMap((id) => {
        const f = followsOf(id);
        return f ? [[id, f] as [string, string[]]] : [];
      });
      return { plan, follows, fade: new Set(shown.filter(whole)), floor: 0 };
    }

    let roots: string[] = [];
    const virtual = new Map<string, string[]>();
    if (ex.scope === "selection") {
      // A selected group explodes itself. A selected structure explodes the species' label group it
      // belongs to on its own side (e.g. a hand bone: the bones of that hand), else its group.
      for (const id of useSelectionStore.getState().selectedIds) {
        const s = index.get(id);
        if (!s) continue;
        if (s.kind === "group") {
          roots.push(id);
          continue;
        }
        const group = (catalog.manifest.labelGroups ?? []).find((g) =>
          g.node ? index.leaves(g.node).includes(id) : g.members && new RegExp(g.members).test(id),
        );
        if (group) {
          const leaves = group.node
            ? index.leaves(group.node)
            : catalog.structures
                .filter((st) => new RegExp(group.members!).test(st.id))
                .map((st) => st.id);
          const key = `__explode:${id}`;
          virtual.set(
            key,
            leaves.filter((l) => index.get(l)?.laterality === s.laterality),
          );
          roots.push(key);
        } else {
          // Its group in the tree, past a left/right pair (owner review 10: a muscle explodes its
          // region's structures, not just itself and its other side).
          let p = s.parents[0]?.parent;
          const isPair = (g: string) => {
            const k = index.children(g);
            return (
              k.length === 2 &&
              k.every((c) => {
                const l = index.get(c)?.laterality;
                return l === "left" || l === "right";
              })
            );
          };
          while (p && isPair(p)) p = index.get(p)?.parents[0]?.parent;
          roots.push(p ?? id);
        }
      }
      // Several selections part from their common centre (e.g. the cranium and the mandible).
      if (roots.length > 1) {
        virtual.set("__explode:all", roots);
        roots = ["__explode:all"];
      }
    }
    const selection = roots.length > 0;
    if (!roots.length)
      roots = catalog.manifest.systems
        .filter((sys) => vis[sys.id]?.visible)
        .map((sys) => sys.rootNode as string);
    // Left/right pair groups sit on the midline between their two sides: skipped, so each side
    // moves from its real parent group's centre.
    const children = (id: string): string[] =>
      (virtual.get(id) ?? index.children(id)).flatMap((c) => {
        const st = index.get(c);
        return st?.kind === "group" && st.laterality === "bilateral" ? children(c) : [c];
      });
    const plan = planExplode(roots, { children, box });
    clampToLimb(plan, axisOf, 0);
    addOverrides(plan, override, 1);
    // Joint parts and teeth of the bones that move come along (a disc with its vertebrae).
    const follows = shown.flatMap((id) => {
      const f = followsOf(id);
      return f && f.some((b) => plan.has(b)) ? [[id, f] as [string, string[]]] : [];
    });
    const inScope = new Set([...plan.keys(), ...follows.map(([id]) => id)]);
    return {
      plan,
      follows,
      fade: selection ? new Set(shown.filter((id) => !inScope.has(id))) : new Set(),
      floor: CONTEXT_FLOOR,
    };
  };

  // Frames the moved parts in the free space (clear of the toolbar and the panel).
  const frameParts = () => {
    const built = state.built;
    if (!built) return;
    const min = new Vector3(Infinity, Infinity, Infinity);
    const max = new Vector3(-Infinity, -Infinity, -Infinity);
    const ids = [...built.plan.keys(), ...built.follows.map(([id]) => id)];
    // Each part's box corners, for a tight fit (a combined box of scattered parts is mostly
    // empty). Faded parts (outside a selection, the skin layer) are not framed (owner review 9).
    const points: [number, number, number][] = [];
    for (const id of ids) {
      if (built.fade.has(id) || explodeFade.factor(id) < 1) continue;
      const e = registry.get(id);
      if (!e || !e.object.visible) continue;
      min.min(e.box.min);
      max.max(e.box.max);
      for (let k = 0; k < 8; k++)
        points.push([
          k & 1 ? e.box.max.x : e.box.min.x,
          k & 2 ? e.box.max.y : e.box.min.y,
          k & 4 ? e.box.max.z : e.box.min.z,
        ]);
    }
    if (!Number.isFinite(min.x)) return;
    const pose = useCameraStore.getState().pose;
    const target = pose ? new Vector3(...pose.target) : min.clone().add(max).multiplyScalar(0.5);
    const dir = camera.position.clone().sub(target).normalize();
    const w = gl.domElement.clientWidth || 1;
    const h = gl.domElement.clientHeight || 1;
    const inset = useToolsStore.getState().explodePanelInset;
    useCameraStore.getState().request({
      type: "fit",
      box: { min: min.toArray(), max: max.toArray() },
      direction: dir.toArray(),
      up: camera.up.toArray(),
      insetBottom: Math.max(inset.bottom, TOOLBAR_PX) / h,
      insetLeft: inset.left / w,
      points,
    });
  };

  // Measurement only (perf/measure.spec.ts): `?exanim=1` sweeps the amount 0–100 % continuously;
  // `?exanim=full` holds it at 100 %.
  const mode = useMemo(
    () =>
      typeof location !== "undefined" ? new URLSearchParams(location.search).get("exanim") : null,
    [],
  );
  const sweep = mode === "1";
  const amountFor = (time: number) => {
    if (mode === "full") return 1;
    if (!sweep) return useToolsStore.getState().explode.amount;
    return 0.5 + 0.5 * Math.sin(time * 2);
  };

  useFrame((st, dt) => {
    const target = amountFor(st.clock.elapsedTime);
    if (sweep) {
      state.shown = target;
      state.dirty ||= !state.built;
    }
    if (!sweep && state.shown === target && !(state.dirty && target > 0)) {
      if (target === 0 && state.applied) {
        registry.setOffsets(null);
        explodeFade.set(explodeFade.ids, explodeFade.floor, 0);
        state.applied = false;
        invalidate();
      }
      if (state.frame) {
        state.frame = false;
        if (target > 0) frameParts();
        else if (state.saved) {
          useCameraStore.getState().request({ type: "pose", pose: state.saved });
          state.saved = null;
        }
      }
      // Settled (a framing move, if any, now counts as the camera's).
      useMotionStore.getState().setBusy("explode", false);
      return;
    }
    if (!sweep) useMotionStore.getState().setBusy("explode", true);
    const step = prefersReducedMotion() ? 1 : Math.min(dt, 0.05) / FULL_RANGE_S;
    const d = target - state.shown;
    state.shown = Math.abs(d) <= step ? target : state.shown + Math.sign(d) * step;
    if (state.dirty || !state.built) {
      state.built = buildPlan();
      state.dirty = false;
    }
    const catalog = useSpeciesStore.getState().catalog;
    const built = state.built;
    if (!built || !catalog) return;
    const index = getCatalogIndex(catalog);
    const left = catalog.manifest.anatomicalFrame.left as V3;
    const offsets = explodeOffsets(
      built.plan,
      state.shown,
      {
        laterality: (id) => index.get(id)?.laterality,
        pairedWith: (id) => index.get(id)?.pairedWith,
      },
      left,
      SPREAD,
    );
    followOffsets(offsets, built.follows);
    registry.setOffsets(state.shown > 0 ? offsets : null);
    explodeFade.set(built.fade, built.floor, Math.min(1, state.shown / FADE_BY));
    state.applied = state.shown > 0;
    if (sweep) st.invalidate();
    invalidate();
  });
  return null;
}
