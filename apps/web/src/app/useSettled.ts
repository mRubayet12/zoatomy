import { useEffect, useState } from "react";
import { isSettled, useMotionStore } from "@/state/motionStore";

/**
 * True once nothing on screen is moving (camera, exploded view, label layout) and has stayed so
 * for two animation frames, which covers the hand-over from one source to the next (the exploded
 * view settling, then the camera framing its parts). Exposed as `data-settled` (owner review 12).
 */
export function useSettled(): boolean {
  const [settled, setSettled] = useState(() => isSettled(useMotionStore.getState()));
  useEffect(() => {
    let raf = 0;
    const check = () => {
      cancelAnimationFrame(raf);
      if (!isSettled(useMotionStore.getState())) {
        setSettled(false);
        return;
      }
      raf = requestAnimationFrame(() => {
        raf = requestAnimationFrame(() => setSettled(isSettled(useMotionStore.getState())));
      });
    };
    check();
    const off = useMotionStore.subscribe(check);
    return () => {
      off();
      cancelAnimationFrame(raf);
    };
  }, []);
  return settled;
}
