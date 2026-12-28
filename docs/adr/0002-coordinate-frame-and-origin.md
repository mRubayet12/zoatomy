# ADR 0002: Coordinate frame and origin

- **Status:** Accepted (human values to be confirmed with the real model in Phase 1)
- **Date:** 2026-12-17

## Context

CLAUDE.md §6.3 fixes glTF conventions (right-handed, +Y up, meters) and asks us to choose the
origin: floor level between the feet, or the body's bounding-box center.

## Decision

1. **Every species declares its own anatomical frame** in `species.yaml` (`anatomicalFrame.up`,
   `forward`, `left`, `units: meters`). Humans in standard anatomical position: up = +Y (superior),
   forward = +Z (anterior), left = +X (subject's left). The frame must be right-handed:
   `left × up = forward`.
2. **Origin: on the floor plane (Y = 0), midway between the feet** for humans; for other species,
   on the ground plane below the body's center of support.
3. **The camera never depends on the origin.** Views and framing use the loaded structures'
   bounding sphere (`engine/camera/views.ts`), so the default view stays centered whatever the
   origin is.

## Why floor-level origin

- It is stable. The bounding-box center moves whenever a system's extent changes (skin, hair,
  arms), which would force re-exports of every chunk. The floor doesn't move.
- It matches how source models (Z-Anatomy, BodyParts3D) are usually placed, which reduces
  alignment work when mixing sources (Appendix A.4).
- Quadrupeds and birds have an obvious ground plane too.

## Alternatives considered

- **Bounding-box center:** convenient for orbiting, but the camera already targets the bounds, so
  there is no real gain, and the origin would change as content is added.

## Consequences

- The fixture species proves frames are data: its frame is cranial = +X, dorsal = +Y,
  left = −Z, and its views (dorsal, cranial, …) work with no code changes.
- Top-down views (exactly along ±Y) are tilted by about 3° against the view's `up`, because the
  orbit controls clamp just short of the poles. This keeps `up` at the top of the screen.
