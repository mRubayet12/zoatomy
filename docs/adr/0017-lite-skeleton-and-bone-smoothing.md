# ADR 0017: A lighter skeleton for phones and tablets; more smoothed bones on desktop

- **Status:** Accepted
- **Date:** 2026-12-19
- **Requested by:** owner ("a lighter skeleton for phones so desktop can smooth many more bones;
  same angle measure; keep 18 ms and at least 0.5 M triangles free; phone skeleton under 6.5 MB")

## Context

Bone smoothing (ADR 0016) was capped by the 6.5 MB phone download budget for the default scene,
because phones and desktops downloaded the same skeleton files. The phone load time also missed
its budget (6.37 s at 10 Mbps vs 6 s; tablet 5 s), as phase-3-budgets.md recorded.

## Decisions

- **Lite chunk variant.** A chunk can carry a lighter copy of itself (`lite` in the mesh manifest
  and the compiled catalog): the same structure nodes, IDs and extras, with each mesh simplified by
  meshoptimizer (`lite: { ratio: 0.4, maxError: 0.5 mm }`, from the full-detail meshes, no LOD
  nodes). Only the skeleton has one for now (it is the default scene). Picking, outline and the
  registry work unchanged, since the structure nodes are the same.
- **Who gets it** (`prefersLiteAssets`, decided once per session when the first chunk loads):
  phone layout (< 768 px) or a touch-first device (`pointer: coarse`, i.e. tablets and phones).
  The user's quality setting wins: Low always takes the lite files, High or Standard never does.
  Narrow desktop windows with a mouse keep the full skeleton.
- **Desktop bones, same angle measure:** one more Catmull-Clark level where the median dihedral
  angle is above **12°** (was 18°), under 20 k triangles: **33 bones** (was 2): frontal, occipital,
  sphenoid, both parietal, temporal and maxillary bones, and all 24 vertebrae C1–L5. Median angle
  of those 15.3° → 5.4°.
- **Bone LODs on desktop** (as for muscles, ADR 0015), for meshes over 6,000 triangles (105 LODs).
  Smoothed bones simplify well, so at normal distances they cost about what they did before; full
  detail appears from 0.4 device px of error, as for muscles.
- **Why 12° and not lower:** the desktop default scene is now 9.77 MB of its 10 MB budget. 10°
  (adding sacrum, ethmoid, body of sternum and tibiae) measured 10.7 MB of skeleton files alone.
  Triangles are no longer the limit (see below).

## Measurements (M4, Chrome, Metal)

| Metric                                       | Before (ADR 0016)     | Now                                       |
| -------------------------------------------- | --------------------- | ----------------------------------------- |
| Desktop skeleton, full detail                | 1.40 M triangles      | 2.02 M (1.00 M drawn at the default view) |
| Desktop default scene download               | 6.41 MB               | 9.77 MB (≤ 10 MB)                         |
| Phone/tablet skeleton (lite)                 | same as desktop       | 0.80 M triangles, 4.07 MB of files        |
| Phone default scene download                 | 6.41 MB               | **4.75 MB** (≤ 6.5 MB)                    |
| Load time, phone (10 Mbps, Low)              | 6.37 s                | **4.86 s** (budget 6 s; tablet 5 s)       |
| Load time, desktop (50 Mbps)                 | 1.46 s                | 2.02 s (budget 3 s)                       |
| All systems, full body                       | 4.81 M                | 4.41 M                                    |
| All systems, heaviest view (2.1 m)           | 5.15 M                | **4.78 M** (≥ 1.2 M free)                 |
| All systems, upper body / thigh close-up     | 5.01 / 1.87 M         | 4.68 / 1.84 M                             |
| True cost p95, heaviest view (High)          | 9.9 ms                | 8.8 ms                                    |
| p95 with vsync, heaviest view (High/Std/Low) | 17.4 / 17.1 / 17.2 ms | 17.3 / 17.6 / 17.5 ms                     |
| p95 with vsync, default skeleton (High/Low)  | —                     | 17.4 / 17.6 ms                            |
| GPU memory estimate, all systems             | 558 MB                | 611 MB (≤ 1.5 GB)                         |

## Consequences

- Two sets of skeleton files on the host (about 4 MB more); the content build hashes both.
- Phones and tablets show a slightly simpler skeleton (≤ 0.5 mm deviation), still smoother than
  before this ADR because it's simplified from the smoothed meshes.
- Not caught by the angle measure: large bones with few triangles whose silhouettes look faceted
  up close although their median angle is low (hip bones 7.1°, femora 8.2°, humeri 8.4°, about 4 k
  triangles each). Smoothing them needs desktop download room (about 230 KB left).
