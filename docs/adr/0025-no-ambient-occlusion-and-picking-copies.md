# ADR 0025: No ambient occlusion; picking on Float32 copies

- **Status:** Accepted (owner rule, 2026-12-24: "if AO still costs more than 2 ms with no clear
  visible gain in a zoomed crop, remove it and record why"). Supersedes ADR 0020 and the AO parts
  of ADR 0007 and ADR 0019.
- **Date:** 2026-12-24

## How it was measured

- **Machine:** owner's Mac, Apple M4, Chrome headless shell with Metal.
- **Window:** 1440×900 at DPR 2 (drawing buffer 2×), High tier forced.
- **Scene and camera:** the default scene (skeleton only) in the default anterior view, orbited by
  the same scripted drag (`perf/measure.spec.ts`).
- **Timing:** vsync off (`PERF_UNCAPPED=1`), so these are true frame costs.
- **New switch:** `PERF_WAIT_BVH=1` starts the drag only once every loaded mesh has its picking BVH.
  The "BVH ready" mark used to fire before anything had loaded; it now waits for every loaded mesh.
- **Runs:** 3 per case; the table gives the median of the three.
- **Background load:** a Chrome renderer outside the tests used about 30 % CPU throughout.

### Like with like: the Phase 2 figure of 6.6 ms

Phase 2 measured this same scene, camera, tier and window size. Only the skeleton was shown then,
as now, so there is no smaller set to re-measure. Two differences:

- **AO was not really running in Phase 2.** ADR 0019 found the bug: AO joined only at the first
  selection, so every Phase 2 "High" figure is a no-AO figure.
- **Fewer triangles are drawn now.** Phase 2 drew 1.34 M; level of detail, added later, draws 0.71 M
  during the orbit.

## Results

| Case (skeleton, High, 1440×900 @2×)        | Frame median | Frame p95 | p95 of each run  |
| ------------------------------------------ | ------------ | --------- | ---------------- |
| Phase 2 (ADR 0007, AO off by the bug)      | —            | 6.6 ms    | —                |
| **Now, AO off, picking copies on**         | 5.4 ms       | 6.7 ms    | 6.7, 6.5, 6.8    |
| Now, AO off, picking copies off (old code) | 6.0 ms       | 7.5 ms    | 6.8, 7.6, 7.5    |
| Now, AO on, picking copies on              | 13.3 ms      | 14.9 ms   | 14.6, 14.9, 15.0 |
| After removing AO (final build)            | 5.0 ms       | 6.1 ms    | 5.9, 6.1, 6.1    |

- **AO costs about 8 ms per frame** at p95 (6.7 → 14.9 ms). That is more than half the frame and
  four times the owner's 2 ms threshold.
- **Visible gain:** in a zoomed crop of the rib cage, 12 % of pixels change by more than 4/255, and
  the mean change is 1.6/255. The darkening sits in the gaps behind the ribs and costal cartilages.
  Side by side it is hard to see (crops below). That is not a clear gain for 8 ms.
- **Crops:** saved as `.cache/perf/review/ao-on.png`, `ao-off.png` and `ao-difference-x6.png` (the
  difference amplified six times).

## Decision 1: remove ambient occlusion

- **Removed:** the N8AO effect, the triangle budget switch (ADR 0020) and its test, the `ao` flag in
  the quality profiles, and the AO buffers in the GPU memory estimate.
- **All tiers:** MSAA (or FXAA on Low), outline, tone mapping and vignette, as before.
- **Kept:** `n8ao` stays in the lockfile only as a dependency of `@react-three/postprocessing`. It
  isn't imported and isn't bundled.
- **Undo:** if contact shading is wanted later, a cheaper option should be measured first, such as
  baked AO in the vertex colours from the pipeline or half-resolution AO at a lower radius. Half
  resolution haloed edges before (ADR 0007), so it needs a visual check.

## Decision 2: picking raycasts Float32 copies (owner review item 13)

- **Bug:** the chunks store positions as interleaved, normalized 16-bit integers (Meshopt with
  quantization). three-mesh-bvh 0.10 builds wrong trees on those. Rays missed the surface under the
  cursor and hit a deeper structure, so the hover label, the outline and the selection could
  disagree.
- **Fix:** each mesh raycasts a picking-only copy with plain Float32 positions and its own index.
  The copy is never uploaded to the GPU. Its BVH is built in the worker, as before.
- **Cost, measured with `?perf=1&pickcopy=0` (old code) against the fix:**
  - **Frames:** no slowdown (table above; the copies are even slightly faster).
  - **Prebuild:** all 271 skeleton BVHs are ready **490 ms** after the scene shows, against 730 ms
    before (3 runs each, `perf/bvh-cost.spec.ts`). The worker builds faster from Float32.
  - **Main thread:** no new long tasks. The one long task (about 52 ms, at start-up) is there either
    way.
  - **Memory:** CPU memory only, 12 bytes per vertex plus a copy of the index.
- **Why no further work was needed:** the owner asked to move the work off the main thread or spread
  it out if the copies slowed frames. They don't, so nothing changed.
- **Tests:** a unit test on a quantized, interleaved quad (`bvh.test.ts`), and an e2e test. The e2e
  test checks over a grid that the pick equals the nearest hit of an independent plain three.js
  raycast, and that the hover label, the info panel title and the URL selection agree. It fails on
  the old code.

## Consequences

- **High tier:** about 9 ms of headroom per frame at the default scene. The vsync p95 sits at the
  display interval.
- **Budgets:** none changed (CLAUDE.md §8.2).
- **CLAUDE.md:** §6.4 and §8.4 updated (no AO).
