/** Respect the user's reduced-motion preference (FR-CAM-08). */
export function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true
  );
}

/** Interaction thresholds (FR-SEL-05). */
export const interaction = {
  clickMaxMovePx: 4,
  clickMaxMs: 250,
} as const;
