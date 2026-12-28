# ADR 0019: Idle-time geometry pre-upload and selection warm-up; AO on from the start

- **Status:** Accepted (pre-upload approved by the owner, 2026-12-19); one follow-up decision open
- **Date:** 2026-12-19

## Context

The first selection of a large structure took 48–63 ms against a pick budget of about 33 ms (one
frame + 16 ms), while repeats took 19–32 ms. The owner approved pre-uploading geometry in idle time
(about +100 MB of GPU memory) on the condition that startup isn't slower.

## Decisions

1. **Geometry pre-upload** (`engine/batching/GeometryPreupload.tsx`). Every batched structure's
   own buffers are drawn once into a 1×1 target, with its own selected material, largest first.
   This runs only in idle callbacks, a few milliseconds at a time, 1.5 s after the last chunk, and
   never within 150 ms of a rendered frame or while a pointer is down. All 1,952 geometries are
   done about 2.9 s after all five systems are ready.
2. **Material warm-up.** Each preset's hover and selected variants are drawn for one frame on a
   zero-scale copy (no pixels), one per vertex layout, after the environment map is in. Compiling
   shaders up front wasn't enough, because programs depend on the environment map and the vertex
   layout.
3. **Outline warm-up** (`PostFx.tsx`). The outline is given a real selection of zero-scale copies
   (one per vertex layout) for three frames, through the same React path as a user's selection, and
   again after each composer rebuild. An empty selection never built its programs; they used to
   compile on the first click (10 programs).
4. **Bug fix: ambient occlusion now runs from the start on High.** The AO effect is loaded on
   demand, and react-postprocessing builds its effect pass on mount, so AO joined only at the next
   re-render of the post-processing tree. In practice that was the first selection, so AO was off
   until then. The composer is now keyed on AO being loaded.
   - This means earlier "High" frame times measured before any selection were without AO (see
     the measurements below).

## Measurements (M4, Chrome, Metal, all five systems)

| Metric                                                 | Before        | Now                       |
| ------------------------------------------------------ | ------------- | ------------------------- |
| First selection, skin (High)                           | 61–62 ms      | 44–47 ms                  |
| First selection, hair (High)                           | 48–49 ms      | 41–43 ms                  |
| Pick latency p95 (10 clicks; the first is the slowest) | 58–63.5 ms    | 45.5–47.4 ms              |
| Pick latency median                                    | 28 ms         | 28.5 ms                   |
| Pick latency p95, Standard / Low                       | —             | 45.5 / 41.8 ms            |
| Shader programs compiled by a click                    | up to 11      | 0                         |
| GPU memory estimate, all systems (High)                | 611 MB        | 711 MB (≤ 1.5 GB)         |
| Load time, desktop / phone                             | 1.99 / 4.36 s | 1.99 / 4.37 s (unchanged) |
| Pre-upload finished after scene ready                  | —             | 2.9 s                     |

**Budget still missed:** the first click of a session is about 42–47 ms on every tier. Every
other first selection of a structure is ≤ 43 ms, and most clicks are 17–31 ms. What's left isn't
an upload or a compile. A browser trace shows the GPU process waiting on the GPU for the first
highlighted frame. JavaScript is about 23 ms on that click (React about 3 ms, picking 2 ms,
rendering about 15 ms). Further gains need investigation on the reference M1 Air.

**High tier with AO actually on (all systems, true cost p95):**

| View                       | Before (AO off by the bug) | Now (AO on) | Vsync p95 now |
| -------------------------- | -------------------------- | ----------- | ------------- |
| Skeleton only              | 5.5 ms                     | 12.6 ms     | 17.5 ms       |
| Full body                  | 7.7 ms                     | 15.4 ms     | 17.5 ms       |
| Heaviest view (2.1 m)      | 8.6 ms                     | 20.0 ms     | 17.5 ms       |
| Upper body                 | 8.9 ms                     | 18.9 ms     | **18.6 ms**   |
| Standard (no AO), heaviest | —                          | 9.4 ms      | 17.6 ms       |

Users already had this cost after their first click; the measurements had missed it. On High with
everything shown, AO at full resolution is at or over the 18 ms budget, which needs an owner
decision (phase-3-review.md).

## Consequences

- About 100 MB more GPU memory with all systems loaded; nothing added to startup.
- The `?perf=1` probe reports pre-upload progress (`preupload`) and the compiled programs
  (`programs()`); `perf/budgets.spec.ts` waits for the pre-upload before measuring picks, and
  `PERF_QUALITY` measures other tiers.
