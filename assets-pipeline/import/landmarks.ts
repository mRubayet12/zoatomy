/**
 * Skeletal landmarks measured from the meshes (ADR 0024). Pure; flat xyz vertex arrays in our
 * frame (+Y superior, +Z anterior, +X subject's left, metres).
 */
export type Vec3 = [number, number, number];

/**
 * The pelvic brim as a plane: through the sacral promontory (the most anterior sacrum vertex near
 * the midline, within 3 cm of the sacrum's top) and the top of the pubic symphysis (the highest
 * hip-bone vertex within 1.5 cm of the midline), containing the left–right axis. The normal points
 * up and back, so points with a negative signed distance lie in the true pelvis.
 */
export function pelvicBrimPlane(
  sacrum: ArrayLike<number>,
  hipBones: ArrayLike<number>,
): { point: Vec3; normal: Vec3; promontory: Vec3; pubicTop: Vec3 } {
  let top = -Infinity;
  for (let i = 1; i < sacrum.length; i += 3) top = Math.max(top, sacrum[i]!);
  let promontory: Vec3 | null = null;
  for (let i = 0; i + 2 < sacrum.length; i += 3) {
    if (Math.abs(sacrum[i]!) > 0.01 || sacrum[i + 1]! < top - 0.03) continue;
    if (!promontory || sacrum[i + 2]! > promontory[2])
      promontory = [sacrum[i]!, sacrum[i + 1]!, sacrum[i + 2]!];
  }
  let pubicTop: Vec3 | null = null;
  for (let i = 0; i + 2 < hipBones.length; i += 3) {
    if (Math.abs(hipBones[i]!) > 0.015) continue;
    if (!pubicTop || hipBones[i + 1]! > pubicTop[1])
      pubicTop = [hipBones[i]!, hipBones[i + 1]!, hipBones[i + 2]!];
  }
  if (!promontory || !pubicTop) throw new Error("pelvicBrimPlane: landmarks not found");
  const dy = pubicTop[1] - promontory[1],
    dz = pubicTop[2] - promontory[2];
  const l = Math.hypot(dy, dz);
  let normal: Vec3 = [0, -dz / l, dy / l];
  if (normal[1] < 0) normal = [0, -normal[1], -normal[2]];
  return { point: promontory, normal, promontory, pubicTop };
}
