import { sampleField, type Field } from "./organFit.ts";

/**
 * How much of a tube lies outside a container, by volume: every voxel inside the tube (its own
 * signed-distance field) is tested against the container's field. Returns the share of the tube's
 * interior that is outside (more than `tolerance` beyond the container's surface) and how far the
 * deepest such voxel lies outside. With `clear`, the roles flip: the share and depth *inside* the
 * obstacle (for a nerve that must not run through bone).
 */
export function containment(
  tube: Field,
  container: Field,
  opts: { tolerance?: number; clear?: boolean } = {},
): { share: number; depth: number; voxels: number; badY: [number, number] | null } {
  const tol = opts.tolerance ?? 0.0005;
  const [nx, ny, nz] = tube.dims;
  let n = 0;
  let bad = 0;
  let depth = 0;
  let yLo = Infinity;
  let yHi = -Infinity;
  const p = [0, 0, 0];
  for (let k = 0; k < nz; k++)
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        if (tube.sd[i + nx * (j + ny * k)]! >= 0) continue;
        n++;
        p[0] = tube.min[0] + i * tube.voxel;
        p[1] = tube.min[1] + j * tube.voxel;
        p[2] = tube.min[2] + k * tube.voxel;
        const d = sampleField(container, p);
        const off = opts.clear ? -d : d;
        if (off > tol) {
          bad++;
          depth = Math.max(depth, off);
          yLo = Math.min(yLo, p[1]);
          yHi = Math.max(yHi, p[1]);
        }
      }
  return { share: n ? bad / n : 0, depth, voxels: n, badY: bad ? [yLo, yHi] : null };
}
