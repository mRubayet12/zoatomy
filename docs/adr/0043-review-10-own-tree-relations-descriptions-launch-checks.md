# ADR 0043: Owner review 10: own tree, muscle relations, descriptions, launch checks

- **Status:** Accepted (owner review 10, 2026-12-26)
- **Date:** 2026-12-26

## Context

Owner review 10 approved review 9's coccyx, eye ring, rib edges, menisci, exploded views,
sagittal and chest cuts and multi-select, accepted the remaining disc faceting and the two nerve
specks, and decided the launch questions of `docs/road-to-launch.md`:

- **a, f:** our own tree (system, body region, structure) instead of the TA2-style group headings
  and arrangement; structure names kept; no "back" region (known limitation).
- **b, c:** the repository stays private at launch; only the website is published; no code licence
  chosen yet.
- **d, g:** no second or third cutting plane and no peel control for launch.
- **e:** muscle relations (innervation, origin, insertion) from Z-Anatomy's own data only.
- **h:** about 50 descriptions adapted from Wikipedia.
- **i:** hosting next round; no accounts or tokens. **j, k:** no analytics, no offline use.

## Decisions

### Display fixes

- **Coronal cut** keeps the back half and is seen from the front (it kept the front half and was
  framed from behind, so the sides looked swapped). `cutViewDirection` gives each direction's
  default side, unit-tested: sagittal from the subject's right, coronal from the front, transverse
  from below (the radiological convention). Links with `cut=coronal…` keep the back half now.
- **Skin's inside:** what showed through the ear slits was mostly the scalp hair, drawn 9 mm nearer
  (ADR 0036) while the skin's inner wall was not lifted. Uncut, both walls are lifted now (the
  exception stays for cross-sections), and the inner wall gets its own muted colour
  (`innerColor`, preset field, display only). The pipeline's inner-wall test also requires the
  outside 8 mm behind the sheet (it marked outer skin in the fold under the jaw).
- **Cut panel:** four buttons (sagittal) two by two, three in a row otherwise.
- **Labels:** free spots are ranked across every visible point of a structure; an important label
  that found no room is tried first in a second pass (kept if the placed labels weigh more); a
  line across the screen's middle costs more. On a phone the thoracic skeleton now points at the
  upper chest from the left instead of across the jaw.
- **Help:** E, ?, the tree keys and Esc are listed (a unit test checks every single-key shortcut);
  touch gestures on phones and tablets.
- **Missing structures:** notes on the patella (patellar ligament), the hypophysis (stalk), the
  iris (ciliary body), the palatine tonsils (lingual and pharyngeal tonsils), the genital system
  (bulbourethral glands, spermatic cord coverings) and the auricles (ossicles and inner ear, left
  out for licence). The anal canal and the lymphatic vessels already had notes.
- **Exploded view at 100 %:** the review 9 figure (8.8 ms) was not reproduced: an A/B run measured
  7.2–7.3 ms, and the cost follows the triangle count (the head behind the skin is drawn once
  exploded). No change.

### Our own tree (content build, `ownTree`)

- `species.tree`: the regions in order (upper and lower limb with their parts), the wholes, and a
  "Several regions" group. Kept: every structure with a mesh (and its named regions and mesh
  parts), every left/right pair under its shared parent ("Femur" over "Femur (left)" and
  "Femur (right)", FR-NAV-06), and 38 wholes: one organ, bone or muscle the source splits into
  several meshes (heart and its valves, brain and hemispheres, spinal cord, eyeball, lungs,
  pharynx, small intestine, colon, hypophysis, thymus, kidneys, renal pelvis and ureter, bladder,
  urethra, prostate, penis, sternum, and the multi-part muscles). Every other source group (305) is
  dropped; what hung from it moves to the nearest kept node or to its system's region group.
- Region: the asset pipeline's body region (ADR 0040); under `spanShare` in one region, or a kept
  group whose parts are mostly not in one region: "Several regions". Order: regions as listed,
  then by name, left before right.
- References to dropped groups become their structures: label groups (now label-only groups with
  explicit members), the fasciae hidden at start, presets. The pipeline-only `fromGroups` is not
  published, nor a map of dropped groups (it would carry the source's arrangement). Old links to
  a dropped group show the "unknown IDs" notice; none were public.
- The source YAML keeps Z-Anatomy's groups: the pipeline's region rules use them. Not published.

**What still follows TA2 beyond individual names** (asked by the owner): the 8 zoomed-out label
groups (Cranium, Teeth, Vertebral column, Intervertebral symphysis, Thoracic skeleton, Bones of
pelvic girdle, Bones of foot, Bones of hand) are TA2 entries used as groups, with their members;
the 38 wholes are TA2 entries (via Z-Anatomy) with their parts. Both are a handful of groupings,
not the hierarchy. So the blocker is **not** marked resolved; the owner decides whether these
count as individual terms (then it can be marked "resolved by owner decision, not legal advice").

### Muscle relations (`pnpm assets:import:relations`)

- From Z-Anatomy's own data only: the nerve collection each muscle is filed under (the most
  specific nerve when it is also filed under the nerve it branches from; the nerve on the muscle's
  side), and the 705 attachment areas, named `<muscle>.o…` / `<muscle>.e…` and parented to their
  bone (side taken from the area's position: 53 areas carried the other side's suffix). A whole
  muscle named by an area is used only where the tree keeps it.
- Relations that run against the usual description in anatomy texts are **held back** (listed in
  `assets-pipeline/sources/muscle-relations.yaml` with what the source says, not corrected): the
  origin and insertion of 20 muscles (e.g. serratus anterior, the scalenes, the suboccipital
  muscles) and 7 innervations (e.g. the adductor hallucis heads filed under the ulnar nerve).
- Coverage, everything left out and the held-back list: `docs/muscle-relations-review.md`.
- Relation types `innervated_by`, `origin`, `insertion` with inverse labels; the info panel shows
  them as chips that select the related structure.

### Descriptions

- 56 structures across all 11 systems, 2–4 plain sentences each, adapted from the lead section of
  an English Wikipedia article (CLAUDE.md §7.7): no fact that is not in that section, no medical
  advice. One source per article, linked to the revision used; licence CC BY-SA 4.0. The panel
  shows "Adapted from …" with the link and licence; a left or right structure shows its pair's
  description. All in `docs/descriptions-review.md`; `draft` (D-05).

### Launch checks

- **Browsers:** Playwright Firefox and WebKit installed locally (owner); `pnpm e2e:all` runs all
  three. Fixed on the way: a search race (a close scheduled by a blur closed a new list typed within
  120 ms), Firefox's deprecation warning for the debug renderer extension. Firefox's own WebGL
  notes are allowed in the console check; visual baselines stay Chromium's; the phone menu test
  skips Firefox (Playwright can't emulate a mobile Firefox).
- **Licences:** `pnpm licence:check` classes every shipped file (3D models, app code and bundled
  packages, the Inter font, anatomy data, site files, the sharing image) and checks the registry,
  the Attributions page, cited sources and descriptions (`docs/licence-check.md`).
  `pnpm notices` writes `third-party-notices.txt` (142 packages and the font), shipped and linked
  from the Attributions page. The site no longer states a licence for the app's code (owner: not
  chosen), and the production build has no source maps (the repository stays private).
- **Accessibility:** axe (WCAG 2.2 AA) in the info panel, dialogs, cut and exploded panels,
  labels, search and phone layouts, in three browsers, and a keyboard-only walk. Fixed: view-cube
  faces turned mostly away are no click or Tab target (slivers under 24 px; keys 1–6 and the menu
  remain); breadcrumb links ≥ 24 px tall; the Latin toggle shows an icon.
- **First visit:** title, description, theme colour, favicon and Apple touch icon, Open Graph and
  Twitter tags (address from `SITE_URL` at build time), a 1200×630 sharing image (the Z-Anatomy
  model, so CC BY-SA 4.0 with the credit printed on it), `404.html`. The message without WebGL 2
  and the load error with Retry are tested.
- **Docs:** `docs/device-test.md` (owner's devices; the phone over home Wi-Fi with
  `pnpm preview:lan`), `docs/launch-steps.md` (Cloudflare Pages by Direct Upload from the Mac, no
  API token; the domain; free-plan limits against our build).

## Licences: what the sources ask for (owner question b, c)

Beyond publishing the adapted models under CC BY-SA 4.0 with attribution:

- **Z-Anatomy (CC BY-SA 4.0):** the licence also asks to indicate changes (the Attributions page's
  "What we changed") and forbids adding technical measures that restrict others' use of the
  models. **Z-Anatomy's own FAQ goes further than the licence text:** "Yes, the integration of (a
  part of) the model inside an app made to read it requires sharing the modified model and the
  code of this app. Exported pictures and videos are also derivative works." and, in its guide
  "What do you want to do?": "integrating the model into an application made to read it requires
  sharing the modified model and the code of this application under the same licence. The code
  that depends on the model and no longer works without it is a derivative and must be shared. The
  environment it runs in (a platform, a website, an information system), if it is independent and
  makes sense without the model, is not." This is what raised the MIT question: Zoatomy's code was
  MIT (D-14) and would not be shared while the repository is private. The pinned README says only
  that code and content are CC BY-SA 4.0. Whether their reading binds is a legal question.
- **Pictures:** by the same FAQ the sharing image is a derivative: published under CC BY-SA 4.0
  with the credit on it.
- **BodyParts3D (CC BY 4.0), HuBMAP (CC BY 4.0):** attribution in the form each asks for, and
  HuBMAP's citation (both on the Attributions page).
- **Wikipedia (CC BY-SA 4.0):** the descriptions stay CC BY-SA 4.0, link the article and revision,
  and say they were changed.
- **TA2 (FIPAT):** terms public domain; derivative works need FIPAT's permission (open blocker).
- **Software and font:** MIT, ISC, BSD, Apache-2.0, Zlib and OFL notices must travel with the copy:
  `third-party-notices.txt`.

## Frame time

Uncapped (vsync off), all 11 systems, 1440×900 at DPR 2, High tier, scripted orbit, cases
interleaved, 3 rounds, median of the runs (review 9 in brackets). Running apps: Chrome and VS Code
(not closed by Claude); Spotlight was indexing at the start.

| Case                | Frame median   | Frame p95      | Triangles | Draw calls |
| ------------------- | -------------- | -------------- | --------- | ---------- |
| Cut off             | 6.1 ms (6.3)   | 7.4 ms (7.8)   | 2.77 M    | 63         |
| Transverse cut on   | 10.2 ms (11.0) | 11.6 ms (13.3) | 7.42 M    | 335        |
| Plane moving        | 7.9 ms (8.9)   | 9.8 ms (11.3)  | 4.97 M    | 79         |
| Exploded 0 %        | 6.1 ms (6.9)   | 7.6 ms (8.6)   | 2.77 M    | 63         |
| Exploded 100 %      | 7.1 ms (8.8)   | 8.8 ms (11.2)  | 3.98 M    | 76         |
| Exploded, animating | 6.9 ms (7.6)   | 9.3 ms (13.0)  | 3.98 M    | 76         |

- With vsync (1 round, same setup): p95 17.1–17.6 ms, every case under the 18 ms line (review 9:
  17.6–18.4). No budget changed.

## Consequences

- The tree has 1,259 groups instead of 1,447 group records, 4,245 structures in all; no source
  heading is published.
- Content: 803 muscle relations and 56 descriptions; catalog, search and description bundles grow
  slightly.
- Tests: `ownTree`, `muscleRelations`, `cutViewDirection`, face facing, help shortcuts, label
  alternate anchors; e2e for the tree, relations and descriptions, launch checks, accessibility;
  all e2e in three browsers.

## Revised in owner review 11 (2026-12-26)

- The 20 muscles with reversed source attachments now list their bones under a neutral "Attachments" heading (doubtful ones hidden); the 7 doubtful innervation links stay hidden; the "Draft" badge is replaced by a plain not-reviewed / not-medical-advice notice; the auricles are no longer marked as inner wall (ADR 0044).
