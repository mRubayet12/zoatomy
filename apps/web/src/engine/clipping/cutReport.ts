/** What the current cut does, for the perf probe, tests and the report (ADR 0035). */
export const cutReport = {
  /** Structures cut with the flat fallback because their mesh is not closed. */
  open: [] as string[],
  /** Open structures closed for the fill only: seams welded, small holes fanned (owner review 7). */
  closedForFill: [] as { id: string; welded: number; filled: number; largestFilledMm: number }[],
  /** Outline segments on the cut face, and the time to compute them (ms). */
  contourSegments: 0,
  /** Outline segments left out because a fill drawn on top covers them (owner review 8). */
  contourHidden: 0,
  /** Structures whose outline is left out at the current zoom (too small on screen). */
  contourSmall: 0,
  contourMs: 0,
  /** Of which: hiding covered segments and joining the rest into pieces (ms). */
  contourFilterMs: 0,
  /** From the start of the outline work to the outlines being ready, spread over slices (ms). */
  contourWallMs: 0,
  /** Time of the last rebuild (ms; includes closing open structures the first time). */
  rebuildMs: 0,
  /** Measurement only: open edges of each crossing stencil proxy (set by the controller). */
  audit: null as null | (() => { id: string; open: number; nonManifold: number }[]),
  /** Closed meshes crossing the plane (each drawn twice more into the stencil). */
  crossing: 0,
  /** The plane (normal, constant): kept where normal · p + constant ≥ 0. */
  plane: null as null | [number, number, number, number],
};
if (typeof window !== "undefined")
  (window as unknown as { __zoatomyCut?: typeof cutReport }).__zoatomyCut = cutReport;
