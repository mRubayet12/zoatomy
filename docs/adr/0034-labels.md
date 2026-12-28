# ADR 0034: Labels with leader lines (FR-EXP-06)

- **Status:** Accepted (plan written before building, owner request 2026-12-24)
- **Date:** 2026-12-24

## Requirements (owner, 2026-12-24)

- Off by default; one clear on/off button and a keyboard shortcut.
- Only visible structures, most important first, a limit on how many show at once; more appear as
  the user zooms in.
- Labels never overlap each other, never cover the selected structure, and don't jump around while
  rotating.
- Clicking a label selects its structure. Labels follow hide, isolate and system visibility.
- Readable on phones; usable with a keyboard and a screen reader.
- English first, with an option for Latin names.

## Plan

- **HTML labels, not in-scene text.** A DOM layer over the canvas: real buttons (focusable,
  clickable, read by screen readers), crisp text at any size, and leader lines in one SVG.
  troika/drei `Text` would need its own picking and accessibility.
- **Layers (CLAUDE.md §4.3):**
  - the engine (`engine/labels/LabelEngine.tsx`) chooses and places labels and projects anchors;
  - a store (`state/labelsStore.ts`) holds the on/off and Latin switches, the placed labels and
    their screen positions;
  - the UI (`features/labels/LabelOverlay.tsx`) draws them. Positions reach the DOM through a
    transient store subscription, so React doesn't re-render while the camera moves.
- **Which structures (only when the camera has been still for 200 ms, or visibility, selection or a
  switch changed):**
  1. candidates: registered structures that are visible and pickable (not hidden, not ghosts, not
     below the pick opacity), with a name;
  2. importance: on-screen radius in pixels; the selection's own structures come first. Below a
     minimum on-screen radius (12 px desktop, 16 px phone) a structure gets no label, so zooming in
     brings more labels;
  3. visibility and anchor: one ray from the camera toward the structure's centre. If the first
     surface hit belongs to the structure, that point is its anchor (a visible point on its
     surface); otherwise the structure is hidden behind something and gets no label;
  4. placement: greedy, most important first, over six slots around the anchor (up-right, up-left,
     down-right, down-left, right, left). A slot is refused if it overlaps a placed label, leaves
     the viewport, or overlaps the selection's on-screen rectangle. The text width is measured with
     a canvas.
  5. limit: 24 labels on desktop, 14 on tablets, 8 on phones (CLAUDE.md: at most 40).
- **No jumping:** while the camera moves, the set of labels and each label's slot stay fixed and only
  follow their anchors (a label whose anchor leaves the screen is hidden). The next layout prefers
  labels already shown and their previous slots (hysteresis).
- **Clicking** selects the structure, like clicking it in 3D (the tree reveals it; the info panel
  opens).
- **Switches:**
  - toolbar button (tag icon, pressed state), key `L`; on phones, an item in the "More" menu;
  - Latin names: `Shift+L`, also a menu item. Latin is used where a structure has a Latin name;
  - in the shareable URL: `lb=1` (labels) and `la=1` (Latin).
- **Phones:** larger text (13 px), 32 px tall tap targets, at most 8 labels.
- **Accessibility:** the layer is a labelled list of buttons ("Labels"); each button's name is the
  structure's name. Tab order follows importance. Labels are not announced as they change (that
  would be noisy); the selection announcement already exists.
- **Cost:** layout runs only when the view settles (at most 60 rays, three-mesh-bvh, first hit
  only). Per moving frame: projecting at most 24 points. Measured with the uncapped method
  (vsync off, 1440×900 at DPR 2, High tier, scripted orbit, 3 runs, median), labels off and on.

## Alternatives

- **Labels on every visible structure with collision culling every frame:** jumps while rotating.
- **Occlusion via the depth buffer:** needs a GPU readback per frame.

## Result (2026-12-24)

- **Built as planned.** One addition: an anchor inside the selection's rectangle may also take a
  place just left or right of that rectangle (stepping up and down), with a longer leader line, so
  the parts of a selected group get labels without covering it. Labels also keep clear of the
  toolbar (bottom 76 px on desktop; top 64 px and the open info sheet on phones).
- **Frame time,** uncapped (vsync off), skeleton scene, 1440×900 at DPR 2, High tier, scripted
  orbit, 3 runs, median of the p95s:

  | Labels | Frame median | Frame p95 | CPU median | GPU timer median |
  | ------ | ------------ | --------- | ---------- | ---------------- |
  | Off    | 4.8 ms       | 5.7 ms    | 4.7 ms     | 8.2 ms           |
  | On     | 4.9 ms       | 5.8 ms    | 4.1 ms     | 8.4 ms           |
  - The first version gave each label a backdrop blur: p95 jumped to 47–71 ms (the compositor
    re-blurred every moving label over the canvas). The labels are 86 % opaque without it; the blur
    was removed.

- **Lymphatic alone** (faint skeleton + minimum node size), same method: p95 5.6 ms.
- **Tests:** unit tests for the layout (no overlaps, limit, insets, selection kept clear, previous
  slot kept) and URL fields; e2e for the switch, click to select, hide, isolate, Latin and phones.

## Revision (owner review 6, 2026-12-24)

- **Columns beside the body:** when the visible body's outline leaves room on screen (full-body
  views), every label goes in a column just outside the outline, on its structure's side, stacked
  in the order of its anchor's height. If a column overflows, the least important labels are left
  out. Zoomed in (outline wider than 70 % of the view), labels go around their anchors but stay on
  the structure's half of the screen (outward first, inward when the edge leaves no room).
- **Lines:** in both modes a leader line never crosses another line or passes behind another
  label; a placement that would is refused (columns: the less important label is dropped).
- **Visibility:** rays toward nine of the structure's own vertices (nearest its centre first). It
  needs three hits on itself to count as visible, and the line ends on its first such hit. The old
  single ray toward the centre let the third cervical vertebra through a gap behind the jaw, and
  missed the mandible (its centre ray hit the teeth).
- **Groups first when zoomed out:** `labelGroups` in the species data: the cranium, teeth, vertebral
  column, thoracic skeleton, pelvic girdle, bones of foot, and "Bones of hand" (TA2; the
  catalog has no hand group). A group small on screen (under 130 px across, 90 px on phones) is one
  label; closer in, its parts are labelled. A group with midline parts is one label; a fully
  paired group is labelled per side.
- **Latin:** TA2 names wherever TA2 has them. The importers now map a name found only in one of
  Z-Anatomy's expansion rows ("906*12 Upper lateral incisor") to that row's official TA2 entry
  (906 Incisor tooth, _Dens incisivus_). Skeletal names with TA2 codes went from 231 to 387 of 417.
  Sides are marked (R) and (L). Some names fall back to TA2's generic term (e.g. _Vertebra
  cervicalis_ for an individual cervical vertebra).
- **Dots and lines:** white dots with a dark rim, and a dark line under each light line, so both
  show on pale bone.
- **Tests:** unit tests for same-side columns, no crossings or lines behind labels, fewer labels
  without room, and inward slots at the edge; e2e for the same, plus "Vertebra C3" not labelled
  behind the jaw and the mandible labelled.

## Revision (owner review 7, 2026-12-25)

- **Off the anatomy:** the engine marks the screen cells covered by visible structures (sampled
  vertices, one cell around each, 8 px cells). With at least 35 % of the screen free (a whole-body
  view), a label goes only where it covers no anatomy, at the nearest free spot beside its
  structure (searching outward at its height and a few rows above and below), or is left out.
  Zoomed in, placement is as before. Leader lines also keep 7 px clear of other labels' dots.
- **Spread:** candidates are taken in turn from four bands down the body (each band most important
  first), so the upper body gets labels. Phones keep groups as one label until they are 220 px
  across on screen (desktop 130 px).
- **Pairs:** left and right are labelled together or not at all when both are in view; a label
  whose partner can't be placed is dropped and the layout runs again.
- **Teeth:** one label (new label-group option `bothSides`).
- **Latin vertebrae:** C7 is _Vertebra prominens_ (TA2); where TA2 has only a generic term the
  level is added, e.g. _Vertebra cervicalis (C4)_, _Vertebra lumbalis (L1)_.
- **Box width:** measured with the UI's font ("Inter Variable"; the old measurement used a fallback
  font) plus the 8 px padding on each side, text centred; re-laid out when the font loads.
- Anchors must be on screen.

## Revision: owner review 8 (2026-12-26)

- **Chosen by how much is on screen:** a structure's importance is its size on screen times the
  share of its sampled points that are on screen, and the ray samples (and so the anchor) come
  from its on-screen part. The zoomed phone view of the knees now labels the tibia, which runs off
  the bottom of the screen and lost before to smaller bones fully in view.
- **Phones, whole body:** up to 12 labels (was 8); every group label gets its turn before single
  structures; a pair's two sides are tried one after the other (one hand placed and the other not
  meant neither); names longer than 120 px wrap before "(left)"/"(right)" (same words, two lines);
  free spots are taken nearest first, also straight above or below the anchor (under a hand), within
  a third of the screen. Result on a 390 × 844 phone: Cranium, Teeth, Thoracic skeleton, Vertebral
  column, Bones of hand (both), Bones of foot (both), femurs, tibias. **Arms and the pelvis (hip
  bones) find no room** at that size and are left out (both or neither).
- **Dots:** leader lines keep 10 px (was 7) from other labels' dots; when no line from a label's
  first anchor is clear, its other visible points are tried. The vertebral column's line no longer
  runs past the thoracic skeleton's dot.
- **Fix:** a lone side of a pair could slip through when the pair rounds ran out; a final filter
  keeps pairs both-or-neither.

## Revised in owner review 10 (2026-12-26)

- Labels: free spots are ranked across every visible point of a structure, an important label left out gets a second try placed first, and a line across the screen's middle costs more (ADR 0043).
