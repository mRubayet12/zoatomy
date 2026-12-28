import { useEffect } from "react";
import { useThree } from "@react-three/fiber";
import { PerformanceMonitor } from "@react-three/drei";
import { detectQuality, useSettingsStore } from "@/state/settingsStore";

/**
 * Picks the quality profile from the device (the canvas pixel ratio comes from useTargetDpr). When
 * frame time stays over budget it steps effects down (MSAA samples), never
 * resolution (CLAUDE.md §8.3 item 7, §8.4; ADR 0007). Restores when performance recovers.
 */
export function RenderQuality() {
  const gl = useThree((s) => s.gl);

  useEffect(() => {
    const ctx = gl.getContext();
    // Firefox reports the real renderer directly (and warns that the debug extension is
    // deprecated); Chromium and WebKit mask it, so ask the extension only then.
    const plain = String(ctx.getParameter(ctx.RENDERER));
    const masked = /^(WebKit WebGL|Mozilla|)$/i.test(plain.trim());
    const ext = masked ? ctx.getExtension("WEBGL_debug_renderer_info") : null;
    const renderer = ext ? String(ctx.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : plain;
    const mobile =
      window.matchMedia?.("(pointer: coarse)").matches === true && window.innerWidth < 1024;
    useSettingsStore.getState().setDetectedQuality(
      detectQuality({
        renderer,
        mobile,
        touch: navigator.maxTouchPoints > 0,
        maxTextureSize: Number(ctx.getParameter(ctx.MAX_TEXTURE_SIZE)),
      }),
    );
  }, [gl]);

  return (
    <PerformanceMonitor
      // Only judged while frames are actually being rendered (render-on-demand idles at 0 fps).
      bounds={() => [45, 58]}
      flipflops={3}
      onDecline={() => useSettingsStore.getState().setAdaptiveDowngrade(true)}
      onIncline={() => useSettingsStore.getState().setAdaptiveDowngrade(false)}
    />
  );
}
