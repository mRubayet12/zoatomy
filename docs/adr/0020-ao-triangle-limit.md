# ADR 0020: Ambient occlusion on High only while ≤ about 2 M triangles are visible

- **Status:** Superseded by ADR 0025 (2026-12-24: AO removed). Was accepted by the owner at the
  Phase 3 sign-off, 2026-12-19.
- **Date:** 2026-12-19

## Context

Once AO really ran from the start (ADR 0019), the High tier with every system shown cost
15–20 ms per frame (true cost p95), and the vsync p95 reached 18.6 ms. Full-resolution AO draws
the scene a second time, so its cost grows with the triangle count.

## Decision

- AO stays on for High while the **visible** scene has **≤ 2.0 M triangles**. Above that it
  switches off, and it comes back below 1.8 M. The gap stops it flickering at the threshold.
- **What counts as visible:** structures that are shown and whose bounding sphere is inside the
  view frustum, at their current level of detail (`BatchSet.drawnTriangles`). The estimate
  matches the renderer's own count to within 1 %.
- **When it's checked:** on every rendered frame (about 2,000 sphere tests). It toggles the
  N8AO pass's `enabled` flag, with no rebuild and no new shaders.
- Standard and Low never had AO, so they're unchanged.

## Measurements (M4, DPR 2, High)

| Scene                              | Visible triangles | AO  | True cost p95 | Vsync p95 |
| ---------------------------------- | ----------------- | --- | ------------- | --------- |
| Skeleton (default)                 | 0.71 M            | on  | 14.3 ms       | 17.6 ms   |
| Skeleton + cardiovascular          | 1.56 M            | on  | 15.7 ms       | 17.3 ms   |
| Skeleton + nervous                 | 1.37 M            | on  | 14.7 ms       | 17.4 ms   |
| Skeleton + muscles                 | 2.19 M            | off | 9.9 ms        | 17.3 ms   |
| All systems, full body             | 4.10 M            | off | 12.2 ms       | 17.4 ms   |
| All systems, heaviest view (2.1 m) | 4.47–4.60 M       | off | 12.1 ms       | 17.4 ms   |
| All systems, upper body            | 4.51–4.60 M       | off | 12.0 ms       | 17.3 ms   |
| All systems, thigh close-up        | 2.01 M            | off | 11.0 ms       | 17.2 ms   |

Standard: vsync p95 17.2–17.4 ms; Low 17.6–17.7 ms. **Every scene measured is under 18 ms.**

## Consequences

- The skeleton, and one other system with it, keep the AO look. Busier scenes lose the soft
  contact shading. With many overlapping structures it matters less, and it isn't free there.
- Crossing 2 M triangles while zooming switches AO with no fade. It's a subtle change, and if it
  ever reads as a pop, a short fade can be added.
