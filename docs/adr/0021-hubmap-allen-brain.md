# ADR 0021: The HuBMAP/Allen brain, mirrored and registered into the Z-Anatomy skull

- **Status:** Accepted (source chosen and mirroring decided by the owner, 2026-12-19)
- **Date:** 2026-12-19

## Context

Z-Anatomy's brain is left out (licence unverified, D-10). The owner chose the Allen Human
Reference Atlas brain from HuBMAP HRA v2.0 (CC BY 4.0). It comes from a different person (the
Visible Human male), with its origin at the body center, so it has to be placed into our skull.
In HuBMAP's model the hemisphere labelled "L" lies on the subject's right, although that model's
other organs follow the body's sides. The owner chose to mirror the geometry.

## Decisions

- **Importer:** `pnpm assets:import:brain` (`assets-pipeline/import/run-hubmap-brain.ts`, settings
  in `sources/hubmap-hra.yaml`). It needs `pnpm assets:import` first, for the skeleton. Downloads
  are pinned by checksum.
- **Geometry:** the `Allen_brain` subtree (283 meshes, 656 k triangles). World transforms are
  baked, then mirrored left↔right with the winding reversed.
- **Registration** (`import/brainFit.ts`): a translation and one uniform scale, with no rotation
  (both models are in anatomical position).
  - **What's matched:** the brain's outer surface is matched radially to the inner surface of the
    cranial vault (frontal, parietal, occipital, temporal, sphenoid and ethmoid bones), with a 3 mm
    gap for the meninges and CSF.
  - **Which directions:** only those above the orbital roofs and petrous ridges are used (the
    skull base has foramina and ridges that would mislead the fit).
  - **No contact with bone:** the brain then shrinks slightly, if needed, until it clears the bone
    by at least 0.5 mm.
  - **Result:** scale 0.949, RMS 2.3 mm over 320 directions, minimum clearance 0.6 mm.
  - **Check:** the falx cerebri (Z-Anatomy meninges) lies in the longitudinal fissure.
- **Names:** each region's own node name in the source (for example `Allen_head_of_caudate_L` →
  "Head of caudate (left)"); nothing is invented.
  - **Crosswalk labels:** 102 of 283 regions have one, kept as synonyms, with their UBERON IDs.
    The rest have none ("-").
  - **Latin names and TA2 codes:** exact English matches only, as for the other systems (94).
  - **Abbreviations** are kept as in the source (for example "HTH", "area Fl").
- **Catalog:** Brain → left/right cerebral hemisphere (the source's groups and crosswalk labels) →
  regions. The optic chiasm sits directly under Brain. Brain sits under "Central nervous system",
  as Z-Anatomy's own brain group does. Material: the existing "Neural tissue" preset. Stable IDs
  are in `assets-pipeline/mappings/hubmap-brain-ids.yaml`.
- **Chunk:** `nervous.brain`, 4.0 MB, with 79 LOD meshes. The nervous set is now 7.3 MB (≤ 25 MB).
- **Licence:** registry entry `hubmap-hra-v2-0-male` approved for the nervous system; added to
  LICENSE-ASSETS.md and to the sources (`hubmap-hra-v2`).

## Measurements (M4, High, DPR 2)

| Scene                                | Triangles | AO  | True cost p95 | Vsync p95                             |
| ------------------------------------ | --------- | --- | ------------- | ------------------------------------- |
| All systems, full body               | 4.39 M    | off | 10.5 ms       | 17.3 ms                               |
| All systems, heaviest view (2.1 m)   | 4.74 M    | off | 11.1 ms       | 17.3 ms                               |
| All systems, upper body              | 4.97 M    | off | 11.2 ms       | —                                     |
| Skeleton + nervous (with brain)      | 1.71 M    | on  | 14.4 ms       | 18.0–18.2 ms                          |
| Nervous only (with brain)            | 1.00 M    | on  | 13.3 ms       | 18.0–18.9 ms                          |
| Skeleton + cardiovascular (no brain) | 1.56 M    | on  | 15.7 ms       | 17.7–18.4 ms (today; 17.3 ms earlier) |

At least 1.0 M triangles remain free for the remaining organs. Scenes with AO on sit at the 18 ms
line with vsync on this run (0.3–0.8 % of frames ≥ 25 ms). Their true cost is 13–16 ms and
doesn't depend on the brain. A scene without the brain measured the same, so this is run-to-run
noise around the vsync interval; re-measure on the M1 Air (pre-launch).

## For the owner's anatomy review

- Mirroring: check that the left and right regions sit on the correct side.
- Fit: the brain comes from a different person. Check its size and position in the skull. The gap
  is wider at the top and front, and the posterior fossa may touch the bone near the skull-base
  openings.
- The hemisphere groups use HuBMAP's labels ("left/right cerebral hemisphere") but also contain
  the brainstem and cerebellum parts of each side, as in the source.

## Owner review 8 (2026-12-26): medulla and spinal cord offset (measured, nothing changed)

- **Offset:** the medulla's end (centre of its lowest 3 mm) is at x 1.8, y 1558.4, z −17.9 mm; the
  spinal cord's top at x 0, y 1544.2, z −27.8 mm. The cord starts **9.9 mm behind, 12 mm below and
  1.8 mm to the right** of the medulla's end.
- **Where each sits:** the foramen magnum's midline opening (Z-Anatomy's occipital bone) runs from
  z −47.1 to −9.3 mm (centre −28.2): the cord (Z-Anatomy, unchanged) is centred in it; the medulla
  touches its front edge.
- **Cause:** our registration of the brain is rigid (translation and one scale, no rotation), fitted
  to the vault above the orbital roofs; the brainstem's angle is the other person's (Visible Human).
- **A tilted fit was tried** (brain pitched about its centroid, then fitted as before): the vault
  fit does not decide the tilt (RMS 1.8–2.9 mm, noisy, from −5° to +1°). Lining the medulla up with
  the cord front to back needs about −12° (vault RMS 3.2 mm against 2.3 mm now); −4° gives RMS 1.85
  mm and a 6.6 mm offset. The vertical gap stays 9–10 mm in every case (the source limit already
  recorded: HuBMAP's medulla ends at the foramen magnum; Z-Anatomy's cord starts 11 mm low).
- **Options for the owner:** (A) keep; (B) tilt the brain −12° (medulla over the cord; vault fit
  worse; the cerebellum and tentorium checks to redo); (C) a compromise, about −4°. Not changed
  until the owner chooses.

## Owner decision (review 9, 2026-12-26)

- **Spinal cord offset: option A, kept as is, no tilt.** The notes on the medulla (HuBMAP/Allen)
  and the spinal cord (Z-Anatomy) now say the two source models don't line up exactly: the cord
  starts about 11 mm below the foramen magnum and about 10 mm further back.
