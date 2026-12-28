import { useMotionStore } from "@/state/motionStore";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { EffectComposer, FXAA, Outline, ToneMapping, Vignette } from "@react-three/postprocessing";
import { KernelSize, ToneMappingMode, type OutlineEffect } from "postprocessing";
import { Mesh, NeutralToneMapping, NoToneMapping, type Material } from "three";
import { getCatalogIndex } from "@/data/catalogIndex";
import { prefersReducedMotion } from "@/lib/motion";
import { QUALITY, effectiveQuality, useSettingsStore } from "@/state/settingsStore";
import { useSelectionStore } from "@/state/selectionStore";
import { useSpeciesStore } from "@/state/speciesStore";
import { useToolsStore } from "@/state/toolsStore";
import { isCutSystem } from "@/lib/cut";
import { readColorToken } from "../materials/MaterialLibrary";
import { layoutKey } from "../batching/GeometryPreupload";
import { useEngine } from "../scene/EngineContext";

const OUTLINE_STRENGTH = 4;
const OUTLINE_FADE_S = 0.18;

/**
 * Post-processing (CLAUDE.md §6.4; ADR 0005, 0006, 0007), per quality tier:
 * - High: 8× MSAA on the scene buffer at native pixel density.
 * - Standard: 4× MSAA.
 * No ambient occlusion: it cost about 5 ms per frame for a barely visible gain (ADR 0025).
 * - Low: FXAA.
 * No SMAA on top of MSAA (it softens edges) and no half-resolution passes (they halo edges).
 * All tiers: a full-resolution selection outline that fades in (FR-SEL-03), Khronos PBR Neutral
 * tone mapping (clean, true ivory; brighter than AgX) and a subtle vignette. No depth of field.
 * While mounted, renderer tone mapping is off so it happens once, here; before this chunk loads the
 * renderer applies the same curve, so the look does not jump.
 */
export default function PostFx() {
  const { registry, materials } = useEngine();
  const profile = useSettingsStore((s) => effectiveQuality(s));
  const q = QUALITY[profile];
  const [selected, setSelected] = useState<Mesh[]>([]);
  const [accent] = useState(() => readColorToken("--color-accent", "#2dd4bf"));
  const gl = useThree((s) => s.gl);
  const invalidate = useThree((s) => s.invalidate);
  const outline = useRef<OutlineEffect>(null);
  const composerKey = `${q.msaa}`;
  // Loaded: the image no longer changes because of the effects arriving (`data-settled`).
  useEffect(() => {
    useMotionStore.getState().setBusy("effects", false);
    return () => useMotionStore.getState().setBusy("effects", true);
  }, []);

  // Cross-section (ADR 0035): the outline's own mask and depth materials take the plane while the
  // selection is in a cut system, so cut-away parts are not outlined.
  const applyClip = useRef<() => void>(() => undefined);
  const clipAppliedTo = useRef<OutlineEffect | null>(null);
  useEffect(() => {
    const apply = () => {
      const o = outline.current as
        | (OutlineEffect & {
            maskPass?: { overrideMaterial?: Material & { clipping?: boolean } };
            depthPass?: { renderPass?: { overrideMaterial?: Material } };
          })
        | null;
      if (!o) return;
      clipAppliedTo.current = o;
      const cut = useToolsStore.getState().cut;
      const catalog = useSpeciesStore.getState().catalog;
      const index = catalog ? getCatalogIndex(catalog) : null;
      const selected = useSelectionStore.getState().selectedIds;
      const cutSel =
        cut.active && selected.some((id) => isCutSystem(cut, index?.get(id)?.systems ?? []));
      const planes = cutSel ? [materials.clipPlane] : null;
      for (const m of [o.maskPass?.overrideMaterial, o.depthPass?.renderPass?.overrideMaterial]) {
        if (!m) continue;
        if ("clipping" in m) m.clipping = true;
        if ((m.clippingPlanes?.length ?? 0) !== (planes?.length ?? 0)) {
          m.clippingPlanes = planes;
          m.needsUpdate = true;
        }
      }
      invalidate();
    };
    apply();
    applyClip.current = apply;
    const unsubs = [useToolsStore.subscribe(apply), useSelectionStore.subscribe(apply)];
    return () => unsubs.forEach((u) => u());
  }, [materials, composerKey, invalidate]);
  // The outline is created after this effect first runs (and again when the composer remounts):
  // apply the plane to each new outline once it exists (a deep link with a selection and a cut).
  useFrame(() => {
    if (outline.current && outline.current !== clipAppliedTo.current) applyClip.current();
  });
  const fade = useRef(1);
  const scene = useThree((s) => s.scene);
  // Outline warm-up with a real selection (see below): the proxy and the frames left to draw.
  const warm = useRef<{ proxies: Mesh[]; frames: number } | null>(null);
  const refreshSelection = useRef<() => void>(() => undefined);

  useLayoutEffect(() => {
    gl.toneMapping = NoToneMapping;
    invalidate();
    return () => {
      gl.toneMapping = NeutralToneMapping;
    };
  }, [gl, invalidate]);

  useEffect(() => {
    const update = () => {
      const catalog = useSpeciesStore.getState().catalog;
      if (!catalog) return setSelected([]);
      const index = getCatalogIndex(catalog);
      const ids = useSelectionStore.getState().selectedIds.flatMap((id) => index.leaves(id));
      setSelected(ids.flatMap((id) => registry.get(id)?.meshes ?? []));
      fade.current = prefersReducedMotion() ? 1 : 0;
      invalidate();
    };
    update();
    refreshSelection.current = update;
    const unsubs = [
      useSelectionStore.subscribe((s, p) => {
        if (s.selectedIds !== p.selectedIds) update();
      }),
      registry.subscribe(update),
    ];
    return () => unsubs.forEach((u) => u());
  }, [registry, invalidate]);

  // Warm up the outline: run its passes once with an empty selection so its shaders compile now,
  // not on the first click (pick latency, §8.2). Nothing is drawn: the selection is empty.
  useEffect(() => {
    const o = outline.current;
    if (!o) return;
    // `forceUpdate` is public at runtime but missing from postprocessing's type definitions.
    (o as OutlineEffect & { forceUpdate: boolean }).forceUpdate = true;
    invalidate();
  }, [invalidate]);

  // Warm up the outline with a real selection, in idle time after each chunk is in: zero-scale
  // copies of loaded meshes, one per vertex layout, are selected for three frames (no pixels). An
  // empty selection doesn't build the outline's mask, depth and edge programs or the effect pass's
  // outline variant, and the GPU builds a pipeline per program and vertex layout on first draw;
  // without this, they happened on the first click (44–86 ms, ADR 0019).
  useEffect(() => {
    let done = false;
    let timer = 0;
    const warmedLayouts = new Set<string>();
    let idle = 0;
    const start = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const run = () => {
          const o = outline.current;
          if (done || !o || registry.size === 0) return;
          if (warm.current) return start(); // a warm-up is in flight: try again after it
          // One zero-scale proxy per vertex layout not warmed yet (the outline's depth and mask
          // passes get a GPU pipeline per layout).
          const proxies: Mesh[] = [];
          for (const e of registry.entries())
            for (const m of e.meshes) {
              const key = layoutKey(m.geometry);
              if (warmedLayouts.has(key)) continue;
              warmedLayouts.add(key);
              const proxy = new Mesh(m.geometry, m.material);
              proxy.scale.setScalar(0);
              proxy.frustumCulled = false;
              scene.add(proxy);
              proxies.push(proxy);
            }
          // Skip while something is really selected (it would flicker); try again later.
          if (!proxies.length) return;
          if (o.selection.size > 0) {
            proxies.forEach((p) => {
              p.removeFromParent();
              warmedLayouts.delete(layoutKey(p.geometry));
            });
            return start();
          }
          // Through React like a real selection, so the composer takes exactly the same path.
          setSelected(proxies);
          warm.current = { proxies, frames: 3 };
          invalidate();
        };
        idle =
          typeof window.requestIdleCallback === "function"
            ? window.requestIdleCallback(run, { timeout: 2000 })
            : window.setTimeout(run, 50);
      }, 1500);
    };
    start();
    const unsub = registry.subscribe(start);
    return () => {
      done = true;
      unsub();
      window.clearTimeout(timer);
      if (typeof window.cancelIdleCallback === "function") window.cancelIdleCallback(idle);
      else window.clearTimeout(idle);
    };
    // A new composer (tier switch) has new outline materials: warm those too.
  }, [registry, scene, invalidate, composerKey]);

  useFrame(() => {
    const w = warm.current;
    if (!w) return;
    if (w.frames-- > 0) return invalidate();
    w.proxies.forEach((p) => p.removeFromParent());
    refreshSelection.current();
    warm.current = null;
    invalidate();
  });

  // Outline fades in over ~180 ms when the selection changes.
  useFrame((_, dt) => {
    const o = outline.current;
    if (!o || fade.current >= 1) return;
    fade.current = Math.min(1, fade.current + dt / OUTLINE_FADE_S);
    o.edgeStrength = OUTLINE_STRENGTH * (1 - (1 - fade.current) ** 3);
    invalidate();
  });

  return (
    <EffectComposer
      // Remounts when the sample count changes (tier switch).
      key={composerKey}
      multisampling={q.msaa}
      enableNormalPass={false}
      autoClear={false}
      // Cross-section caps use the stencil buffer (ADR 0035).
      stencilBuffer
    >
      <Outline
        ref={outline}
        selection={selected}
        visibleEdgeColor={accent.getHex()}
        hiddenEdgeColor={accent.clone().multiplyScalar(0.45).getHex()}
        edgeStrength={OUTLINE_STRENGTH}
        // Full resolution: the default half-resolution mask stair-steps on Retina screens.
        resolutionScale={1}
        blur
        kernelSize={KernelSize.VERY_SMALL}
        xRay
      />
      <ToneMapping mode={ToneMappingMode.NEUTRAL} />
      <Vignette offset={0.45} darkness={0.22} />
      {q.fxaa ? <FXAA /> : <></>}
    </EffectComposer>
  );
}
