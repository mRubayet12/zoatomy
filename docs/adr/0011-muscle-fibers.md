# ADR 0011: Procedural muscle fibers and softer connective tissue

- **Status:** Accepted
- **Date:** 2026-12-18
- **Requested by:** owner ("much more visible muscle fibers, along each muscle's real direction,
  generated in code; tendons a softer pearly tone")

## Decisions

### Fiber direction (pipeline)

- **Per mesh, the principal axis of its vertices** (PCA by power iteration,
  `assets-pipeline/gltf/fiberAxis.ts`, unit-tested). For most muscles the longest extent runs from
  origin to insertion. Stored in node extras as `fiberAxis` (3 numbers), so the download grows by
  only about 5 KB per chunk.
- Enabled per source system (`fibers: true` in `z-anatomy.yaml`; muscular only).
- **Known approximation:** fan-shaped and oblique sheet muscles (pectoralis major, deltoid,
  external oblique, trapezius) get one straight axis, so their fibers don't fan or follow the true
  oblique course. A better field (a per-vertex direction from origin and insertion areas, which
  Z-Anatomy's "Muscular insertions" collection could provide) is possible later.

### Striations (engine)

- At load, the axis becomes a per-vertex `fiber` attribute (Int8, 3 bytes a vertex), so batched
  and individually drawn meshes behave the same.
- **Shader:** `fiberShader.ts` is injected into the physical material for presets with `fibers`
  (muscle).
  - Grooves are iso-lines of distance across the axis, on two sets of planes that contain the
    axis. They're blended by the surface normal so lines run along the muscle on every side, and
    they fade at end caps.
  - Each groove slightly darkens the albedo, raises roughness, and tilts the normal (bump).
  - A small value-noise wobble keeps the lines organic.
- **Distance behaviour:** based on screen-space derivatives (`fwidth`).
  - A groove narrower than about 2.5 px fades out, so far views stay smooth with no shimmer.
  - A groove wider than about 12 px gets a sharper profile, so close views are crisp.
  - A finer second octave appears only when it can be resolved.
- **Parameters** (data, `species.yaml`): period 1.4 mm, strength 0.85.
- **The Low tier** (`MeshStandardMaterial`) skips fibers.
- This is a custom shader, which §12.10 discourages. The owner asked for it specifically, and its
  cost was measured (below).

### Connective tissue colours

- Tendon, ligament and fascia move from warm off-white to a **cool, soft pearl** with a faint
  lilac sheen (`#D3CFCB`, `#CCC8C3`, `#CFCAC4`). They're distinct from bone's warm ivory
  (`#EFE6D2`) and clearly from muscle red.

## Measurements (M4, DPR 2, uncapped p95)

| Scene              | Before | With fibers | Draw calls |
| ------------------ | ------ | ----------- | ---------- |
| Default (skeleton) | 6.3 ms | 6.0 ms      | 7          |
| Skeleton + muscles | 8.3 ms | 7.5 ms      | 21         |

There's no measurable cost (within run-to-run noise). The default scene download is 6.03 MB
(phone budget 6.5 MB).
