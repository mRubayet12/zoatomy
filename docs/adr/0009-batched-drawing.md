# ADR 0009: Batched drawing with per-structure identity

- **Status:** Accepted
- **Date:** 2026-12-18
- **Requested by:** owner (draw calls over budget with muscles on)

## Context

With the skeleton and muscles shown there were 866 draw calls, over the 800 budget (§8.2): one per
mesh part, and most muscles have two parts (belly and tendon). Structures must stay individually
pickable, hideable, highlightable and outlined (§6.2, FR-SEL).

## Decision

- **`BatchSet`** (`engine/batching/`) builds one three.js `BatchedMesh` per chunk × material
  preset × geometry layout when a chunk loads. Geometry is copied into the batch, and instance
  matrices come from each mesh's world transform. One batch is one multi-draw call
  (`WEBGL_multi_draw`; three.js falls back to a draw loop where it's missing).
- **Each structure keeps its own `Mesh`** in the registry, so IDs, bounds, focus and picking are
  unchanged.
- **Where a structure draws depends on its state:**
  - Plainly **opaque**: in its batch. Its own mesh moves to `BATCHED_LAYER` (2), which the camera
    doesn't render.
  - **Hovered, selected, transparent or ghosted**: on its own, with its state material (back on
    layer 0, batch instance hidden). So the hover fade, the selection tint and the screen-space
    outline work exactly as before.
  - **Hidden**: in neither.
- Layers change with `enable`/`disable`, never `set`, so the outline's selection layer is kept.
- **Picking:** the raycaster enables `BATCHED_LAYER`, so BVH picking still tests every visible
  mesh.
- **Tier changes** (rich/simple materials) update the batch materials.
- **Shader warm-up** also compiles the scene, because batches use their own program variants.

## Alternatives

- Merging meshes in the pipeline: loses per-structure identity (§6.2). Rejected.
- `InstancedMesh`: needs identical geometry; anatomy has almost none. Rejected.

## Consequences

- **Memory:** CPU memory for geometry roughly doubles (batch copy plus per-structure geometry).
  GPU memory doesn't: individual geometries upload only when first drawn on their own.
- Selecting a large group (e.g. the whole muscular system) draws its members individually, as
  before.
- There are 2 small data textures per batch (matrices, visibility). The texture count went from
  11 to 57.

## Measurements (M4, DPR 2, High)

| Scene              | Draw calls before | After  | True cost p95 | p95 vsync |
| ------------------ | ----------------- | ------ | ------------- | --------- |
| Default (skeleton) | 273               | **7**  | 6.3 ms        | 17.4 ms   |
| Skeleton + muscles | 866               | **21** | 7.7 ms        | 17.5 ms   |

The rendered image is unchanged, and the e2e visual baselines, picking, hover and outline tests
pass.
