import type { Bounds, Sphere, Vec3 } from "@zoatomy/anatomy-schema";

export function boundsCenter(b: Bounds): Vec3 {
  return [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2];
}

/** Bounding sphere that encloses an axis-aligned box. */
export function sphereFromBounds(b: Bounds): Sphere {
  const c = boundsCenter(b);
  const dx = b.max[0] - c[0];
  const dy = b.max[1] - c[1];
  const dz = b.max[2] - c[2];
  return { center: c, radius: Math.hypot(dx, dy, dz) };
}

export function unionBounds(list: Bounds[]): Bounds {
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const b of list) {
    for (let i = 0; i < 3; i++) {
      min[i] = Math.min(min[i]!, b.min[i]!);
      max[i] = Math.max(max[i]!, b.max[i]!);
    }
  }
  return { min, max };
}

/**
 * Default explode vector (CLAUDE.md §6.5): from the group center to the structure center.
 * The vector length equals the distance, so amount = 1 doubles the offset from the center.
 * Phase 0 uses the whole species as the group; parent-group centers come with catalog-aware
 * pipeline runs in Phase 1.
 */
export function explodeVector(groupCenter: Vec3, structureCenter: Vec3): Vec3 {
  return [
    round(structureCenter[0] - groupCenter[0]),
    round(structureCenter[1] - groupCenter[1]),
    round(structureCenter[2] - groupCenter[2]),
  ];
}

export function round(n: number, digits = 5): number {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}
