/**
 * Display scale that keeps a small structure at least `minPx` CSS pixels across on screen (owner
 * review 2026-12-24). 1 when it is already that big; grows as the camera moves away, up to `max`.
 * Pure, so it is unit-tested.
 */
export function displayScale(input: {
  /** Bounding-sphere radius, meters. */
  radius: number;
  /** Camera distance to the sphere's centre, meters. */
  distance: number;
  /** CSS pixels per meter at 1 m from the camera. */
  pxPerMeterAt1m: number;
  minPx: number;
  max?: number;
}): number {
  const { radius, distance, pxPerMeterAt1m, minPx } = input;
  if (radius <= 0 || distance <= 0) return 1;
  const px = (2 * radius * pxPerMeterAt1m) / distance;
  return Math.min(input.max ?? 4, Math.max(1, minPx / px));
}
