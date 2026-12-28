# ADR 0036: What crosses the skin, the uncovered toes, and opaque skin drawn in front

- **Status:** Accepted (owner review 7, 2026-12-25)
- **Date:** 2026-12-25

## Context

The owner saw blue veins at the inner knee and pale strands at the foot through the opaque skin,
and asked for a list of everything that crosses the skin and by how much, and for a display-only
fix while the skin is opaque (nothing moved or reshaped; the structures must still show when the
skin is transparent, hidden or cut).

## Measuring (`pnpm assets:check:skin`, `assets-pipeline/import/run-skin.ts`)

- The fused skin (ADR 0012) is a sheet with an outer and an inner surface about 3 mm apart, joined at
  its openings, so ray parity and the nearest-face normal both misread the body's inside.
- **Method:** the body as a voxel solid (2.5 mm voxels, outside flooded, 5 mm closing), with the
  openings beside the auricles blocked for the measurement (a box across the head at ear level,
  y 1.54–1.63 m; inside it, a solid with a 15 mm closing decides). A vertex outside the solid is
  outside by its exact distance to the nearest skin triangle (BVH); within two voxels of the sheet,
  it is outside when it lies beyond the nearest triangle and that triangle is on the outer surface.
- Report: `assets-pipeline/reports/homo-sapiens.skin.summary.md`.

## Findings

- **The pale strands at the foot were not crossings: the skin over the toes was missing.** Z-Anatomy
  gives its skin tiles a 3 mm solidify modifier; the two "Dorsal surfaces of digits of foot" tiles
  have none, so the voxel remesh (which keeps only closed volumes) dropped them and left the toes'
  bones, tendons, vessels and nerves uncovered. **Fix (pipeline):** a fused group's tiles without the
  source's solidify get the same 3 mm, inward (`thicken: 0.003`), so the outer surface stays where
  the source puts it.
- **After that, 48 meshes cross the skin**, the deepest 8.4 mm:
  - HuBMAP's membranous urethra at the perineum, 8.4 mm;
  - the parietal bones and the epicranial aponeurosis at the crown, up to 5.2 mm;
  - the plantar digital veins, 2.9 mm; dorsal digital nerves, fasciae and distal phalanges of the
    hand, up to 1.8 mm; the testicular vessels at the scrotum, up to 1.6 mm;
  - the great saphenous veins at the inner knee, 0.5 mm (the blue streaks); the basilic veins
    0.2 mm; about 20 more under 0.2 mm.
  - The corneas and anterior chambers are listed at 7 mm: that is the eye opening (closed over for
    the measurement), not a crossing.

## Decision: opaque skin is drawn in front of what pokes through it

- A material preset can declare `surfaceLift` (meters). Its **opaque, selected and hover** variants,
  when **not cut**, write a depth pulled that far toward the camera along the view ray; the position
  on screen is unchanged (vertex shader, `engine/materials/surfaceLift.ts`). Transparent, ghost
  and cut variants are not lifted, so everything shows as before when the skin is transparent, in
  X-ray, hidden or cut.
- Skin, hair and nails: `surfaceLift: 0.009` (above the deepest crossing; hair and nails lie on the
  skin, so they keep their order with it). Near the camera the lift is capped at half the distance.
- **Picking, hover and labels agree:** a hit on a structure less than the lift in front of a lifted
  surface goes to the surface (`firstVisibleHit`).
- No anatomy is named in the engine; the data marks the presets.

## Consequences

- The knee veins, the urethra at the perineum and the incisors between the lips no longer show
  through opaque skin.
- **Not fixed, seen while checking (known limitations):** a slit in front of each auricle where the
  skin meets the separate auricle (it is there without the lift too), and red tissue in the inner
  corner of the eye opening (also there without the lift).
- Cost: one extra multiply-add per skin vertex; no extra draw calls.

## Owner review 8 (2026-12-26)

- **Toenails, jagged back edge: the source.** Measured with vertical rays at 810 points over each
  nail: the source's own toe skin covers the back of the nail at 335 of them (41 %, both feet); our
  fused skin at 327–328; our skin's height differs from the source's by a median of 0.02 mm (p5/p95
  ±0.4 mm). Not changed.
- **Slit in front of each ear, red tissue at the inner corner of the eye: holes in our skin.** At
  both, rays meet no skin (in front of the ear: the superficial temporal artery and
  temporoparietalis; at the medial canthus: the palpebral orbicularis oculi and the lacrimal sac).
  No display-only change closes a hole without adding geometry, so they stay recorded as known
  limitations.

## Revision (owner review 9, 2026-12-26)

- **Toenail edges accepted** by the owner as a source limit.
- **Ear slits and inner eye corners:** still holes in our skin (no geometry added), but while the
  skin is drawn fully opaque and nothing is cut, exploded or in X-ray, the head and neck behind it
  are not drawn, so the holes show only the skin's inside (species `skinCover`, ADR 0042).

## Revised in owner review 10 (2026-12-26)

- Uncut, opaque skin lifts both walls (the inner-wall exception stays for cross-sections), so the hair no longer shows through the ear slits; the inner wall has its own muted colour (`innerColor`); the inner-wall marking also requires the outside behind the sheet (ADR 0043).
