# ADR 0040: Body regions, and the exploded view by region

- **Status:** Accepted (owner review 8, 2026-12-26); revises ADR 0038
- **Date:** 2026-12-26

## Context

Owner review 8: with all systems, the exploded view (ADR 0038, offsets from the source hierarchy)
was unreadable: the skin stayed in the middle, the feet sat at knee height and the nails floated
away. In single views the discs stayed behind the vertebrae, the wrist bones moved up behind the
forearm, the teeth stayed behind the upper jaw and the mandible was hard to see; framing cut views
off; a selection did not fade the rest. The owner asked for a body region per structure, regions
moving as units first, then their parts by layer.

## Body regions (pipeline, `gltf/run-body-regions.ts`, run by `pnpm assets:build`)

- **Regions** (species data, `bodyRegions` in `species.yaml`): head, neck, thorax, abdomen, pelvis,
  and left/right shoulder, arm, forearm, hand, thigh, leg, foot (17).
- **Method,** for every structure with a mesh:
  1. **Source data first:** a source group that names a region gives it (muscle compartments of
     arm, forearm, thigh and leg; muscles of head, neck, thorax, abdomen, pelvis, hand and foot;
     the lymph node groups of head, neck, thorax, abdomen and pelvis; the brain and the cranium);
     the side comes from the structure.
  2. **Otherwise the nearest bones:** 240 of its vertices each take the region of the nearest
     reference bone (bones by ID pattern, e.g. humerus → arm); its main region is the one most of
     them fall in.
  3. **The trunk is split** for vertices whose nearest bone is in the trunk: below the pelvic brim
     (the plane through the sacral promontory and the top of the pubic symphysis, in front of the
     promontory) → pelvis; under the diaphragm (a vertical ray up hits it) → abdomen; over it →
     thorax. So the liver is abdominal although its nearest bones are ribs.
- **Also recorded:** the share of the structure inside its main region (under 60 %: it spans
  regions), and for joint parts and teeth the bones they touch within 2 mm (a disc: its two
  vertebrae; a tooth: its jaw).
- **Result:** 2,982 structures. Head 782, neck 162, thorax 408, abdomen 334, pelvis 155, shoulder
  41/40, arm 54/54, forearm 72/72, hand 112/112, thigh 82/82, leg 77/77, foot 133/133 (left/right).
- **Uncertain (listed in `reports/homo-sapiens.body-regions.summary.md`):**
  - 271 structures span regions (e.g. the skin, long vessels and nerves, the sciatic nerve at
    46 % pelvis);
  - 64 where the source group and the vertices disagree; the source group is used (e.g. the
    common and external iliac lymph nodes, "pelvic" in the source but above the brim; the
    sternocleidomastoid, "neck", with most of its vertices nearest the clavicle; the rectus
    abdominis, "abdomen", 55 % nearest the ribs);
  - 9 ligaments touching no bone (lateral thyrohyoid, intertransverse, superficial transverse
    metacarpal and metatarsal, extensor retinaculum of the wrist);
  - the diaphragm itself takes its nearest bones' region (abdomen).
- The content build puts each structure's region, share and bones into the compiled catalog
  (`bodyRegions`).

## Exploded view

- **Whole body:** each region moves as one unit away from the body's centre first (0–40 %), then its
  parts separate by depth layer away from the region's centre (40–80 %): the outermost layer shown
  in that region moves furthest (1.0), the innermost least (0.15); with one layer shown (e.g. only
  the skeleton) the parts spread fully. An arm's bones, muscles and vessels stay together.
- **Fading:** the skin layer (skin, hair, nails) and structures spanning regions fade out over the
  first 15 % and stay with their main region (never stretched). With a selection, everything
  outside it fades to 12 % (not pickable). Display only, in four steps (`explodeFade`).
- **Followers:** joint parts and teeth move by the mean of the offsets of the bones they touch: a
  disc stays between its vertebrae; an upper tooth moves with its maxilla, a lower one with the
  mandible. With a selection, followers of selected bones come along.
- **Limbs:** a limb part never moves back toward the limb's root (the component of its movement
  against the axis from the parent region's centre to its own is dropped), so the wrist bones stay
  between the forearm and the metacarpals and the tarsal bones below the leg.
- **Overrides** (§6.5): `bodyRegions.overrides` in species data; the mandible moves 35 mm down and
  12 mm forward at 100 % (× the spread).
- **Several selections** part from their common centre (e.g. the cranium and the mandible).
- **Framing:** after a change by the user, once the parts settle, the camera fits them in the free
  space (insets for the toolbar and the panel, left on desktop, bottom on phones; new `insetLeft` on
  the camera's fit command); reset returns to the view from before. The phone panel collapses to
  its first rows.
- **Shared links:** `ex=<percent>[:s]` (":s" = the selection).

## Consequences

- The skeleton-only whole-body view now explodes by region (bones spread within each region)
  instead of by the source's groups; the review-7 approval was for the old look.
- Assets build +15 s (regions); catalog +about 100 KB (uncompressed).
- Tests: pipeline unit tests (trunk split, brim plane, main region, followers); app unit tests
  (regions as units then layers, limb clamp, overrides, followers); e2e for the shared link and the
  phone panel collapse; the earlier exploded-view e2e still pass.

## Frame time

Uncapped (vsync off), all 11 systems, 1440×900 at DPR 2, High tier, scripted orbit, cases
interleaved, 3 rounds, median of the runs (`?exanim=full` / `?exanim=1`, measurement only):

| Case                    | Frame median | Frame p95 | Triangles | Draw calls |
| ----------------------- | ------------ | --------- | --------- | ---------- |
| 0 %                     | 7.8 ms       | 9.5 ms    | 4.97 M    | 80         |
| 100 %                   | 8.2 ms       | 10.0 ms   | 4.40 M    | 77         |
| Animating (every frame) | 8.2 ms       | 11.8 ms   | 4.40 M    | 77         |

- Review 7: 7.5 / 9.2, 7.7 / 9.5, 7.7 / 9.4 ms. Animating p95 per run: 11.7, 11.8, 14.7 ms. The
  measurement sweeps 0–100 % continuously, crossing the fade steps several times a second; each
  step re-applies every structure's material state. A real explosion crosses each step once.
- With vsync (1 round): p95 17.0–17.2 ms (60 fps). No budget changed.

## Revised in owner review 10 (2026-12-26)

- The body regions also build the navigation tree: system → body region → structure (ADR 0043).
