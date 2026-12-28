# ADR 0042: Owner review 9: display-only fixes, framing, selection history

- **Status:** Accepted (owner review 9, 2026-12-26)
- **Date:** 2026-12-26

## Context

Owner review 9 listed visible flaws (the slit in front of each ear, the inner eye corners, the
zonular fibres, the coccyx, the knee, faceted discs, frayed rib outlines, yellow specks in the
brainstem), framing problems in cuts and the exploded view, label lines, and asked for the TA2-free
build to become the default (ADR 0041) and for the missing Phase 4 items that need no decision.

## Decisions

### Skin holes and the zonular fibres (display only; species data)

- **`skinCover`** (species): while the skin and both auricles are drawn fully opaque and no cut,
  exploded view or X-ray is on, structures of the head and neck regions (ADR 0040) are not drawn,
  nor anything whose box reaches into the head and neck structures' box (e.g. the vagus nerve, main
  region thorax). Kept: the eyeball parts (cornea, sclera, iris, lens, chambers, segments, vitreous,
  retina, zonular fibres). The selection, the hovered structure and isolated structures are always
  drawn. So the holes show the skin's own inside (dark). Found with `perf/holes.spec.ts` (what a
  grid of rays meets first besides the skin): parotid gland, masseter, temporal bone, superficial
  temporal vessels, facial nerve and others through the ear slits; medial rectus, Lockwood's
  ligament, lacrimal parts, nasal mucosa and the vagus nerve through the inner eye corners.
- **`displayHidden`** (species): the zonular fibres are not drawn while that eye's iris and sclera
  are drawn fully opaque and no cut is on; drawn when either is hidden or see-through, in a cut, or
  when the fibres are selected, searched (hovered) or isolated. The gap between iris and sclera
  still reads as a plain dark ring (no ciliary body in the source, ADR 0026).
- Both are validated (`unknown-skin-cover`, `unknown-display-hidden`).

### Joint parts and shading

- **Sacrococcygeal symphysis** imported from Z-Anatomy's joints (licence as ADR 0039). Measured in
  the source: the sacrum–coccyx gap is 4.8 mm; the symphysis (21.5 × 10.7 × 5.4 mm) touches both
  bones (0.0 mm). No TA2 term matched its Z-Anatomy name, so it has no Latin name.
- **Patellar ligament:** not in the source as a ligament. Z-Anatomy has only its two attachment
  areas (on the patella and the tibia, collection "2: Muscular insertions"). Nothing imported.
- **Discs:** the source surfaces are crumpled (10 % of edges fold by 31–47°; femur 22°). Pipeline
  rule `smoothNormals` (12 passes, normals only, surface unchanged): the normal angle between
  neighbours, 90th percentile, 47° → 15°. The jagged rim where a disc meets the bone is geometry
  and stays.
- **Menisci** move with the tibia only in the exploded view (follow rule `bones`), so they no
  longer sit halfway to the femur next to the patella.

### Cross-section

- Outline segments within 1.2 mm of a higher-ranked fill's outline are left out (a muscle wrapped
  around a rib crossed the rib's edge back and forth: a dashed, frayed edge).
- **`capMinPx`** (preset): a structure whose largest cut piece is smaller than this on screen gets
  no fill and no outline. Nerve: 8 px. The specks in the brainstem were the vagus and hypoglossal
  nerves' rootlets, whose source paths reach into the medulla; most are now gone, larger ones stay.
- **Framing:** the cut is framed clear of the cut panel (left on desktop, below on phones) and the
  toolbar; along the body (sagittal, coronal) the whole body's outline on the plane; across it
  (transverse) the cut face itself, from the outline pass, centred in the free space. A **Frame**
  button reframes after moving the plane. The drag handle keeps clear of the panel.

### Exploded view

- Framing fits every part's box corners in perspective (`fitPoints`), not the parts' combined box,
  and leaves out faded parts (outside a selection; the skin layer), so a selection fills the space.
- A part hidden only by the exploded view's own fading (a spanning disc on the whole body) still
  counts as shown when the scope changes, so it follows its bones and fades with the rest.

### Labels

- A leader line starts at the label edge nearest its anchor (left/right edge beside it, top/bottom
  edge above or below it). Free spots are ranked by line length plus a cost for the share of the
  line over anatomy; reach a quarter of the screen height (was a third).

### Selection

- **History** (FR-REL-03): Alt+← / Alt+→ go back and forward through earlier selections (100 kept).
- **Multi-select** (FR-SEL-06): Ctrl/⌘+click adds or removes a structure; isolate, hide and focus
  act on all of them (they already took a list).
- **Parent** (FR-SEL-12): Alt+click selects the structure's parent group once.

### TA2 (ADR 0041 revised)

- The build without TA2 codes and with our own order is the only build. The importers no longer
  write TA2 codes or orders from TA2 numbers; the config gives TA2's Latin terms directly instead
  of TA2 codes (discs, C7, toe phalanges). The content build fails if a structure carries a TA2
  code (`ta2-code-in-content`). Names (English and Latin) and the TA2 citation stay.

## Consequences

- With the skin opaque (all systems, front view) the scene draws 2.77 M triangles in 63 calls
  instead of 4.97 M in 80.

## Frame time

Uncapped (vsync off), all 11 systems, 1440×900 at DPR 2, High tier, scripted orbit, cases
interleaved, 3 rounds, median of the runs (review 8 in brackets):

| Case                | Frame median   | Frame p95      | Triangles | Draw calls |
| ------------------- | -------------- | -------------- | --------- | ---------- |
| Cut off             | 6.3 ms (7.6)   | 7.8 ms (9.1)   | 2.77 M    | 63         |
| Transverse cut on   | 11.0 ms (11.2) | 13.3 ms (13.4) | 7.42 M    | 335        |
| Plane moving        | 8.9 ms (8.3)   | 11.3 ms (10.9) | 4.97 M    | 79         |
| Exploded 0 %        | 6.9 ms (7.8)   | 8.6 ms (9.5)   | 2.77 M    | 63         |
| Exploded 100 %      | 8.8 ms (8.2)   | 11.2 ms (10.0) | 3.98 M    | 76         |
| Exploded, animating | 7.6 ms (8.2)   | 13.0 ms (11.8) | 3.98 M    | 76         |

- Cut off and exploded 0 % are faster because the head and neck behind the opaque skin are not
  drawn. Exploded 100 % and animating are slower although they draw fewer triangles; animating
  p95 per run 13.0, 14.1, 12.8 ms. The measurement sweeps 0–100 % continuously, so it also
  crosses 0 % (where the skin cover switches on and off) several times a second. Not investigated
  further; every case stays under the 18 ms p95 budget.
- With vsync (1 round): p95 17.6–18.4 ms (review 8: 17.0–17.4). Three cases are 0.3–0.4 ms over
  the 18 ms line; this measure is known to be noisy on this machine (17.1–18.7 ms for the same
  build in earlier reviews) and the uncapped cost is at most 13.3 ms. No budget changed.
- Tests: `displayHidden` unit tests and an e2e (opaque, see-through, cut, selected); outline
  `PlaneRegion.near`; `smoothNormalsWithin`; `fitPoints`; `leaderEnd`; selection history and
  toggle; an e2e for history, Alt+click and Ctrl/⌘+click; TA2 code check.
