import { useEffect, useState } from "react";
import { targetDpr, useSettingsStore } from "@/state/settingsStore";

/**
 * The canvas pixel ratio: the screen's native density up to the base profile cap (ADR 0007).
 * Passed straight to <Canvas dpr>, because R3F re-applies that prop on every render (a fixed value
 * there silently overrode any later setDpr and rendered Retina screens at 1×).
 */
export function useTargetDpr(): number {
  const [deviceDpr, setDeviceDpr] = useState(() => window.devicePixelRatio || 1);
  useEffect(() => {
    // Moving the window to a screen with another pixel density fires a resize.
    const onResize = () => setDeviceDpr(window.devicePixelRatio || 1);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  return useSettingsStore((s) => targetDpr(s, deviceDpr));
}
