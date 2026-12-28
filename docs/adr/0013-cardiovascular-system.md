# ADR 0013: Cardiovascular system: vessel tubes by size, heart from Z-Anatomy

- **Status:** Accepted
- **Date:** 2026-12-18

## Context

Z-Anatomy's "5: Cardiovascular system" has 654 vessels as bevelled Bézier curves and 22 heart
meshes (chambers, valve leaflets, papillary muscles, a venous plexus).

- **Curve thickness:** every curve uses the same bevel (0.5 mm), and real thickness comes from
  per-point radius. Median radii run from 15 mm (ascending aorta) to under 0.5 mm (half of the
  vessels). Total length is 25.5 m.
- **Default resolution:** the source's 12 segments per span and 12-sided rings would give about
  3.6 M triangles.
- **Heart choice:** Phase 1 rated Z-Anatomy's heart best (smooth chambers, valves, coronary
  vessels) over HuBMAP's (seams between parts) and BodyParts3D's (blocky). It has no
  non-commercial credit, so it stays with D-10.

## Decisions

- **Tube resolution by median real radius** (`curves` in `z-anatomy.yaml`, applied by
  `export_system.py --curve-spec`). End caps are filled and the tubes are smooth-shaded:

  | Median radius | Sides | Segments per span |
  | ------------- | ----- | ----------------- |
  | ≥ 4 mm        | 16    | 8                 |
  | 1–4 mm        | 10    | 6                 |
  | < 1 mm        | 6     | 3                 |

  Result: 974 k triangles for the whole system (heart 171 k, arteries 447 k, veins 353 k).
  Catmull-Clark smoothing applies to real meshes only, never to tubes.

- **Hierarchy as in the source:** a "Cardiovascular system" root holding "Arterial system" and
  "Venous system" (the source's two top groups), down to systemic and pulmonary vessels and the
  heart.
- **Colours by source material** (§3.4):
  - systemic arteries red, systemic veins blue;
  - pulmonary arteries blue and pulmonary veins red, by blood oxygen, as atlases do;
  - heart walls a deep muscle red ("myocardium"; the source uses a muscle material);
  - valve leaflets pale; chordae in tendon pearl.
- **Excluded:** one source object named only "????????" (no name to use; naming it would be
  invented anatomy). The importer now refuses any name that gives an empty ID.
- **IDs:** `hs.artery.*`, `hs.vein.*` (trailing "artery"/"vein" dropped), `hs.heart.*`.
- **Chunks:** heart and coronary vessels 0.77 MB, arteries 2.4 MB, veins 1.7 MB. Hidden by default
  and loads on demand.
- **Presets:** "Heart and vessels", and "Vessels with the skeleton". Depth layer `viscera`.

## Measurements (M4, DPR 2, all four systems shown)

| Metric                      | Value                                           |
| --------------------------- | ----------------------------------------------- |
| Triangles                   | 5.15 M (budget 6 M)                             |
| Draw calls                  | 33                                              |
| True cost p95 (High / Low)  | 8.5 / 4.9 ms                                    |
| p95 with vsync (High)       | 17.4 ms (0.3 % dropped frames)                  |
| Ready with all four systems | 1.5 s; download 24 MB (default scene unchanged) |

**Budget note:** about 0.85 M triangles remain for the nervous system within the 6 M desktop
budget. Its curves will use the same size-based resolution. If it's still over, the options are
lower vessel and nerve resolution for the smallest tubes, or an LOD for the muscles (§6.10).
