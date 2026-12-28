import { GeometryPreupload } from "../batching/GeometryPreupload";
import { Suspense, lazy, useEffect, useMemo } from "react";
import { Canvas } from "@react-three/fiber";
import { NeutralToneMapping } from "three";
import { t } from "@/i18n/t";
import { useLoadingStore } from "@/state/loadingStore";
import { useSpeciesStore } from "@/state/speciesStore";
import { AssetManager } from "../assets/AssetManager";
import { BatchSet } from "../batching/BatchSet";
import { CameraDirector } from "../camera/CameraDirector";
import { MaterialLibrary } from "../materials/MaterialLibrary";
import { Picking } from "../picking/Picking";
import { PerfProbe } from "../quality/PerfProbe";
import { RenderQuality } from "../quality/RenderQuality";
import { useTargetDpr } from "../quality/useTargetDpr";
import { StructureRegistry } from "../registry/StructureRegistry";
import { ScreenSizeController } from "../display/ScreenSizeController";
import { LabelEngine } from "../labels/LabelEngine";
import { ClippingController } from "../clipping/ClippingController";
import { ExplodeController } from "../explode/ExplodeController";
import { VisibilityController } from "../visibility/VisibilityController";
import { EngineContext, type Engine } from "./EngineContext";
import { Lights } from "./Lights";
import { SpeciesModel } from "./SpeciesModel";
import { supportsWebGL2 } from "../webgl";

// Post-processing loads after the first view (MSAA, outline, tone mapping).
const PostFx = lazy(() => import("../postfx/PostFx"));
const Staging = lazy(() => import("./Staging"));

/**
 * The 3D viewport. The only engine component the app shell renders.
 * Renders on demand (frameloop="demand") so it idles at ~0 % CPU/GPU (§8.3).
 */
export function Viewport() {
  const catalog = useSpeciesStore((s) => s.catalog);
  const webgl2 = useMemo(supportsWebGL2, []);
  const dpr = useTargetDpr();
  const engine = useMemo<Engine | null>(
    () =>
      catalog
        ? {
            registry: new StructureRegistry(),
            assets: new AssetManager(),
            materials: new MaterialLibrary(catalog.manifest.materialPresets),
            batches: new BatchSet(),
          }
        : null,
    [catalog],
  );

  useEffect(() => {
    if (!webgl2) useLoadingStore.getState().setFatal(t("viewport.noWebgl"));
  }, [webgl2]);

  useEffect(
    () => () => {
      engine?.batches.dispose();
      engine?.registry.dispose();
      engine?.materials.dispose();
      engine?.assets.dispose();
    },
    [engine],
  );

  if (!webgl2 || !engine) return null;

  return (
    <EngineContext.Provider value={engine}>
      <Canvas
        frameloop="demand"
        dpr={dpr}
        gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
        camera={{ fov: 35, near: 0.01, far: 200, position: [0, 1, 4] }}
        onCreated={({ gl }) => {
          const el = gl.domElement;
          el.setAttribute("aria-label", t("viewport.label"));
          el.setAttribute("role", "img");
          // Same filmic curve as post-processing, so the look doesn't change when it loads.
          gl.toneMapping = NeutralToneMapping;
          el.tabIndex = 0; // focusable for keyboard camera control (§3.3)
          el.setAttribute("aria-describedby", "viewport-keys");
          el.addEventListener("webglcontextlost", (e) => {
            e.preventDefault(); // allows the browser to restore the context
            useLoadingStore.getState().setFatal(t("viewport.contextLost"));
          });
          el.addEventListener("webglcontextrestored", () =>
            useLoadingStore.getState().setFatal(null),
          );
        }}
      >
        <Lights />
        <SpeciesModel />
        <VisibilityController />
        <ExplodeController />
        <ScreenSizeController />
        <LabelEngine />
        <ClippingController />
        <Picking />
        <GeometryPreupload />
        <CameraDirector />
        <RenderQuality />
        <PerfProbe />
        <Suspense fallback={null}>
          <Staging />
          <PostFx />
        </Suspense>
      </Canvas>
    </EngineContext.Provider>
  );
}
