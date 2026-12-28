# ADR 0022: The HuBMAP urinary system, placed into the Z-Anatomy body

- **Status:** Accepted (source: D-10 "HuBMAP for organs"; placement method chosen by Claude, on the
  owner's anatomy review list)
- **Date:** 2026-12-23

## Context

Z-Anatomy's kidney and renal pelvis are left out (CC BY-NC 4.0, D-10). Z-Anatomy's urinary system
is otherwise only a simple bladder. HuBMAP HRA v2.0 (CC BY 4.0) has a complete male urinary system
from the Visible Human male:

- kidneys with capsule, hilum, cortex, renal columns, pyramids and papillae;
- renal pelvis, major and minor calyces, and ureters;
- the bladder (dome, base, trigone, ureteral orifices, neck);
- the prostatic and remaining urethra.

The organs come from a different person, with the origin at the body centre, so they have to be
placed into our body. HuBMAP's sides already follow the body's sides (left kidney at +X, higher
than the right), so nothing is mirrored.

## Decisions

- **Scope:** the whole `VH_M_urinary_system` subtree (81 meshes, 242 k triangles), taken as one
  system, so the ureters stay connected to the kidneys and the bladder. A new **Urinary system** is
  added to the species, hidden at start and loaded on demand. Z-Anatomy's bladder isn't used.
- **Importer:** `pnpm assets:import:organs [set]` (`assets-pipeline/import/run-hubmap-organs.ts`),
  configured per organ set under `organSets` in `sources/hubmap-hra.yaml`. It's generic, so later
  organ sets (respiratory, digestive, …) are configuration plus checks. It needs
  `pnpm assets:import` first.
- **Placement** (`import/organFit.ts`). HuBMAP includes its own vertebrae and pelvis, so the organs
  are placed by fitting HuBMAP's bones onto ours:
  - **Frames:** a translation and one uniform scale from bone surface centroids.
    - Kidney level: T10–L3; scale 0.952, RMS 5.4 mm. This scale is close to the brain's 0.949.
    - Pelvis: L4, L5, sacrum and both hip bones; scale 0.902, RMS 7.1 mm.
    - No rotation: vertebra centroids lie almost on a line, so a rotation fit is unconstrained (it
      gave a meaningless 44°).
  - **Kidney refinement:** each kidney (with its pelvis and calyces) gets a small shift, so that our
    own intrarenal arteries and veins (Z-Anatomy, cardiovascular) lie inside it.
    - Left: (−5.6, 1.0, −2.5) mm. Right: (6.5, −1.1, −6.9) mm.
    - Vessels inside: left 83 % → 92 %, right 66 % → 95 %. Almost all the remaining points are on
      the hilum side.
    - Shift only: allowing rotation reached 98–100 %, but needed rotations of up to 29°. That would
      reorient real Visible Human kidneys to suit artist-drawn vessels, so it was rejected.
    - The kidney's solid is a voxel volume with a 1 mm grid. It uses a morphological closing because
      HuBMAP's capsule is a thin shell, open at the hilum. Volumes: 179 / 151 cm³.
  - **Ureters** bend smoothly (smoothstep by height) from the kidney placement, at the bottom of the
    renal pelvis, to the pelvis placement, at the top of the bladder. Their normals are recomputed.
  - **Clearance** against neighbours is measured and reported in the import summary, not corrected:
    - Kidneys: no contact with vertebrae or ribs. 0.4–0.8 % of each kidney's surface lies inside
      psoas major (up to 5.3 mm), and 0.7 % of the left kidney inside the diaphragm (3.7 mm). Kidneys
      rest against both.
    - Bladder: no contact with bone. 1.0 % lies inside the right rectus abdominis (2.2 mm).
    - Ureters: no contact.
- **Names:** from the source's node names. Groups use the crosswalk label when there is one.
  - **Overrides:** a short list in the config: "Urinary system" for the root, plurals for groups of
    lettered parts, "Renal pelvis and ureter", and readable names for the bladder's
    `…_dome` / `…_base1` and for `other_urethra`.
  - **Lettered parts** ("Renal pyramid a", …) keep the source's letters. They are never paired left
    to right, because the same letter isn't necessarily the same pyramid.
  - **Side in names:** sided entries carry it ("Ureter (left)"), as in the Z-Anatomy systems.
  - **Synonyms and IDs:** crosswalk labels are kept as synonyms when they add something; UBERON IDs
    come from the crosswalk.
  - **TA2:** exact matches only (12).
  - **Stable IDs:** in `mappings/hubmap-urinary-ids.yaml`.
- **Materials:** four new presets: `kidney`, `renal-medulla`, `urinary-tract` and `urinary-bladder`.
  The ureteral orifices and trigone use `mucosa`.
- **Chunk:** `urinary.organs`, 1.37 MB, with LODs.
- **Licence:** the registry entry `hubmap-hra-v2-0-male` now covers the urinary system;
  LICENSE-ASSETS.md and the sources were updated.

## Measurements (M4, auto tier = High, DPR 2)

| Scene                      | Triangles | Draw calls | True cost p95 | Vsync p95                    |
| -------------------------- | --------- | ---------- | ------------- | ---------------------------- |
| Five systems, before       | 4.39 M    | 57         | 10.9 ms       | 17.9 ms                      |
| All six systems            | 4.49 M    | 62         | 10.9 ms       | 17.8 ms                      |
| Skeleton + urinary (AO on) | 0.82 M    | 22         | 13.1 ms       | 18.4 ms (7 % of frames > 18) |

The default scene is unchanged: desktop 9.6 MB, 2.0 s; phone 4.2 MB, 4.4 s.

The AO scene has the same vsync jitter as the other AO-on scenes in ADR 0021. That is the open AO
question, not something this change causes.

## For the owner's anatomy review

- **Placement:**
  - kidney height (about T12–L3, right lower than left) and depth;
  - the left renal artery and vein end about 6 mm short of the kidney surface;
  - the bladder behind the pubic symphysis;
  - the ureters' course.
- **Names:**
  - "Fundus of urinary bladder (dome)" and "(base)": HuBMAP calls both parts "fundus". In TA usage
    the fundus is the base, and the dome is the apex/superior surface.
  - "Urethra (other parts)" (source: `other_urethra`) runs below the bladder with no penis model yet
    (reproductive system).
- **Source quirk, not imported:** HuBMAP's own renal arteries look labelled left↔right the wrong
  way round. They aren't imported; our renal vessels come from Z-Anatomy.
