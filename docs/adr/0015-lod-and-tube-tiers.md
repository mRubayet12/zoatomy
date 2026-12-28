# ADR 0015: Muscle LOD and coarser smallest tubes (keeping the 6 M budget)

- **Status:** Accepted
- **Date:** 2026-12-18
- **Decided by:** owner ("keep 6 M; add a lighter muscle LOD for zoomed-out views and coarser
  tubes for the smallest vessels and nerves, with no visible change at normal viewing distances;
  picking and outline must keep working")

## Decisions

### Coarser smallest tubes

A new tier for vessels and nerves with a median radius **under 0.5 mm**: 4 sides, 2 segments per
span (was 6 and 3). At normal distances these tubes are one or two pixels wide.

| System              | Before | After |
| ------------------- | ------ | ----- |
| Cardiovascular      | 974 k  | 846 k |
| Nerves (peripheral) | 219 k  | 142 k |

### Muscle LOD (§6.10)

- **Pipeline (`gltf/lod.ts`, unit-tested):**
  - Every muscular mesh over 2,000 triangles gets a simplified copy (meshoptimizer: target 30 %,
    geometric error at most 0.8 mm, borders locked, vertices compacted). 363 LODs in all.
  - Each is stored as a sibling node `<id>~lod1` with extras `{ lodOf, lodError }`. LOD nodes are
    not structures.
  - Chunks with LODs are quantized with **one volume per chunk** (`quantizationVolume: "scene"`),
    so a structure and its LOD share the same node transform.
- **Engine:**
  - Both geometries go into the same `BatchedMesh` (`BatchSet`). Per frame, and only when the
    camera or viewport changed, each instance swaps to the light geometry while
    `error × pixels-per-meter ÷ distance` is under **0.8 device px**. It swaps back above 1.0 px
    (hysteresis).
  - Hovered, selected and translucent-odd structures draw their own **full** mesh, and picking
    (BVH) uses full meshes. So picking, hover and the outline are unchanged.
  - `?lod=0` turns LOD off for comparisons.
- **Download:** muscular grows from 11.9 to 14.3 MB (loaded on demand). The largest chunk is
  5.9 MB (≤ 8 MB). The default scene is unchanged.

## Measurements (M4, DPR 2, all five systems, default full-body camera)

| Metric               | Before (ADR 0014) | LOD off | **LOD on**              |
| -------------------- | ----------------- | ------- | ----------------------- |
| Triangles drawn      | 5.90 M            | 5.70 M  | **4.28 M** (budget 6 M) |
| Draw calls           | 54                | 54      | 54                      |
| True cost p95, High  | 9.7 ms            | 8.5 ms  | **7.7 ms**              |
| True cost p95, Low   | 5.2 ms            | —       | 4.7 ms                  |
| p95 with vsync, High | 17.3 ms           | —       | 17.4 ms                 |

**Visual check** (same camera, deterministic renders: two identical LOD-off runs differ in 6
pixels):

- **Full body:** LOD on vs off differs in 2.1 % of pixels by more than 8/255, mean 0.45/255.
- **Mid distance:** 1.2 % of pixels, mean 0.28/255.
- The differences are faint shading texture inside muscles: simplified normals shift the fiber
  shading slightly. Silhouettes, outlines and colours are unchanged, and 1:1 crops are
  indistinguishable side by side.

**Raising the budget isn't needed:** 1.7 M triangles of headroom remain at the default view. Not
measured on an M1 Air (none available); re-measure there before launch.
