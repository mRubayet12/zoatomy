# ADR 0007: Crisp, clean look over realism

- **Status:** Accepted. Supersedes the material, anti-aliasing and AO parts of ADR 0006.
- **Date:** 2026-12-18
- **Requested by:** owner ("smooth, clean, crisp matters more than realism; it looks like 480p")

## Findings

- **The canvas was rendering at 1× on Retina screens.** `<Canvas dpr={1}>` was a fixed prop, and
  React Three Fiber re-applies it on every render, which silently overrode the quality system's
  `setDpr`. The browser then upscaled a half-resolution image. This was the main cause of the
  "480p" look. `perf/closeup.spec.ts` now fails if the drawing buffer is smaller than CSS size ×
  `devicePixelRatio`.
- On the owner's M4 the app picked **Standard** (DPR cap 1.5), and the adaptive monitor could lower
  DPR further.
- Post-processing renders the scene into an offscreen buffer **without multisampling**, so edges
  had only SMAA. The selection outline mask ran at **half resolution** (postprocessing's default),
  and Standard's AO ran at **half resolution**, which haloed silhouettes.

## Decisions

### Resolution

- The canvas pixel ratio is `min(devicePixelRatio, cap)` and is passed to `<Canvas dpr>` from
  `useTargetDpr` (it updates on resize, e.g. when the window moves to another screen).
- Caps: High 3, Standard 2, Low 1.5.
- **Adaptive downgrades never lower resolution.** They only step effects down (AO off, 8→4 MSAA).
  DPR follows the base profile (user override, else detected).
- Every Apple silicon Mac is detected as **High** (Chrome reports "Apple M…"; Safari on a Mac
  reports "Apple GPU" with no touch support). iPads and other touch devices aren't detected as High.

### Anti-aliasing and post-processing

| Tier     | DPR cap | Edge AA                               | AO                    |
| -------- | ------- | ------------------------------------- | --------------------- |
| High     | 3       | MSAA 8× (clamped to 4× on Apple GPUs) | N8AO full res, gentle |
| Standard | 2       | MSAA 4×                               | off                   |
| Low      | 1.5     | FXAA                                  | off                   |

- MSAA runs on the composer's scene buffer (`EffectComposer multisampling`). WebGL's
  `MAX_SAMPLES` is 4 on Apple GPUs (ANGLE/Metal and Safari), and three.js clamps to it.
- **SMAA removed:** stacking it on MSAA only softens edges.
- The outline mask runs at full resolution (`resolutionScale={1}`).
- Half-resolution AO removed.
- Tone mapping: **Khronos PBR Neutral** instead of AgX. It keeps ivory true and the scene brighter.
- Contrast lift removed. Vignette made subtler (offset 0.45, darkness 0.22).

### Materials

- The procedural surface shader (mottling, per-bone tone, convexity shading) and its `COLOR_0`
  pipeline data are **removed**. Stock three.js shaders only (§12.10 satisfied again). The schema
  field `variation` is removed.
- Bone: clean ivory `#EFE6D2`, roughness 0.46, light clearcoat (0.28, roughness 0.32) for a slight
  gloss, and faint sheen. Cartilage and tooth are similar and slightly glossier.

### Lighting and background

- Brighter, more even studio environment: stronger fill, a front wash panel, brighter room and
  floor bounce, environment intensity 1.15, hemisphere 0.35.
- The viewport backdrop (`viewport-backdrop` utility, design tokens) adds a soft radial glow behind
  the body over a slightly lighter gradient.

### Geometry

- One Catmull-Clark level for meshes under **1,600 triangles** (was 1,000). That covers 167 meshes
  (was 125). Skeleton: 1.21 M triangles (was 976 k); chunks 5.07 MB (was 4.8 MB).
- **Why 1,600 and not higher:** 2,000 gave a 6.1 MB total download, over the 6 MB phone budget.
  A second subdivision level for the 30 smallest meshes (distal phalanges, under 300 triangles)
  would add about 0.5 MB. Their tips still look slightly angular at extreme close-up. This is
  proposed for phone LOD work (Phase 3/5); the owner decides.
- Normals: 8-bit octahedral (meshopt `high`) kept. 10-bit (`medium`) cost +47 % bytes (8.9 MB
  download) and was indistinguishable in close-ups of the glossy material.

## Measurements (owner's Mac, Apple M4, Chrome headless shell with Metal, 1440×900, DPR 2, drawing buffer verified at 2×)

| §8.2 metric                                      | ADR 0006              | Now                          |
| ------------------------------------------------ | --------------------- | ---------------------------- |
| Skeleton triangles                               | 976 k                 | 1.21 M                       |
| Skeleton chunks (compressed)                     | 4.8 MB                | 5.07 MB                      |
| Total download, default scene                    | 5.4 MB                | 5.6 MB (≤ 10; phone ≤ 6)     |
| Draw calls                                       | 286                   | 273 (≤ 800)                  |
| Initial JS app / 3D vendor (gzip)                | 24 / 294 KB           | 23 / 294 KB                  |
| p95 frame, vsync on (High / Standard / Low)      | 17.5 / 17.4 / 17.3 ms | 18.1 / 17.8 / 18.2 ms (≤ 18) |
| Frame cost, uncapped p95 (High / Standard / Low) | 9.0 / 6.1 / 3.7 ms    | 6.5–6.7 / 6.5–6.6 / 3.5 ms   |

With vsync on, p95 sits at the 16.7 ms frame interval and moves with system load (see ADR 0006).
The true cost went **down** on High (no SMAA ultra passes, no custom shader). There is about 10 ms
of headroom per frame.

## Amendment (2026-12-18, owner)

- **Owner approved the look.**
- **The 30 smallest meshes get two Catmull-Clark levels** (under 300 source triangles, e.g. distal
  phalanges; `--subdivide-twice-below 300`). Meshes under 1,600 triangles still get one level.
  - Result: 1.34 M triangles, skeleton chunks 5.4 MB, **total download 6.0 MB** (6,120 KB).
  - p95 with vsync: 17.3 / 17.4 / 17.5 ms (High / Standard / Low). True cost: 6.6 ms on High,
    3.5 ms on Low.
- **Budget change:** the phone default-scene download budget (§8.2) is raised from 6 MB to
  **6.5 MB** at the owner's request. It leaves room for this smoothing and small growth, and it's
  recorded in CLAUDE.md §8.2.
