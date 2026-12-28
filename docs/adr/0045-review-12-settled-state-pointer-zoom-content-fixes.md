# ADR 0045: Owner review 12: settled state for tests, zoom toward the pointer, content fixes

- **Status:** Accepted (owner review 12, 2026-12-27)
- **Date:** 2026-12-27

## Context

Owner review 12 approved the WebKit view cube, phone labels, the liver panel, the "Attachments"
heading and the sharing preview, and decided:

- Publishing is for later: nothing deployed or published, the repository stays private; no work on
  launch steps, the domain or the public source copy for now.
- **Code licence:** not decided. GPL-3.0 is not applied; the old MIT `LICENSE` file and every MIT
  claim for our code are removed.
- **Intrarenal vessels:** dropped, with a note on each kidney.
- **Descriptions:** all 56 approved, with five edits supported by the linked article.

## Decisions

### The intrarenal vessels

- Z-Anatomy's four intrarenal artery and vein objects are excluded at import (they run inside
  the CC BY-NC kidney model Z-Anatomy says it used as a reference). Search, tree, labels,
  relations and the containment checks no longer have them; an old link to one shows the "no
  longer exist" notice (e2e).
- The HuBMAP kidneys were fitted to those vessels (a shift under 1 cm). The shift the fit found
  is kept as a fixed value (`shift` in `sources/hubmap-hra.yaml`), so the kidneys stay where they
  were reviewed: the re-imported kidney file is byte-identical.
- Each kidney has a note: "The arteries and veins inside the kidney are not shown…"

### CI run #19 (`05d1cb7`): the cause and a clear app state for tests

- **Cause:** the fixture accessibility test checked five states (info panel, Help,
  attributions, cut panel, exploded panel, search) in one test, with a fixed 1.5 s wait. On CI's
  slow runner with two workers it ran past Playwright's 30 s test limit; the failure lines (194
  `press("e")`, 196 the wait) were where it was when time ran out. Reproduced here with CI's
  fixture-only build, the browser CPU throttled 10× (DevTools protocol) and six busy-loop
  processes: the test took up to 29.7 s. The `toHaveURL` failures and one view-cube failure came
  from tests acting before the first view had settled.
- **Labels:** the label wait could finish under software rendering: with the CPU throttled 6×
  the labels moved twice in about 4 s, then held still. They don't keep moving; the old helper
  just gave up silently after 20 s.
- **Fix:** the viewport exposes `data-settled` (`state/motionStore.ts`): true once the camera is
  still, the exploded view has finished, no label layout is pending and the post-processing has
  loaded, held for two animation frames. Tests wait for it instead of fixed times (all fixed
  waits replaced except the three that keep clicks from being a double-click). The long test is
  five tests. URL writes are debounced 300 ms but now happen at most 1 s after the first pending
  change (they could be put off indefinitely).
- **Checked:** the whole fixture suite 10 times in a row with the slowdown above, 2 workers, no
  retries: 360 of 360 passed (30 min).

### Zoom toward the pointer

- camera-controls' own "dolly to cursor" aims at a plane through the orbit point, and a trackpad
  pinch (Ctrl+wheel) only changes the zoom factor, toward the middle. Replaced by
  `engine/camera/usePointerZoom.ts` with the maths in `lib/zoomMath.ts` (unit-tested):
  - wheel and trackpad: the camera and its orbit point are scaled about the drawn surface point
    under the pointer (the picking path, so cuts, isolation and the exploded view count); that
    point stays exactly under the pointer. Smoothed over a few frames (instant with reduced
    motion). Safari's pinch (gesture events) is handled the same way;
  - two fingers: the point under their midpoint stays under it while they pinch and move (zoom
    and pan together); one finger still rotates;
  - the zoomed point becomes the orbit point without moving the view (camera-controls'
    `setOrbitPoint`, a focal offset), so rotating turns around it with no jump;
  - over empty space the anchor is at the orbit point's depth, kept inside the scene's bounding
    sphere; zooming out past the framing distance slides the view back to the whole body, all the
    way at the farthest limit;
  - limits: nearest 2.5 % of the scene radius from the point (about 2.4 cm for the body, inside
    the 1 cm near plane), farthest 12 radii;
  - keyboard `+`/`-`, views, Reset, Focus, framing and shared links first turn the focal offset
    into the same view with a plain pose, so they work as before (and `+`/`-` zoom to the middle).
- Tests: fixture (all three browsers; touch in Chromium through the DevTools protocol) and the
  human body: a finger bone and the eye, cross-section, exploded view and Focus, isolation over
  empty space, Reset view, shared link.

### Content and panel fixes

- **Serratus anterior:** the source has attachment areas on ribs 1–9 for the right muscle but none
  on the left second and ninth ribs (searched in the whole Blender file); the import lost
  nothing. Note on the left muscle.
- **Number order:** siblings in the tree and related structures in the info panel sort with
  ordinal words, numbers and spinal levels (C, T, L, S, Co) in order, the great toe first and the
  little toe fifth (the importer's own renaming of the first and fifth "finger of foot").
- **Notes** come after the description (all structures, desktop and phone).
- **Brackets:** brackets around a whole name are dropped ("(Accessory parotid gland) (left)" →
  "Accessory parotid gland (left)"), also in Latin; brackets inside names stay. Z-Anatomy doesn't
  say what they mean: its Readme is silent and its `TA2.csv` carries them in every language
  (e.g. row 2806).
- **Help:** two tabs at the top, "Controls" and "About" (the notice, the model, Attributions);
  the dialog is titled "Help".

### Descriptions

- Edits from the linked revisions only: sciatic nerve "of the foot"; spinal cord ends between L1
  and L2 in the conus medullaris, the nerves below form the cauda equina (article body); ductus
  deferens propels sperm during ejaculation (Function section); palatine tonsil's protective role
  as lymphoid tissue at the entrance to the upper respiratory and digestive tracts (Structure
  section); colon first (the longest part of the large intestine, its course and a main
  function), then its place in the large intestine (article body). The four sources' notes now
  say "lead section and body".
- All 55 Wikipedia revision links: each revision belongs to the named article (MediaWiki API),
  is dated 2026-12-26 as cited, and the page loads (HTTP 200).

## Tests

- Unit: 340 (20 + 62 + 86 + 172). End to end on the final code, one browser at a time: Chromium
  104 passed; Firefox 99 passed, 5 skipped (Chromium-only touch and similar). **WebKit not
  confirmed:** the Mac's screen was locked during the runs (`CGSSessionScreenIsLocked`), and then
  headless WebKit can't deliver any click, even on an empty test page with a single button; the
  same tests passed in WebKit with the screen unlocked earlier this round. To be re-run with the
  screen unlocked.
- While fixing the zoom tests: publishing the pose when the camera stops also fired at start-up,
  before the first view was framed, so the link briefly held the start-up camera (Firefox
  caught it); it now publishes then only once framed.

## Frame time

Uncapped (vsync off), all 11 systems, 1440×900 at DPR 2, High tier, scripted orbit, cases
interleaved, 3 rounds, median of the runs; macOS indexing idle (review 10 in brackets).

| Case                | Frame median   | Frame p95      |
| ------------------- | -------------- | -------------- |
| Cut off             | 6.2 ms (6.1)   | 7.6 ms (7.4)   |
| Transverse cut on   | 10.4 ms (10.2) | 11.9 ms (11.6) |
| Plane moving        | 8.0 ms (7.9)   | 9.8 ms (9.8)   |
| Exploded 0 %        | 6.2 ms (6.1)   | 8.1 ms (7.6)   |
| Exploded 100 %      | 7.3 ms (7.1)   | 9.1 ms (8.8)   |
| Exploded, animating | 6.6 ms (6.9)   | 9.3 ms (9.3)   |

- Back at review 10's level within 0.1–0.5 ms; review 11's slower numbers came from the machine
  (Spotlight and file-provider indexing at 20–30 % CPU then), so no further search.
- With vsync (1 round): p95 17.9–18.2 ms; three cases 0.1–0.2 ms over 18 (known noise on this
  machine). No budget changed.

## Consequences

- No code licence file; `README.md` says none is chosen yet.
- Tests act on `data-settled`; new code that animates on screen should report through
  `motionStore`.
