# ADR 0046: Owner review 13: eyeballs with the skin, pair descriptions, sides the source lacks

- **Status:** Accepted (owner review 13, 2026-12-27)
- **Date:** 2026-12-27

## Context

Owner review 13 approved the zoom, the About tab, the heart panel, the serratus anterior note and
the kidneys' fixed placement. WebKit was run with the screen unlocked (100 passed, 4 skipped) and
the 12 commits of review 12 were pushed. Five small fixes followed.

## Decisions

### Eyeballs with the skin

- **Cause (confirmed):** the eyeball parts belong to the nervous system only, off by default; with
  only the skin on, the eye openings showed the skin's inside.
- **Fix:** a species rule, `alsoShows` on a system (schema): nodes of other systems shown whenever
  that system is shown. The integumentary system shows `hs.group.eyeball`. Display only: the
  eyeballs keep their own system (X-ray, context and the system list go by it), a direct hide of
  the eyeball or a parent still wins, isolation hides them like anything else, and the
  cross-section and exploded view treat them like any shown structure. Shared links need nothing
  new (visibility is derived). The content build marks the chunk that holds them (`alsoFor`), so
  the skin loads only `nervous.sense-organs` (1.2 MB), not the whole nervous system.
- Tests: unit (resolveVisibility, chunk demand, validation) and e2e in three browsers.

### The blue sliver in front of the ears: left as it is

- The skin model has open holes in front of both auricles (already named in `skinCover`'s
  reason); the auricles are separate meshes over them. At the front of each ear, near the top, a
  line of sight passes in front of the auricle, through the hole, across the hollow head and out
  through the hole on the other side. Rays through the sliver, tested against front and back faces
  of every skin mesh, hit nothing; rendering the skin double-sided didn't close it either.
- Closing it would need a surface the source doesn't have (a patch across each hole), visible
  exactly in that slit. Per the owner's rule (no invented visible anatomy), it is left as a known
  limit of the source model.

### Pair groups' descriptions on their left and right members

- A left or right structure without its own description shows its parent's, under "About
  <group> (both sides):", with the same source line. Only when the parent holds just the two sides
  (`pairedWith`, or the two siblings with the same name apart from the side words); not for other
  child parts, and not for the brain (two hemispheres and the optic chiasm).
- 46 structures show a group description: the 44 that already did (now labelled) and the left and
  right kidney.

### Kidney note

- Shortened to "The arteries and veins inside the kidney are not shown." The reason (the vessels
  lie inside the CC BY-NC kidney model Z-Anatomy used as a reference) stays in ADR 0045 and in
  the source comment in `sources/hubmap-hra.yaml`.

### Left and right parts apart from their pair

- **Cause:** "Iliocostalis colli muscle" has no side suffix in the source while its twin is
  "….r", so the import took it for one sideless muscle: the right one stood alone under
  Thorax. Its mesh lies wholly on the subject's left, the mirror of the right one.
- Checked every system: six such cases (iliocostalis colli muscle, cochlear nerve, common plantar
  digital branches of the medial plantar nerve, descending branch of the lateral circumflex
  femoral artery, intra-articular ligament of head of rib, ulnopisiform ligament), each the mirror
  of its twin, renamed with the side its position gives; and two arteries spelled differently on
  each side in the source ("M2" / "M2-segment", "M3 segment" / "M3-segment"), both given the
  source's "-segment" form. The kidney and ureter parts under "Left kidney" and "Right kidney"
  stay where they are (organised by organ side, like the brain hemispheres).
- The old sideless IDs are retired, not reused (the new pair groups get "-2" IDs); the renamed
  left M3 segment keeps its old ID. Muscle relations follow the rename (the relations importer
  applies the muscular renames). An e2e test fails if any sideless part has a sided twin.

## Tests

- Unit 351 (20 + 63 + 86 + 182); budgets 3 of 3; end to end on the final code, one browser at a
  time, screen kept awake: Chromium 107 passed; Firefox 102 passed, 5 skipped; WebKit 103 passed,
  4 skipped (the skips are Chromium-only touch and similar).

## Consequences

- Species data can show structures of one system with another (`alsoShows`); the content build
  validates the nodes and marks their chunks.
