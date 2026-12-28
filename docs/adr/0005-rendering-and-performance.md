# ADR 0005: Rendering, post-processing and performance (Phase 2)

- **Status:** Accepted
- **Date:** 2026-12-18

## Context

Phase 2 makes the skeleton viewer look and feel professional while meeting the §8.2 budgets on
the reference desktop. Rules that apply: zero budget (§1.5), no needless downloads or third-party
requests, and "prefer boring, proven solutions" (§12.10).

## Decisions

1. **Post-processing:** `postprocessing` 6.39.6 (Zlib) and `@react-three/postprocessing` 3.2.2
   (MIT). The stack is Outline (selection, visible from any angle, with an x-ray edge for hidden
   parts), ACES filmic tone mapping, SMAA (Standard and High profiles), and N8AO ambient
   occlusion (High profile only).
   - It is **lazy-loaded after the first view**, as a separate 185 KB gzipped chunk, so the
     initial bundle stays within budget.
   - Until it loads, the renderer applies the same ACES curve, so the look doesn't change when
     it arrives.
2. **Lighting without an HDRI:** a studio environment is baked at startup from a few emissive
   panels with three's `PMREMGenerator`. Nothing is downloaded and there is no license question.
   drei's `Environment` was avoided because it bundles HDR loaders (fflate, gainmap-js) we don't
   need.
3. **Picking:** `three-mesh-bvh` 0.10.1 (MIT), with BVHs built lazily only for meshes whose bounding
   sphere the ray crosses. Hover raycasts at most once per animation frame, mouse and pen only.
   Click-vs-drag uses the events' own timestamps.
4. **Quality profiles without `detect-gpu`:** `detect-gpu` fetches benchmark data from a CDN at
   runtime (a third-party request). Instead, a local heuristic on the WebGL renderer string picks
   High, Standard or Low, and drei's `PerformanceMonitor` steps down one profile when frame time
   stays over budget and restores it when frame time recovers. The user override is stored locally.
5. **Search:** MiniSearch in a Web Worker over the prebuilt index (same options as the build, via
   the Zod-free entry `@zoatomy/anatomy-schema/search`).
6. **View cube:** a CSS 3D cube driven by the camera quaternion through a transient store
   subscription (no React render per frame). Its faces come from the species' views.
7. **Bundle splitting:** Rolldown groups use test functions, so lazy modules (postprocessing, n8ao)
   are never pulled into the initial vendor chunks.

## Measurements (owner's Mac: Apple M4, Chrome headless shell with Metal, 1440×900 at DPR 2 → profile Standard, render DPR 1.5)

| Metric (§8.2)                                 | Measured                                   | Budget               |
| --------------------------------------------- | ------------------------------------------ | -------------------- |
| Time to interactive, default scene (skeleton) | 1.6 s cold, 0.6 s warm (local server)      | ≤ 3 s                |
| Frame time while orbiting                     | median 16.7 ms, p95 17.4 ms (vsync 60 fps) | p95 ≤ 18 ms          |
| Draw calls                                    | 274                                        | ≤ 800 (target ≤ 400) |
| Triangles                                     | 680 k                                      | ≤ 6 M                |
| Download, default scene                       | 5.1 MB                                     | ≤ 10 MB              |
| Initial JS, app code (gzipped)                | 21 KB app + 111 KB vendor                  | ≤ 400 KB             |
| Initial JS, 3D vendor (gzipped)               | 294 KB                                     | ≤ 300 KB             |

`BatchedMesh` and LOD aren't needed at this size. Re-measure when more systems load. The 3D vendor
chunk is close to its limit (294/300 KB), so any new 3D dependency must be lazy or justified.

Run with `pnpm build && pnpm perf:measure` (writes `.cache/perf/latest.json` and a screenshot).

## Consequences

- E2E tests run with software WebGL (SwiftShader), which detects the Low profile, so AO and SMAA are
  off there. GPU-quality checks use `playwright.perf.config.ts`.
- Visual baselines (`e2e/visual.spec.ts-snapshots/`) exist for macOS only; other platforms skip
  until baselines are generated and reviewed there.
