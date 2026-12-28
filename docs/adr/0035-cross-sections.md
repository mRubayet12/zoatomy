# ADR 0035: Cross-sections with solid cut faces (FR-EXP-07), one plane first

- **Status:** Accepted (plan written before building, owner request 2026-12-24)
- **Date:** 2026-12-24

## Scope (owner, 2026-12-24)

- One plane: sagittal, coronal and transverse presets, a slider, a drag handle, flip direction,
  reset.
- Cut faces look solid, in each structure's own colour. A mesh that can't be filled cleanly uses the
  spec's fallback (CLAUDE.md §6.7) and is listed; no mesh is altered to close it.
- Cut only some systems (e.g. muscles cut, skeleton whole).
- Clicking, hover, labels and the outline ignore the parts that are cut away.
- Phones and keyboard.
- Not yet: the second and third planes, the exploded view.

## Plan

### Clipping

- three.js clipping planes (`renderer.localClippingEnabled`), set per material. Materials are
  shared per preset and state (§6.4), so a "cut" flag joins the material key: a structure in a cut
  system draws with the clipped variant of its preset, one in an uncut system with the plain one.
- Batches (ADR 0009): the batch key includes the cut flag, so cut and uncut members never share a
  batch.

### How cut faces are filled: stencil caps per colour

- The standard stencil method (CLAUDE.md §6.7), grouped by preset (one colour per group) instead
  of per mesh:
  1. the group's clipped meshes that cross the plane draw both faces once, with no colour and no
     depth, inverting the stencil at each surface (built as two passes, +1 back and −1 front,
     then halved to one: see the result below);
  2. a quad on the plane, in the preset's cap colour, draws where the stencil is not 0, depth-tested
     against the scene, and resets the stencil.
- Only meshes whose bounding sphere crosses the plane take part, so the extra cost scales with what
  is cut, not with the whole scene.
- Overlapping closed meshes of the same colour give wrong parity where they overlap. Contacts
  between muscles are shallow, so this shows as thin seams at most; to be checked in screenshots.
- **Fallback (§6.7), for meshes that are not closed:** their back faces draw in the flat cap colour.
  An open sheet then looks like a thin solid edge instead of a hole into its inside.

### Meshes that aren't watertight

- Counted at build time: open edges after welding coincident vertices (10 µm). Each node's glTF
  extras carry `closed`. **274 of 2,609 shipped meshes (10.5 %) are not closed.** They use the
  fallback; none is altered.
  - HuBMAP urinary organs: 80 of 81 (open shells);
  - nervous, central (spinal cord tracts and horns): 32 of 34; brain: 14 of 283;
  - muscular: 75 (fasciae, septa, thin muscle sheets such as the intercostals);
  - five lung lobes; the heart's chambers (5 of 28); liver segments, duodenum, jejunum and ileum;
  - skeletal: both humeri, the frontal and ethmoid bones, eight costal and nasal cartilages;
  - the skin and the two hair meshes; the sclerae; the pituitary lobes; 6 HuBMAP prostate parts.
  - The live list for the current cut: `window.__zoatomyCut.open`.

### Nested structures (bone inside muscle)

- Every crossing mesh writes its own stencil parity within its colour group, and each group's cap
  is depth-tested against everything already drawn. A bone cut inside a cut muscle shows its own
  bone-coloured cap within the muscle's cap. Uncut systems (the skeleton left whole) draw normally
  and show through the opening.

### Interaction

- **Picking, hover, labels:** a ray hit on the cut-away side of the plane, on a structure of a cut
  system, is skipped and the next hit is taken (all hits along the ray when a cut is active).
- **Outline:** the outline's mask material gets the same plane while the selection is in a cut
  system.
- **Controls:** a "Cut" toolbar button (phones: in the "More" menu) opens a small panel: preset
  (sagittal, coronal, transverse), a position slider, flip, reset, and which systems are cut. A
  drag handle on the plane in the viewport moves it along its normal. Keyboard: `C` toggles the cut,
  and the slider takes the arrow keys.
- **URL:** `cut=<axis>:<position>[:flip][:systems]`, so a view with a cut can be shared.

### Expected cost

- Clipping in the shaders: next to nothing.
- Caps: the crossing meshes drawn twice more without colour, plus one quad per colour. With all
  systems on, a transverse cut crosses a few hundred meshes; expected about +1–3 ms GPU at
  1440×900 @2×. Measured with the uncapped method (off, on, while dragging), below.

## Result (2026-12-24)

- **Built as planned,** with one change: the stencil pass draws both faces once with INVERT
  instead of back +1 / front −1. The parity is the same, and it halves the extra draws (595 → 375
  calls with all systems on).
- **Controls:** the scissors button and `C` turn the cut on and open the panel (phones: "More" →
  "Cross-section"). Panel: sagittal, coronal or transverse; position slider; flip; reset; which shown
  systems are cut (cut all, or e.g. everything but the skeleton). The drag handle sits at the
  plane's centre on screen, takes mouse, pen and touch before the camera does, and is a keyboard
  slider (arrows, Shift for larger steps, Home/End). URL: `cut=transverse:0.62:f:muscular.skeletal`.
- **Ignored when cut away:** picking, hover and label rays skip hits on the cut-away side of a cut
  structure (`firstVisibleHit`); the outline's mask and depth materials take the plane while the
  selection is cut.
- **Frame time,** uncapped (vsync off), all 11 systems, 1440×900 at DPR 2, High tier, scripted
  orbit, 3 runs, median of the p95s:

  | Case                                   | Frame median | Frame p95 | Triangles | Draw calls |
  | -------------------------------------- | ------------ | --------- | --------- | ---------- |
  | Cut off                                | 7.5 ms       | 8.9 ms    | 4.9 M     | 79         |
  | Transverse cut on                      | 11.5 ms      | 14.4 ms   | 7.4 M     | 375        |
  | Plane moving every frame (as dragging) | 12.3 ms      | 15.6 ms   | 7.4 M     | 317        |
  - With vsync: p95 17.2–17.4 ms in all three cases (60 fps held).
  - "While dragging" is measured with the plane sweeping every frame (`?cutanim=1`, measurement
    only): a mouse drag renders only per input event, so its frame interval measures the input, not
    the renderer (a first attempt showed 24 ms that way, with CPU 3.7 ms per frame).
  - Within the desktop budget (p95 ≤ 18 ms) on the owner's M4; the M1 Air has less headroom, which
    the real-device check before launch will show. No budget changed.

- **Limitations:**
  - Caps are flat in each preset's cap colour; overlapping closed meshes of the same colour can show
    a seam where they overlap (not seen in the review shots).
  - The fallback (open meshes) shows their inside surface in the cap colour: an open organ looks
    hollow-but-coloured, the skin a thin ring.
- **Tests:** unit tests for the plane, systems rule and URL form, and batch keys; e2e for `C`, the
  panel, the keyboard handle, cut-away parts not clickable, and the phone menu.

## Revision: cut quality (owner review 7, 2026-12-25)

- **Open meshes closed for the fill only** (`engine/clipping/closure.ts`), computed once per
  structure when it is first cut, on the geometry actually drawn: all of a structure's meshes are
  combined (a muscle and its tendon part share a seam, so they fill as one, in its first preset's
  colour); boundary vertices within 1 mm are merged (seams, hairline cracks); every remaining hole
  up to 25 mm across is closed with a fan from its centre (holes are walked edge by edge, so two
  holes touching at a vertex split; an edge shared by three faces counts as open). The result is a
  separate stencil-only geometry; the drawn mesh is not changed. Of the 213 open structures visible
  with all systems on, **197 now fill solid and 16 keep the flat fallback** (holes over 25 mm: the
  HuBMAP hilum and renal columns, fasciae and other open sheets; live list
  `window.__zoatomyCut.open`, details `closedForFill`). Humeri: one 2 mm hole each, welded. Lungs:
  1–4 holes of 6–21 mm where the airways enter, fanned. Kidneys: capsule and cortex cracks welded,
  pyramids and papillae fanned.
- **Specks:** cut-away geometry and the stencil miscounted at single partly covered pixels at
  silhouettes, because three.js clips with `discard` on a position interpolated at the pixel centre,
  which MSAA extrapolates beyond the triangle. Clipping now uses `centroid` interpolation
  (`centroidClipping.ts`). Isolated bright pixels on the background: thigh close-up 4 → 0,
  sagittal 49 → 16, coronal 363 → 141 (the rest are highlights in the hair, not specks).
- **Outlines on the cut face** (`contours.ts`): where each structure's surface meets the plane, a
  1.25 px anti-aliased line at 62 % of its fill colour, found with the picking BVHs. They separate
  neighbouring muscles and cover the fill's stair-stepped edge (the stencil fill gets no MSAA here).
  Hidden while the plane moves, recomputed 120 ms after it stops.
- **Fill order** by a new preset field `capPriority` (skin −3, fasciae and serous membranes −2,
  muscle 0, organs 1, bone, cartilage and eye parts 2, vessels, nerves, airways and lymph nodes 3):
  where meshes overlap on the cut (a vessel inside a muscle's mesh), the inner or thinner one stays
  on top.
- **Drag handle** beside the cut (right of the model's box on the plane, left when there's no room),
  level with the plane's centre.
- **Framing:** turning the cut on or choosing a direction frames the cut face from the cut-away side
  (tilted 35° for transverse, 20° otherwise), above the panel on phones (new camera command `fit`).
  Not on a deep link (the URL's camera wins).
- **Phone panel:** collapsible to its first two rows; "Scroll for more" when the systems list is cut
  off; a note that the source models have no subcutaneous fat and no marrow cavities (checked: each
  long-bone shaft is crossed by exactly two surfaces; the skin is a 3 mm sheet with nothing under
  it but muscle).
- **Floor shadow hidden** during a cut (its far edge showed behind the legs).
- **Outline of a selection** follows the cut also when the selection and the cut come from the URL
  (the clip plane is applied to each new outline instance).

## Revision: speed while dragging (owner review 7, 2026-12-25)

- **What cost the most** (CPU profile of the plane moving every frame, `perf/cut-profile.spec.ts`):
  per-draw work for the ~300 stencil proxy draws (matrix and uniform uploads, draw calls, about a
  third of the frame), plus the model's bounding box recomputed every frame (now cached). An
  attribution run (`?capfill=0`, `?contours=0`, measurement only) put the stencil fill at about
  +3.4 ms median / +4.6 ms p95 and the outlines at about +1 ms.
- **Drag mode:** while the plane is dragged, the stencil proxies, fill quads and outlines are
  hidden; the cut materials turn double-sided and paint their back faces flat in the fill colour,
  so the opening still reads as solid, with no extra draw calls. When the drag stops, the stencil
  fill and outlines come back (outlines 120 ms later). The double-sided programs are compiled in
  idle time when the cut first turns on, so the first drag doesn't stall. `?cutanim=1` now sets the
  drag flag, as a drag does.
- **Thin sheets** (new preset field `capSheet`: skin, fasciae, pleura, meninges, synovial sheaths)
  draw their cut rim with their own back faces instead of the stencil fill, which covered most of
  the screen for them.
- **Frame time,** uncapped (vsync off), all 11 systems, 1440×900 at DPR 2, High tier, scripted
  orbit, cases interleaved, 3 rounds, median of the runs (same method as above):

  | Case                     | Frame median | Frame p95 | Triangles | Draw calls |
  | ------------------------ | ------------ | --------- | --------- | ---------- |
  | Cut off                  | 7.8 ms       | 9.4 ms    | 4.96 M    | 80         |
  | Transverse cut on        | 11.2 ms      | 14.3 ms   | 7.50 M    | 378        |
  | Plane moving every frame | 8.6 ms       | 11.1 ms   | 4.96 M    | 79         |
  - Before: moving 12.3 / 15.6 ms (first measurement) and 10.4 / 16.2 ms (this session, before
    the change). Target ≤ 12 ms p95 met.
  - With vsync: p95 17.4–17.6 ms in all three cases (60 fps held).
  - An earlier batch in this session ran while another Chrome window was decoding video: every case
    1.5–3 ms slower (cut off 9.4 / 12.6, moving 10.1 / 13.0 ms), the same relative picture.
  - No budget changed.

## Revision: owner review 8 (2026-12-26)

- **Left out of cuts** (species `cutLeaveOut`, with reasons): Z-Anatomy's straight and occipital
  sinuses, 2 mm tubes on the midline whose source paths run through the brainstem's space (the
  straight sinus from near the dorsum sellae back through the midbrain and pons; the occipital
  sinus through the medulla to the front edge of the foramen magnum). Both stop about 44 mm in
  front of the point where the model's own transverse sinuses meet (measured against Z-Anatomy's
  occipital bone, so not our brain placement). The vessels-over-brain fill order of review 7 made
  them visible as a blue line across the brainstem. Hidden while a cut is on; notes say why;
  nothing moved.
- **Sagittal start off the midline:** at the exact midline the plane runs inside the falx cerebri
  (±3 mm) between the hemispheres, so the cut showed the falx's pale sheet instead of the brain
  (confirmed by hiding the falx). Sagittal now starts at 50.5 % (3.4 mm toward the left with all
  systems shown); the slider moves in 0.5 % steps and a "Midline" button goes to 50 %.
- **Outlines only where their own fill is on top:** a segment is dropped when the region of a cap
  group drawn above its own covers its midpoint (the same parity the stencil uses). The red box
  behind the nose was the nasopharynx's outline (a closed source surface reaching into the vomer's
  space) and the zigzag on the nasal septum the nasal mucosa's outline, both under bone or
  cartilage fill; the frayed rib edges were short outline pieces of muscles lying almost in the
  plane, over the rib fill (with outlines off the rib edges are clean). Full-body cuts hide
  4,300–6,700 segments.
- **Outlines by distance:** full width and strength up to 0.8 m from the camera's target, then
  thinner (down to half) and fainter (down to 45 %); connected outline pieces smaller than 8 px on
  screen are left out (re-checked per 25 % zoom step).
- **Outline work in slices:** finding and filtering outlines takes 27–284 ms for a cut (meshes
  whose picking tree isn't built are scanned in full); it now runs in 8 ms slices (one structure at
  a time), so no long task; outlines appear 0.1–0.5 s after the plane stops.
- **Handle beside the body:** outside the kept part (clipped at the plane) of every shown
  structure's box: right, else left, else above or below, else at the screen's right edge (as in a
  close-up that fills the screen).
- **Frame time,** uncapped (vsync off), all 11 systems, 1440×900 at DPR 2, High tier, scripted
  orbit, cases interleaved, 3 rounds, median of the runs:

  | Case                     | Frame median | Frame p95 | Triangles | Draw calls |
  | ------------------------ | ------------ | --------- | --------- | ---------- |
  | Cut off                  | 7.6 ms       | 9.1 ms    | 4.97 M    | 80         |
  | Transverse cut on        | 11.2 ms      | 13.4 ms   | 7.44 M    | 378        |
  | Plane moving every frame | 8.3 ms       | 10.9 ms   | 4.97 M    | 79         |
  - Review 7: 7.8 / 9.4, 11.2 / 14.3, 8.6 / 11.1 ms. With vsync (1 round): p95 17.0–17.4 ms.
  - No budget changed.

## Revised in owner review 10 (2026-12-26)

- Coronal cuts keep the back half and are framed from the front (they kept the front half and were seen from behind); each direction's default viewing side is unit-tested (`cutViewDirection`, ADR 0043).
