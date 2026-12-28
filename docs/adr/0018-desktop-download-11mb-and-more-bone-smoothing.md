# ADR 0018: Desktop default scene up to 11 MB; lighter bone LODs; more smoothed bones

- **Status:** Accepted
- **Date:** 2026-12-19
- **Requested by:** owner ("raise the desktop download limit to 11 MB; make the bones' zoomed-out
  versions lighter where it's invisible; smooth the hip bones, femurs and humeri, and the bones
  down to 10° if they fit; keep 18 ms and at least 0.5 M triangles free")

## Decisions

- **Budget change (CLAUDE.md §8.2):** desktop default scene download **≤ 11 MB** (was 10 MB).
  Tablet stays ≤ 10 MB and phone ≤ 6.5 MB; both get the lite skeleton (ADR 0017).
- **Lighter bone LODs:** target ratio 0.3 → **0.1**, with the same 0.8 mm error cap. The
  simplifier stops at whichever comes first, so the error cap still decides quality, and a LOD only
  shows while its error projects under 0.4 device px (ADR 0016). So it can't be seen. The LODs
  now take about as many bytes as before even though the meshes they simplify are heavier.
- **Bones smoothed by angle down to 10°** (was 12°): adds the sacrum, ethmoid bone, body of
  sternum and both tibiae.
- **Bones smoothed by name** (`subdivide.alsoSmooth` → `--smooth-names`): hip bones, femurs and
  humeri. Their median angle is low (7.1–8.4°), but they have only about 4 k triangles each, so
  their silhouettes looked faceted up close. The angle measure can't see that.
- **Lite variant** ratio 0.4 → **0.3** (error cap 0.5 mm; largest error 0.30 mm), so the phone
  download shrinks even though the source meshes grew.

Result: **44 smoothed bones** (was 33; median angle 14.3° → 5.1°).

## Measurements (M4, Chrome, Metal, DPR 2)

| Metric                                         | ADR 0017         | Now                                   |
| ---------------------------------------------- | ---------------- | ------------------------------------- |
| Desktop skeleton, full detail                  | 2.02 M triangles | 2.26 M (0.71 M drawn at default view) |
| Desktop default scene download                 | 9.77 MB          | **9.61 MB** (≤ 11 MB)                 |
| Phone/tablet skeleton (lite)                   | 0.80 M, 4.07 MB  | 0.67 M, 3.50 MB                       |
| Phone default scene download                   | 4.75 MB          | **4.20 MB** (≤ 6.5 MB)                |
| Load time, phone (10 Mbps) / desktop (50 Mbps) | 4.86 / 2.02 s    | **4.36 / 1.99 s**                     |
| All systems: full body / heaviest view         | 4.41 / 4.78 M    | **4.12 / 4.57 M** (≥ 1.4 M free)      |
| All systems: upper body / thigh close-up       | 4.68 / 1.84 M    | 4.63 / 2.03 M                         |
| True cost p95, all views (High)                | ≤ 9.8 ms         | ≤ 8.9 ms                              |
| p95 with vsync (see note)                      | 17.3–17.6 ms     | 17.7–18.5 ms                          |
| GPU memory estimate, all systems               | 611 MB           | 610 MB                                |

**Note on the vsync p95:** this run's vsync p95 measured 17.7–18.5 ms. The highest readings were
in the lightest scenes (the skeleton alone, true cost 2–6 ms), so they aren't render cost. In the
raw frame list every 18.3–18.8 ms interval is followed by a 14.6–15 ms one: timestamp jitter around
the 16.7 ms vsync, not missed frames. Only 1 of 390 frames took 25 ms or more. Averaged over two
consecutive frames, p95 is 17.5 ms. The true frame cost fell at every view.

## Consequences

- The angle measure isn't the only smoothing rule now; named exceptions are listed in
  `z-anatomy.yaml` with the reason.
- Desktop download room left: about 1.4 MB under 11 MB.
