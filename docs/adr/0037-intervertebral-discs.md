# ADR 0037: Intervertebral discs, and Z-Anatomy's own rows in TA2.csv

- **Status:** Accepted (owner review 7, 2026-12-25)
- **Date:** 2026-12-25

## Discs

- **Why they were missing:** Z-Anatomy keeps joints in their own collection ("3: Joints"), which
  had never been imported. Nothing was hidden or skipped by the exporter.
- **Licence:** Z-Anatomy's README credits no outside model for the joints, so they fall under its
  CC BY-SA 4.0 (the same reasoning as the thyroid, ADR 0028). Pinned commit as before.
- **Imported:** the 23 intervertebral discs, C2–C3 to L5–S1 (none between atlas and axis), in the
  skeletal system under Joints of vertebral column → Intervertebral symphysis (the source's own
  groups, TA2), preset `cartilage`, chunk `skeletal.joints` (282 KB, 48 k triangles;
  phones get a lite copy). New importer option `rootParent` hangs a source group under an existing
  structure.
- **Names:** "Intervertebral disc C4–C5"; TA2 _Discus intervertebralis_ with the level in
  brackets, _Discus intervertebralis (C4–C5)_ (new `latinQualifier`), since TA2 has one term for all.
- **Default scene:** 10.65 MB on desktop (budget 11 MB), 4.28 MB on phones (6.5 MB).

## Other joint parts in the same collection (listed for the owner, not imported)

410 meshes with faces: 290 ligaments (134 of them 1–4 faces, simple strips), 34 articular capsules,
23 nuclei pulposi (plain spheres 3–14 mm, a schematic stand-in), 12 membranes (interosseous,
intercostal, laryngeal), 9 articular discs (temporomandibular, sternoclavicular, acromioclavicular,
distal radio-ulnar, interpubic), 4 menisci, 4 cruciate ligaments, 4 labra (acetabular, glenoid), the
pubic symphysis, the sacrococcygeal symphysis, 2 infrapatellar fat pads and 2 triradiate cartilages
(a growth cartilage, not present in an adult).

## TA2.csv rows that are not TA2

- TA2 ends at 7112 (accessory breast). From 7113 on, Z-Anatomy's file holds its own rows: its
  collection names ("1: Skeletal system", 7114), one row per disc level and per nucleus, "Scalp"
  with the Latin _Calva_, left/right renal and testicular arteries, and others.
- The importers now ignore rows above 7112 (`TA2_LAST_OFFICIAL_ID`). 20 structures lost a code that
  was Z-Anatomy's, with Latin such as _Arteria renum sinistra_ or _Tendon extensoris digitorum
  longi_; they now show no Latin name.
