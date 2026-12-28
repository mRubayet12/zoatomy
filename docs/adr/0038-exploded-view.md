# ADR 0038: Exploded view (FR-EXP-08)

- **Status:** Accepted (plan written before building, owner review 7, 2026-12-25)
- **Date:** 2026-12-25

## Scope (owner)

A 0–100 % slider, animated and fully reversible, with reset and a keyboard shortcut; the whole body
or only the selected group; left and right symmetric; groups separate first, then their parts;
vertebrae spread along the spine and skull bones outward from the skull's centre; labels, clicking,
hover, the outline and focus follow the moved parts; works on phones; decide how it combines with
cross-sections.

## Plan

### Offsets from the hierarchy (no per-structure data needed)

- For the scope's root (each shown system's root for the whole body, or the selected group), every
  child moves away from its parent's centre: offset = (child centre − parent centre) × weight. A
  structure's total offset is the sum along its chain of groups below the root.
- **Groups first, then parts:** each level of the chain has its own ramp over the slider. Level 0
  (the root's children) moves over 0–40 %, level 1 over 20–60 %, level 2 over 40–80 %, deeper over
  60–100 % (eased). So at a low setting the big groups part; their parts follow.
- **Centres** are the rest bounding boxes of each group's shown structures, so hidden parts don't
  pull a group's centre.
- **Vertebrae and skull:** the radial rule gives both: the vertebrae's centres differ from the
  column's centre mostly along the spine, so they spread along it; the cranial bones move outward
  from the cranium's centre.
- **Symmetry:** a right structure takes the mirror image (across the species' left axis) of its
  left partner's offset, so both sides move exactly alike even where the model isn't perfectly
  symmetric.
- Pure function (`lib/explode.ts`), unit-tested.

### Display, picking and the rest follow

- One place sets structure matrices: the controller that already scales tiny structures to a
  minimum screen size now also applies the explode translation (world-space translation, then the
  scale about the moved centre). Batched instances get the new matrix (`refreshMatrix`).
- The registry keeps each structure's rest bounds and exposes the displayed (moved) bounds, so
  labels, focus, the outline and picking (which raycast the moved meshes) follow. Labels lay out
  again when the animation settles.
- **Animation:** the shown amount eases toward the slider's value (about 600 ms for the full range;
  instant with reduced motion). Reset returns to 0 %.

### Cross-sections: one at a time

- Both at once would cut moved parts at a plane that no longer passes through the body as a whole,
  and the stencil fill would need its proxies moved every frame. Turning the exploded view on turns
  the cross-section off, and the other way round; both panels say so.

### Controls

- Toolbar button and `E` (phones: the "More" menu); a panel with the slider (keyboard: arrows),
  scope (whole body / selection), reset.

### Expected cost

- Offsets for about 2,400 structures per animation frame (a few ms of CPU while animating, nothing
  when still); no extra draw calls.

## Result (2026-12-25)

- Built as planned, with three choices made while building:
  - **Spread:** at 100 % each level moves 0.6 × its distance from its group's centre (1.0 sent the
    skull and feet off a full-body screen).
  - **Pair groups skipped:** the left/right pair groups (e.g. "Femur" over its two sides) sit on the
    midline, so they are skipped and each side moves from its real parent group's centre.
  - **One structure selected:** it explodes the species' label group it belongs to, on its own side
    (a hand bone: the bones of that hand; the source has no hand group). A selected group explodes
    itself.
- The floor shadow hides while exploded (the parts leave the floor), as during a cross-section.
- Not in the URL yet (a shared link opens unexploded).
- **Frame time,** uncapped (vsync off), all 11 systems, 1440×900 at DPR 2, High tier, scripted
  orbit, cases interleaved, 3 rounds, median of the runs (`?exanim=full` / `?exanim=1`,
  measurement only):

  | Case                    | Frame median | Frame p95 | Triangles | Draw calls |
  | ----------------------- | ------------ | --------- | --------- | ---------- |
  | 0 %                     | 7.5 ms       | 9.2 ms    | 4.96 M    | 80         |
  | 100 %                   | 7.7 ms       | 9.5 ms    | 4.93 M    | 80         |
  | Animating (every frame) | 7.7 ms       | 9.4 ms    | 4.93 M    | 80         |
  - With vsync (1 round): p95 17.8–18.3 ms (60 fps; the 18.3 is one run's timestamp jitter).
  - No budget changed.

- **Tests:** unit tests for the offsets (zero at 0 %, vertebrae spread along the spine, exact mirror
  symmetry, groups before parts); e2e for `E`, picking following the moved parts, reset back to
  rest, one tool at a time, and the phone menu.
