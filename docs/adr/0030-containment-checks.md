# ADR 0030: Containment checks for tubes that run inside other structures

- **Status:** Accepted (owner, 2026-12-24: "Add an automated check that tubes meant to run inside
  another structure, such as the urethra, optic nerve and spinal cord, stay inside it.")
- **Date:** 2026-12-24

## Decision

- **List:** `assets-pipeline/sources/containment.yaml` names each tube and what it must stay inside
  (`inside`) or clear of (`clear`, for a nerve that must not run through bone).
- **Measure (`import/containment.ts`):** by volume. Every voxel inside the tube (its own signed
  distance field) is tested against the container's field. Reported: the share of the tube's volume
  more than 0.5 mm outside, the deepest point, and where (height range).
  - Volume, not centrelines: it works for any tube thickness and needs no centreline extraction.
  - **Open containers** (a sleeve open at its ends, a capsule open at the hilum, a prostate with a
    channel for the urethra) are sealed by closing (`close`, in voxels) before the test; otherwise
    the voxelizer floods their lumen and calls everything inside "outside".
- **Pass:** at most 2 % outside and at most 1 mm deep, unless a check says otherwise. `known`
  records a failure the owner has seen; `--strict` exits 1 only on unknown failures.
- **Run:** `pnpm assets:check:containment`, after the imports (it reads the raw exports in
  `.cache/raw`, so it does not run in CI). Writes
  `assets-pipeline/reports/homo-sapiens.containment.summary.md`.
- **Tests:** unit tests on boxes (inside, half outside, clear of an obstacle).

## First results (2026-12-24)

| Check                                             | Outside | Deepest | Where (height) | Result                                                                             |
| ------------------------------------------------- | ------- | ------- | -------------- | ---------------------------------------------------------------------------------- |
| Spongy urethra in the corpus spongiosum and glans | 0.7 %   | 1.5 mm  | 0.745–0.809 m  | fail (depth): the wall at the bulb entry and the external orifice                  |
| Prostatic urethra in the prostate                 | 12.6 %  | 2.1 mm  | 0.830–0.849 m  | fail: HuBMAP's own urethra and prostate zones                                      |
| Spinal cord in the spinal dura                    | 0.3 %   | 3.2 mm  | 1.542–1.545 m  | fail (depth): only the top 3 mm, where the dura's open end is sealed               |
| Cauda equina in the spinal dura                   | 85.6 %  | > 30 mm | 0.873–1.081 m  | **fail: Z-Anatomy's dura ends at 1.055 m (near the conus), not at S2; source gap** |
| Central canal in the spinal cord                  | 2.7 %   | 0.6 mm  | 1.147–1.544 m  | fail (share), shallow                                                              |
| Optic nerves clear of the skull bones             | 0 %     | 0 mm    | —              | pass                                                                               |
| Intrarenal vessels (left) in the left kidney      | 13.6 %  | 9.6 mm  | 1.075–1.150 m  | fail: vessel trunks at the hilum                                                   |
| Intrarenal vessels (right) in the right kidney    | 12.2 %  | 4.6 mm  | 1.055–1.134 m  | fail: vessel trunks at the hilum                                                   |

- None is marked `known` yet. The owner sees them first.
- No source has a solid around the optic nerve (no orbit or nerve sheath), so the optic nerve check
  is "clear of the skull bones" rather than "inside".

## Known limitations (owner, 2026-12-24)

- The owner accepted the failures above as known limitations. Each now records its measured share
  and depth (`known` in `containment.yaml`). The check fails (exit 1) only on a new failure, or one
  that gets worse than its record by more than half a percentage point or half a millimetre.
- The spongy urethra's figures improved after the tip was trimmed (0.6 %, 1.3 mm).
- **Placement list** (ADR 0032): the bursae, tendon sheaths and kidneys stay where they are, as
  known limitations. Checked for the owner: each listed tendon sheath surrounds its own tendon
  (extensor hallucis longus 94 % of that tendon's vertices within the sheath's extent lie inside
  it, flexor hallucis longus 99 %, tibialis anterior 85 %); small parts of the crossing retinacula
  also fall inside, as expected.
