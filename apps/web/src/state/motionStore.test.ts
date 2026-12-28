import { beforeEach, describe, expect, it } from "vitest";
import { isSettled, useMotionStore } from "./motionStore";

describe("motionStore", () => {
  beforeEach(() =>
    useMotionStore.setState({
      busy: { camera: false, explode: false, labels: false, effects: false },
    }),
  );

  it("is settled only when nothing is busy", () => {
    expect(isSettled(useMotionStore.getState())).toBe(true);
    useMotionStore.getState().setBusy("labels", true);
    expect(isSettled(useMotionStore.getState())).toBe(false);
    useMotionStore.getState().setBusy("camera", true);
    useMotionStore.getState().setBusy("labels", false);
    expect(isSettled(useMotionStore.getState())).toBe(false);
    useMotionStore.getState().setBusy("camera", false);
    expect(isSettled(useMotionStore.getState())).toBe(true);
  });

  it("doesn't notify when a flag doesn't change", () => {
    let calls = 0;
    const off = useMotionStore.subscribe(() => calls++);
    useMotionStore.getState().setBusy("explode", false);
    useMotionStore.getState().setBusy("explode", true);
    useMotionStore.getState().setBusy("explode", true);
    off();
    expect(calls).toBe(1);
  });
});
