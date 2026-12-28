/**
 * Fiber direction of a muscle, approximated by the principal axis of its vertices (PCA): the
 * direction of greatest extent, which for most muscles runs from origin to insertion. Fan-shaped and
 * oblique sheet muscles (e.g. pectoralis major, external oblique) are approximated, not exact;
 * see ADR 0011. Pure, unit-tested.
 */
export function principalAxis(positions: ArrayLike<number>): [number, number, number] | null {
  const n = Math.floor(positions.length / 3);
  if (n < 3) return null;
  let mx = 0;
  let my = 0;
  let mz = 0;
  for (let i = 0; i < n; i++) {
    mx += positions[i * 3]!;
    my += positions[i * 3 + 1]!;
    mz += positions[i * 3 + 2]!;
  }
  mx /= n;
  my /= n;
  mz /= n;
  let xx = 0;
  let xy = 0;
  let xz = 0;
  let yy = 0;
  let yz = 0;
  let zz = 0;
  for (let i = 0; i < n; i++) {
    const x = positions[i * 3]! - mx;
    const y = positions[i * 3 + 1]! - my;
    const z = positions[i * 3 + 2]! - mz;
    xx += x * x;
    xy += x * y;
    xz += x * z;
    yy += y * y;
    yz += y * z;
    zz += z * z;
  }
  // Power iteration on the 3×3 covariance; start from the axis with the largest variance.
  let v: [number, number, number] =
    xx >= yy && xx >= zz ? [1, 0.1, 0.1] : yy >= zz ? [0.1, 1, 0.1] : [0.1, 0.1, 1];
  for (let k = 0; k < 64; k++) {
    const nx = xx * v[0] + xy * v[1] + xz * v[2];
    const ny = xy * v[0] + yy * v[1] + yz * v[2];
    const nz = xz * v[0] + yz * v[1] + zz * v[2];
    const len = Math.hypot(nx, ny, nz);
    if (len === 0) return null;
    v = [nx / len, ny / len, nz / len];
  }
  // Deterministic sign: largest component positive.
  const big =
    Math.abs(v[0]) >= Math.abs(v[1]) && Math.abs(v[0]) >= Math.abs(v[2])
      ? 0
      : Math.abs(v[1]) >= Math.abs(v[2])
        ? 1
        : 2;
  const s = v[big] < 0 ? -1 : 1;
  return [round(v[0] * s), round(v[1] * s), round(v[2] * s)];
}

const round = (x: number) => Math.round(x * 1000) / 1000 || 0;
