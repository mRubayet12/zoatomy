import { create } from "zustand";

export type Vec3 = [number, number, number];
export interface CameraPose {
  position: Vec3;
  target: Vec3;
}

/** Camera commands are requests; the engine's CameraDirector carries them out (CLAUDE.md §4.4). */
export type CameraCommand =
  | { type: "view"; viewId: string; seq: number }
  | { type: "focus"; ids: string[]; seq: number }
  | { type: "reset"; seq: number }
  | { type: "orbit"; azimuthDeg: number; polarDeg: number; seq: number }
  | { type: "pan"; x: number; y: number; seq: number }
  | { type: "zoom"; factor: number; seq: number }
  /** Go back to a pose (e.g. the one before the exploded view framed its parts). */
  | { type: "pose"; pose: CameraPose; seq: number }
  /**
   * Frame a box seen from `direction` (toward the camera), e.g. a cross-section's cut face
   * (owner review 7). `insetBottom`: share of the viewport covered by a bottom panel; the box is
   * fitted into the part above it.
   */
  | {
      type: "fit";
      box: { min: Vec3; max: Vec3 };
      direction: Vec3;
      up: Vec3;
      insetBottom?: number;
      /** Share of the viewport's width covered by a left panel. */
      insetLeft?: number;
      /** Frame these points tightly instead of the box (e.g. the corners of exploded parts). */
      points?: Vec3[];
      seq: number;
    };

type WithoutSeq<T> = T extends unknown ? Omit<T, "seq"> : never;

interface CameraState {
  command: CameraCommand | null;
  /** Last resting pose (for the shareable URL, §4.6). Updated when motion stops, not per frame. */
  pose: CameraPose | null;
  /** Pose from a deep link, applied instead of the default view on first load. */
  initialPose: CameraPose | null;
  /** Camera orientation quaternion [x, y, z, w]; changes per frame while moving. Read by transient subscribers only. */
  orientation: [number, number, number, number];
  request: (command: WithoutSeq<CameraCommand>) => void;
  setPose: (pose: CameraPose) => void;
  setInitialPose: (pose: CameraPose | null) => void;
  setOrientation: (q: [number, number, number, number]) => void;
}

let seq = 0;

export const useCameraStore = create<CameraState>()((set) => ({
  command: null,
  pose: null,
  initialPose: null,
  orientation: [0, 0, 0, 1],
  request: (command) => set({ command: { ...command, seq: ++seq } as CameraCommand }),
  setPose: (pose) => set({ pose }),
  setInitialPose: (initialPose) => set({ initialPose }),
  setOrientation: (orientation) => set({ orientation }),
}));
