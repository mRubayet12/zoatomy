# ADR 0031: Faint context behind a system viewed alone; minimum on-screen size

- **Status:** Accepted (owner review, 2026-12-24: "the nodes are too small to see and have no body
  around them")
- **Date:** 2026-12-24

## Context systems

- **Data:** a system may name `context` systems in `species.yaml`. Lymphatic and endocrine both
  name the skeletal system. Checked: the endocrine glands float as scattered parts too, so it gets
  the same context.
- **When:** every shown system asks for context, and none of the context systems is shown
  (`contextSystems()`, pure and unit-tested). Lymphatic alone, endocrine alone, or both together
  show the skeleton; adding any other system, or the skeleton itself, removes it.
- **How it looks:** the existing ghost material (8 % opacity, unlit, not clickable). Structures the
  viewer hid explicitly stay hidden. The context systems' chunks load on demand.
- **Off switch:** "Context: show Skeletal system faintly" in the layer list, offered whenever context
  would apply. A saved setting (`showContext`, default on).
- **Ghosts now join the depth pre-pass (ADR 0010):** stacked bones (front and back ribs, scapula,
  skull) used to blend one over another and built up to a strong grey when zoomed in. Now only each
  ghost's nearest surface blends, so a ghost is one even, faint layer. Opaque structures, drawn
  first, still show through. The isolation ghost gets the same cleaner look.
  - Blending happens in linear light, so 8 % reads as about a quarter on screen against the dark
    background (measured: ghost pixels 97, background 49 of 255). It can go fainter if the owner
    prefers.

## Minimum on-screen size

- **Data:** a material preset may set `minScreenPx`. `lymph-node` uses 8 CSS pixels across.
- **Engine (`ScreenSizeController`):** when the camera, the viewport or the loaded structures
  change, each such structure smaller than that on screen is scaled about its own centre, up to 4×
  (`displayScale()`, pure and unit-tested). It eases back to its real size as the camera comes
  closer. Picking follows, so the nodes are easier to click; batched instances are updated.
- **Display only:** the registry bounds, focus, search and the data keep each node's real size and
  position. The scale is applied on top of each node's own matrix through its parent's world
  matrix.

## Alternatives

- **A brighter colour or a halo:** a halo needs a separate draw and its own picking, and a brighter
  colour changes the nodes at every zoom. The minimum size helps both seeing and clicking.
- **Showing the skeleton as a system at low opacity:** it would turn on a system the viewer didn't
  choose, be clickable, and change the URL state.

## Fainter, neutral, soft-edged ghost (owner review 6, 2026-12-24)

- **Why 8 % looked like 25 %:** blending happens in linear light and the result is converted to
  sRGB for display. Ivory is about 0.80 in linear light and the dark background about 0.03, so an
  8 % blend is 0.09 in linear light, which displays as about a third of the way to white (measured:
  97 against a background of 49, out of 255).
- **Now:**
  - one neutral colour for every ghost (no blue cartilage);
  - a rim term in the ghost shader: opacity × 0.3 face-on, rising towards × 1.2 at the silhouette,
    so edges read and faces fade (a few lines in `onBeforeCompile`; batching keeps working).
  - **Measured:** a face-on bone 63 against 49 (contrast 14, was 48), so well under half as
    strong; silhouettes stay visible. The same ghost is used for the endocrine system and for
    isolation.
