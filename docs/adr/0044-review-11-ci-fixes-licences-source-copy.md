# ADR 0044: Owner review 11: CI fix, display fixes, neutral attachments, licences, source copy

- **Status:** Accepted (owner review 11, 2026-12-26)
- **Date:** 2026-12-26

## Context

Owner review 11 approved the inner eye corner, the coronal and sagittal cuts, the cut panel, the
tree, the muscle relations and Help on desktop and phone, and decided:

- **TA2:** the 8 label groups and the 38 wholes count as individual terms; the launch blocker is
  **resolved by owner decision, not legal advice**.
- **Reversed attachments (20 muscles):** both bones under one neutral heading, "Attachments",
  without saying origin or insertion; an attachment that is itself doubtful stays hidden.
- **The 7 doubtful innervation links:** stay hidden.
- **Descriptions:** under the owner's separate review.
- **Code:** prepare for publishing the source at launch, but don't publish it yet.

## Decisions

### CI (GitHub run #15 failed on `6ac6f28`)

- **Cause:** `e2e/a11y.spec.ts` (review 10) ran its four human-atlas checks in CI, which builds only
  the fixture species (the human models need Blender and the pinned download). Each waited 60 s for
  a scene that never loaded, then retried: about 13 minutes, then failure. Locally every run passed
  because the human content is built here; the report's "everything passes" came from those local
  runs, not from CI's fixture-only setup. Reproduced in a fresh clone with CI's steps.
- **Fix:** those checks skip when the human content isn't built, like every other human test, and
  fixture-species versions (axe in the info panel, dialogs, cut and exploded panels, search; the
  keyboard walk) run in CI. No test was skipped or weakened where it can run. A fresh-clone dry run
  of the CI steps passes (31 e2e, 36 human tests skipped, 41 s on this Mac).
- **Minutes:** about 6–7 minutes per push on GitHub's Linux runners (install ~1, lint/format/type
  check ~1, unit tests ~1, Playwright install 1–1.5, Chromium e2e 1.5–2), against 2,000 free
  minutes a month for a private repository: about 300 pushes. Pushes that change only `docs/` or
  root Markdown files no longer run CI. The failed run's 13 minutes came from timeouts and retries.
- The real result of the CI run after the fix could not be read here: there is no `gh` CLI, and
  the stored git credential is the owner's (reading it for the API was refused, rightly).

### The keyboard test that failed under load

- **Cause:** closed tooltips stayed mounted. Their entry animation stayed applied after closing;
  under load Radix's presence logic took it for an exit animation and waited for an end event that
  never came. Each closed-but-mounted tooltip kept taking Escape, so Escape after isolating did
  nothing, and Help didn't close. Reproduced with 8 parallel runs and the app's own state
  (`__zoatomyState`), not the lagging URL.
- **Fix:** entry animations run only while a tooltip, menu or dialog is open. With only a tooltip
  open, Escape closes it and still does its action. The test presses Escape once per action and
  checks the stores; 16 of 16 pass under 8-way load.

### Display

- **Ears:** the darker patches were auricle vertices on the visible surface marked as inner wall
  (the 2.5 mm body solid can't resolve a 1 mm ear), drawn in the inner colour. The auricles are no
  longer marked; the face skin, which forms the ear slit, keeps it. Checked: both ears, eyelids,
  nostrils, lips, fingers, toes.
- **View cube in WebKit:** the drop-shadow filter makes WebKit flatten the 3D cube, so
  `backface-visibility` doesn't hide back faces and the posterior face was drawn, mirrored, over the
  anterior one. Faces are now hidden by how far they face away (computed already for the
  edge-on rule). Test: the element at the cube's centre is a face turned toward the viewer, in all
  three browsers (it fails on the old code in WebKit).
- **Paired labels:** a left or right structure's label and its line stay on its side of the
  body's midline (the anchor projected onto the midsagittal plane), or the label is left out; the
  pair rule then drops its other side too (the feet on a phone). Unit and phone e2e tests.
- **Phone sheet and tablet panel:** opaque (`--color-sheet`; 97 % still showed a faint ghost); the toolbar no longer shows
  through.
- **Heart:** the source files the posterior leaflet of the left atrioventricular (mitral) valve
  under the right atrioventricular valve; its position is the mitral valve's (between the left
  atrium and left ventricle), so it is shown under the heart. Not in the source (searched in the
  whole Blender file): the anterior leaflets of both atrioventricular valves, the anterior
  papillary muscle of the left ventricle, the chordae tendineae (notes on the heart and the
  leaflet).
- **Laterality** is shown only for left and right structures (the liver read "Midline").
- **Review notice (D-09 revised by the owner):** no "Draft" badge; a plain line in the info panel
  and an "About Zoatomy" section in Help say the content is not reviewed by an anatomy expert and
  is not medical advice.
- **Sharing image:** the body captured with a transparent background and placed on one even
  background (the band was the narrow render's own backdrop).
- **Tree:** a cut-off name shows in full over its row on hover and on keyboard focus.

### Muscle relations

- The 20 muscles listed in review 10 now show their bones under **Attachments** (relation type
  `attachment`, inverse "Attachment of"). Hidden as doubtful (6 muscles, 16 relations):
  latissimus dorsi → scapula; ascending trapezius → clavicle and occipital bone; descending
  trapezius → scapula; procerus → frontal bone; transverse head of adductor hallucis →
  metatarsals 3–5. The 7 doubtful innervation links (18 relations) stay hidden.
  `docs/muscle-relations-review.md` lists all of them.

### Licences (item 13)

- **Inner ear (University of Dundee, CC BY-NC-SA 4.0):** none of the 23 objects in Z-Anatomy's ear
  group is shipped (checked against the mesh manifest by source name).
- **Kidney (Lissie Cowley, CC BY-NC 4.0):** the kidney and renal pelvis meshes are not shipped
  (HuBMAP's kidney is used). **Open:** four shipped objects, the intrarenal arteries and veins of
  each kidney, are Z-Anatomy curves built and filed like every other vessel (children of the renal
  artery and vein curves, in the cardiovascular collection), with no mesh data from the kidney
  model, but they run inside the kidney Z-Anatomy says it used "as reference". Whether that makes
  them derived is not settled here; not changed (the owner asked to be told first).

### Source copy (item 14)

- `../zoatomy-public-source/` next to the repository: one commit (author "Zoatomy", no email), no
  remote, made with `git archive` of the current tree (496 files, 22 MB). Scanned: no TA2 codes,
  no `TA2.csv`, no secrets, no personal paths; the only email addresses are copyright holders in
  `third-party-notices.txt` (required by their licences). The owner's GitHub username was removed
  from `docs/PROGRESS.md` in the repository too. A clean install passes lint, format, type check,
  324 unit tests, the fixture build and the app build. The earlier MIT `LICENSE` and the
  `"license": "MIT"` fields are still in it until the owner chooses (below).

### Code licence (item 15): GPL-3.0 recommended, not applied

|                                                                                         | GPL-3.0                                                                                                                                                          | CC BY-SA 4.0                                                                                  |
| --------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Made for software                                                                       | Yes (FSF free, OSI open source)                                                                                                                                  | No: Creative Commons' FAQ "recommend[s] against using Creative Commons licenses for software" |
| Source code must be offered with copies                                                 | Yes                                                                                                                                                              | No source-code terms                                                                          |
| Patents                                                                                 | Explicit licence                                                                                                                                                 | Not addressed                                                                                 |
| Z-Anatomy's FAQ (code of an app made to read the model shared "under the same licence") | Creative Commons lists GPLv3 as a BY-SA 4.0 compatible licence (one-way: BY-SA 4.0 material may be adapted into GPLv3 works), so it meets the share-alike intent | Matches the wording literally                                                                 |
| Our dependencies (MIT, ISC, BSD, Apache-2.0, Zlib, 0BSD; Inter under OFL)               | All compatible with GPLv3                                                                                                                                        | CC says its licences "are currently not compatible with the major software licenses"          |
| Website use                                                                             | Serving the JavaScript to browsers is distribution: offer the source (we would publish it)                                                                       | Attribution and share-alike                                                                   |

**Recommendation: GPL-3.0 for the code** (or "GPL-3.0-or-later"), with the models and texts
staying CC BY-SA 4.0. It is a proper software licence, works with every dependency, and through
Creative Commons' own compatibility mechanism meets Z-Anatomy's request. Not legal advice. Not
applied until the owner chooses.

## Frame time

Uncapped (vsync off), all 11 systems, 1440×900 at DPR 2, High tier, scripted orbit, cases
interleaved, 3 rounds, median of the runs (review 10 in brackets). Exploded cases re-measured after
the view cube stopped writing styles on every camera move. macOS indexing (Spotlight, file
provider) was using 20-30 % CPU during the runs; each round was slower than the one before.

| Case                | Frame median   | Frame p95      | Triangles | Draw calls |
| ------------------- | -------------- | -------------- | --------- | ---------- |
| Cut off             | 6.4 ms (6.1)   | 8.3 ms (7.4)   | 2.77 M    | 64         |
| Transverse cut on   | 11.6 ms (10.2) | 14.2 ms (11.6) | 7.42 M    | 336        |
| Plane moving        | 8.6 ms (7.9)   | 11.1 ms (9.8)  | 4.97 M    | 80         |
| Exploded 0 %        | 6.4 ms (6.1)   | 8.5 ms (7.6)   | 2.77 M    | 64         |
| Exploded 100 %      | 7.7 ms (7.1)   | 9.6 ms (8.8)   | 3.98 M    | 76         |
| Exploded, animating | 7.5 ms (6.9)   | 13.7 ms (9.3)  | 3.98 M    | 76         |

- Slower than review 10 in every case, most in "animating" p95 (CPU-bound spikes: CPU p95 11.7-
  13.2 ms). The view cube's per-move style writes were one cause (fixed); the rest is not found
  and may be machine load. Every case stays under the 18 ms p95 budget. One animating run sampled
  6.71 M triangles and 544 calls (a frame with the skin cover off mid-sweep).
- With vsync (1 round, before the cube fix): p95 17.1-18.4 ms; three cases 0.1-0.4 ms over 18
  (known noise on this machine). No budget changed.

## Consequences

- CI runs fixture-only accessibility checks; documentation-only pushes skip CI.
- Content: 884 muscle relations (81 attachments), notes on the heart; catalog slightly larger.
- Tests: neutral attachments (unit), cube facing (three browsers), paired labels (unit, phone),
  tree full name, Escape with tooltips under load, fixture accessibility.
