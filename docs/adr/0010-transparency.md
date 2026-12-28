# ADR 0010: Translucent layers, X-ray, opacity and presets

- **Status:** Accepted
- **Date:** 2026-12-18
- **Requested by:** owner ("pick the approach that looks smoothest within budget and explain the
  trade-off")

## Context

Phase 3 adds per-system and per-node opacity (FR-SYS-04/05), X-ray (FR-EXP-05) and presets
(FR-SYS-08). Translucent anatomy is nested (muscle over bone; later skin over muscle over organs).
§6.6 asks us to compare: (a) render order by depth layer, (b) a depth pre-pass per translucent
layer, (c) weighted blended order-independent transparency (WBOIT).

## Decision: (a) + (b), layered depth pre-pass

- **Layers by system, deepest first.** Each system's depth comes from the species' `depthLayers`
  and its structures' `depthLayer` (`data/systemDepth.ts`). Translucent objects of a system draw
  at `renderOrder = layer × 10 + 1`, so outer systems blend over inner ones.
- **Depth pre-pass per layer.** A marker object (`renderOrder = layer × 10`) writes the depth of
  all that layer's translucent surfaces just before their colour, using `renderBufferDirect`
  (works for batches and single meshes). The colour pass then blends only each layer's front-most
  surface.
- **Polygon offset.** The pre-pass uses a small offset (factor 1, units 1). The colour shader
  differs from the depth-only shader, so their depths aren't bit-identical. Without the offset
  this showed as speckles and streaks.
- **Batching kept** (ADR 0009). Each batch takes the state most of its members share (opaque, one
  translucent opacity, or ghost). A system-wide opacity, X-ray or a preset therefore stays at a
  handful of draws.

### Why not the others

| Option                        | Look                                                                                                               | Cost                                                                                                |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------- |
| Plain sorting (three default) | Inner faces of each muscle show through; muscles pop as their sort order flips while rotating                      | Cheapest                                                                                            |
| **(a) + (b), chosen**         | Clean single translucent surface per layer, stable while rotating; outer layers still blend over inner ones        | Translucent geometry drawn twice (depth + colour); +1 draw per translucent batch or layer           |
| (c) WBOIT                     | Every surface contributes, so it looks muddy and washed out with many overlapping muscles; colours are approximate | Extra float render targets and a composite pass; doesn't fit our postprocessing and MSAA chain well |

**The trade-off:** within one system only the front-most translucent surface is visible. Deeper
muscles behind a translucent superficial muscle aren't seen; the next layer (bone) is. To see
deep muscles, hide the superficial ones (tree) or use X-ray with a selection. For anatomy this is
the clearer image, and it was chosen for being the smoothest.

## X-ray

Every shown structure outside the **core systems** fades to 20 % and isn't pickable (threshold
25 %, FR-SEL-01). The core is the selection's systems, or with no selection the innermost shown
system. Selected structures stay as they are. It is a pure rule in `resolveVisibility`
(unit-tested), toggled with `X` or the toolbar, and kept in the link (`xr=1`).

## Opacity and presets

- **Opacity:** a slider per shown system (5 % steps). Per node: the "⋯" menu on a tree row
  (mouse) and the same slider in the info panel (keyboard), with reset to inherit.
- **Presets** are data in `species.yaml`. Applying one sets the listed systems, hides the others,
  restores default-hidden nodes, exits isolation and never moves the camera. The content build
  rejects unknown systems.

## Measurements (M4, DPR 2)

| Scene (skeleton + muscles) | Draw calls | True cost p95 (High) | Low    |
| -------------------------- | ---------- | -------------------- | ------ |
| Opaque                     | 21         | 8.3 ms               | —      |
| Muscles at 45 %            | 36         | —                    | 5.5 ms |
| X-ray (muscles 20 %)       | 36         | 9.7 ms               | —      |

## Known limits

- **Low tier:** faint streaks where two muscles' surfaces touch. There's no MSAA on Low, and two
  coincident surfaces from different muscles can both pass.
- **Linear blending:** blending is in linear light, which is physically right, so a 35–45 %
  muscle over bright bone gives a fairly light tint. The preset uses 45 %.
