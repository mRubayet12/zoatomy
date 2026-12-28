# ADR 0006: Visual quality pass (materials, lighting, rendering, geometry, UI)

- **Status:** Accepted; materials, anti-aliasing, AO and tone mapping superseded by ADR 0007
- **Date:** 2026-12-18
- **Requested by:** owner, before closing Phase 2

## Decisions

### Geometry (pipeline)

- **Faceting check:** none of the 277 skeletal meshes had split normals; Z-Anatomy exports smooth
  shading. The roughness came from **low polygon counts** (108 meshes had under 800 triangles;
  distal phalanges had 134).
- **Fix:** one Catmull-Clark level at export for meshes under **1,000 triangles**
  (`export_system.py --subdivide-below 1000`). IDs are unaffected: IDs come from the source name,
  not the geometry. Catmull-Clark on triangles multiplies them by about 6, so the threshold was
  chosen to keep download budgets (below).
- **Compression:** Meshopt level `high` (filters; normals as 8-bit octahedral). It is 29 % smaller
  than `medium`, with no visible banding in close-up checks.
- **Surface data:** `COLOR_0` per vertex: R = convexity (pure function, unit-tested), G = a stable
  per-structure seed. This is data for the shader, not a colour.
- **Hardening:** Blender now runs with `--python-exit-code 1`, and old exports are deleted first, so
  a script error can never leave stale output in use.

### Materials (no textures, no downloads)

- **Rich tier (Standard/High):** `MeshPhysicalMaterial` with preset-driven sheen (a warm grazing
  glow, a cheap stand-in for subsurface scattering) and clearcoat (teeth). A small
  `onBeforeCompile` injection adds:
  - mottling from two octaves of world-space value noise;
  - a per-bone tone shift;
  - convexity shading (ridges and articular convexities lighter and smoother; fossae darker,
    warmer and rougher).

  This is a custom shader, which §12.10 discourages. It is used because flat presets couldn't
  give the requested realism without textures, and its cost was measured (below).

- **Simple tier (Low):** `MeshStandardMaterial`, no extras.
- **Data-driven:** all parameters are in `species.yaml` material presets (new optional fields:
  `sheen*`, `clearcoat*`, `variation`).
- **Precompiling:** every variant (opaque, hover, selected; with and without surface data) is
  precompiled after load, asynchronously where `KHR_parallel_shader_compile` exists
  (§8.3 item 3).

### Lighting

- **Environment:** the procedural studio environment gained two rear strip lights and a stronger
  broad rim, plus a cool back directional light, so silhouettes separate from the dark background.
- **Contact shadow:** drei `ContactShadows`, rendered once and re-rendered only when the visible set
  changes (zero per-frame cost). It's lazy-loaded with post-processing; the module path is excluded
  from the initial vendor chunk.

### Rendering tiers

| Tier     | DPR cap | AA         | AO                                 | Common                                                                                 |
| -------- | ------- | ---------- | ---------------------------------- | -------------------------------------------------------------------------------------- |
| High     | 2       | SMAA ultra | N8AO full res, medium quality      | AgX tone mapping, slight contrast, gentle vignette, outline fade-in; no depth of field |
| Standard | 1.5     | SMAA high  | N8AO light (half res, low quality) | same                                                                                   |
| Low      | 1.25    | FXAA       | off                                | same                                                                                   |

**Rejected: 4× MSAA on High.** On the M4 at DPR 2 it doubled frame cost (uncapped p95 20.9 ms vs
8.9 ms without it) for little visible gain, because DPR 2 already supersamples. N8AO "high" quality
was also dropped to "medium" for the same reason.

### UI polish

- Glass surfaces (blur, saturation, edge highlight) for floating UI: toolbar, view cube, search
  results, tooltips, onboarding, notices and the dialog.
- Animated panel collapse (closed panels are `inert`; no animation while drag-resizing).
- Entry and pop animations; button press feedback; outline fade-in (180 ms); hover fade-in
  (120 ms).
- Refined type: 14 px base, tighter heading tracking, Inter stylistic sets; thin scrollbars.
- All new colours and shadows are design tokens (no raw colours in components); reduced motion is
  respected (CSS durations capped; JS animations become instant).

## Measurements (owner's Mac, Apple M4, Chrome headless shell with Metal, 1440×900 at DPR 2)

| §8.2 metric                                      | Before the pass    | After                          |
| ------------------------------------------------ | ------------------ | ------------------------------ |
| Skeleton triangles                               | 680 k              | 976 k                          |
| Skeleton chunks (compressed)                     | 4.5 MB             | 4.8 MB                         |
| Total download, default scene (all files)        | 5.1 MB             | 5.4 MB (≤ 10 MB; phone ≤ 6 MB) |
| Draw calls                                       | 274                | 286 (≤ 800)                    |
| Initial JS: app / 3D vendor (gzipped)            | 21 / 294 KB        | 24 / 294 KB (≤ 400 / 300)      |
| p95 frame, vsync on (Low / Standard / High)      | — / 17.4 / 17.3 ms | 17.3 / 17.4 / 17.5 ms (≤ 18)   |
| Frame cost, uncapped p95 (Low / Standard / High) | not measured       | 3.7 / 6.1 / 9.0 ms             |

**Measurement note:** with vsync on, p95 sits at the 16.7 ms frame interval, so it is sensitive to
system load. The same build measured between 17.1 and 18.7 ms across runs. A/B tests (Standard
with and without AO; physical vs simple materials) showed no consistent difference, and the Low
tier (2.5 ms of work) showed the same pattern. `pnpm perf:measure` now also reports dropped frames
(≥ 25 ms; 0.3 % here), and `PERF_UNCAPPED=1` measures true frame cost. Re-measure on the
reference M1 Air before launch.
