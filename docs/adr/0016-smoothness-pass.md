# ADR 0016: Smoothness pass with the spare triangle headroom

- **Status:** Accepted
- **Date:** 2026-12-19
- **Requested by:** owner ("an even smoother look; use the spare headroom, keep at least 0.5 M
  free for organs and brain; full-detail muscles sooner when zooming; keep the 18 ms budget")

## Decisions

- **Angularity measure** (`export_system.py`): the median angle between adjacent triangles of
  each mesh. It's high when a smooth-shaded surface is coarse everywhere (faceted up close), and
  real crests barely move it. It's recorded per object in the export JSON (`angularity`,
  `angularityBefore`, `smoothed`).
- **One more Catmull-Clark level** where the angle is still high after the size rules
  (`subdivide.angularAbove` / `angularMaxTris` per system):

  | System  | Rule                                  | Meshes smoothed | Median angle (smoothed meshes) | Triangles at full detail |
  | ------- | ------------------------------------- | --------------- | ------------------------------ | ------------------------ |
  | Muscles | > 17°, under 10 k triangles           | 108             | 18.6° → about 4.5°             | 2.65 M → 4.19 M          |
  | Bones   | > 18° (limited by the phone download) | 2 (parietal)    | 18.8° → 6.3°                   | 1.34 M → 1.40 M          |

- **Muscles at 16°** (150 meshes) would have put the muscular set at 24.7 MB, too close to its
  25 MB budget, so 17° was chosen.
- **Bones are capped by the 6.5 MB phone download budget for the default scene:** 6.41 MB now,
  94 KB left. More bones could be smoothed if phones got a lighter skeleton (the Low-tier skeleton
  option in phase-3-budgets.md).
- **Chunks:** muscular trunk split into `muscular.back` (6.0 MB) and `muscular.trunk` (5.0 MB).
  Muscular total 21.6 MB (≤ 25 MB), every chunk ≤ 8 MB. LODs are rebuilt from the smoothed meshes
  (421 in all).
- **Full detail sooner:** the LOD switch moves from 0.8 to **0.4 device px** of projected error
  (back to light above 0.55 px). Muscles go to full detail at about twice the distance.

## Measurements (M4, DPR 2, all five systems)

| View                           | Triangles  | True cost p95 (High) | p95 with vsync (High / Standard / Low) |
| ------------------------------ | ---------- | -------------------- | -------------------------------------- |
| Full body (default)            | 4.81 M     | 8.6 ms               | —                                      |
| Whole body at 2.6 m            | 5.09 M     | 9.1 ms               | —                                      |
| **Whole body at 2.1 m (peak)** | **5.15 M** | **9.9 ms**           | **17.4 / 17.1 / 17.2 ms**              |
| Upper body                     | 5.01 M     | 9.0 ms               | —                                      |
| Thigh close-up                 | 1.87 M     | 7.3 ms               | —                                      |

**Headroom:** about 0.85 M triangles free at the peak (≥ 0.5 M kept for organs and the brain, as
asked).

| Default scene (skeleton) | Before  | Now                      |
| ------------------------ | ------- | ------------------------ |
| Triangles                | 1.34 M  | 1.40 M                   |
| Download                 | 6.14 MB | 6.41 MB (phone ≤ 6.5 MB) |

Load time to interactive: desktop 1.46 s; phone 6.37 s (unchanged miss, phase-3-budgets.md).
