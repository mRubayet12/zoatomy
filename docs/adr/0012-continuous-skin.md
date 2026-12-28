# ADR 0012: Integumentary system as a continuous skin

- **Status:** Accepted
- **Date:** 2026-12-18
- **Decided by:** owner ("Continuous skin", chosen from three options)

## Context

Z-Anatomy (pinned) has no continuous skin mesh. Its body surface is the collection "9: Regions of
human body": 256 body-region tiles (e.g. "Pectoral region") with modelled grooves between them,
plus hair and nails. Imported as is, the body looks quilted. Normal smoothing can't remove grooves
that are part of the geometry.

## Options offered

1. **Continuous skin (chosen):** fuse the tiles into one closed surface.
2. Keep the region tiles (clickable regions, quilted look).
3. Both, as two layers (more work and about 2.3 MB more download).

## Decision

- `export_system.py --merge-spec` fuses patches per group: join, **voxel remesh** (closes grooves
  narrower than the voxel; output is closed), **decimate** to a target, shade smooth.
  - **Skin:** 1.5 mm voxels, about 280 k triangles. 46 open edges remain (near closed).
  - **Auricle (left/right):** fused separately at 0.6 mm, about 24 k triangles each. At 2 mm the
    thin ear folds were destroyed.
  - **Hair and nails** (source materials `Black` and `Nail`) stay separate structures, with one
    smoothing level.
- **Structures:**
  - `hs.skin` "Skin" (Cutis, TA2);
  - `hs.skin.auricle.l/.r` (Auricula);
  - eyelashes, eyebrow hairs, hair of head, pubic hairs (`hs.hair.*`);
  - nail plates (`hs.nail.*`);
  - all under `hs.sys.integumentary` "Integumentary system". Only the source group "Hairs" is kept
    (`keepGroups`).
  - Names and Latin names come from the source and TA2 (exact matches); nothing is invented.
- **Region tiles are not structures for now.** Body regions can come back later with the
  region grouping (FR-NAV-05), e.g. as a clickable overlay.
- Presets for skin, hair and nail. The system is hidden by default and loads on demand.
- New presets: "Skin", and "Muscles through translucent skin" (skin at 30 %).
- Normal welding across meshes (`weldNormals`, unit-tested) was added for patch-based surfaces.
  It isn't needed for the fused skin, but stays available.

## Notes for the owner's review

- **Eyes:** the eye openings and eyebrows are as in the source. One eye opening is open, and one
  eyebrow is fragmented. Eyeballs belong to the sense organs, which aren't imported yet, so the
  open eye shows through.
- Fusing keeps the shape; fine surface relief below about 1.5 mm is smoothed.

## Measurements (M4, DPR 2; skeleton + muscles + skin at 30 %)

| Metric                      | Value                                            |
| --------------------------- | ------------------------------------------------ |
| Skin chunk                  | 1.59 MB, 405 k triangles                         |
| Draw calls                  | 28                                               |
| True cost p95 (High / Low)  | 7.9 / 4.3 ms                                     |
| p95 with vsync (High)       | 17.3 ms                                          |
| Download with all 3 systems | 19.2 MB (default scene unchanged: skeleton only) |
