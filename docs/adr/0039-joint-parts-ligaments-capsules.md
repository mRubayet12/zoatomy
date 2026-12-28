# ADR 0039: Joint parts, ligaments and joint capsules

- **Status:** Accepted (owner review 8, 2026-12-26)
- **Date:** 2026-12-26

## Context

ADR 0037 imported only the intervertebral discs from Z-Anatomy's joints collection ("3: Joints")
and listed the rest. The owner asked for the menisci, pubic symphysis, labra, articular discs,
ligaments and joint capsules: licence checked per group first, names and verified TA2 terms, search
and tests; the cartilage parts with the skeleton; ligaments and capsules each with their own toggle,
hidden by default and loaded only when turned on; then a check against the bones, listing problems
instead of reshaping anything.

## Licence, per group

- Z-Anatomy's README credits outside models only for the brain ("Brainder", white matter), the
  cranial nerves and foramina (University of Dundee, CC BY 4.0), the inner ear (Dundee, CC BY-NC-SA)
  and the kidney (Lissie Cowley, CC BY-NC). **No joint group is credited to an outside model**, and
  the only ear-related group ("Joints of auditory ossicles") has no meshes. So every joint group
  falls under Z-Anatomy's CC BY-SA 4.0, as the discs and the thyroid did (ADR 0028, 0037). Nothing
  was left out on licence grounds.

## Decisions

- **Three imports from one collection** (`sources/z-anatomy.yaml`: `joints`, `ligaments`,
  `joint-capsules`), each keeping the source's joint groups (e.g. Joints of lower limb → Knee
  joint). New importer option `groupIdNamespace` keeps their group IDs apart
  (`hs.ligaments.knee-joint`, `hs.capsules.knee-joint`); ID-map keys `<namespace>|group:<label>`.
- **With the skeleton** (chunk `skeletal.joints`, now under a "Joints" group of the skeletal
  system): 23 intervertebral discs, 4 menisci, 4 labra (glenoid, acetabular), the pubic symphysis,
  the interpubic disc and 8 articular discs (temporomandibular, acromioclavicular, sternoclavicular,
  distal radio-ulnar): 41 meshes, TA2 62 of 62 names. The chunk grew 282 → 333 KB.
- **Ligaments** (new system "Ligaments", chunk `ligaments.joints`, 1.39 MB, 161 k triangles):
  300 meshes, 141 left/right pairs, TA2 446 of 462 names; preset `ligament`.
- **Joint capsules** (new system "Joint capsules", chunk `joint-capsules.joints`, 271 KB, 49 k
  triangles): 32 meshes, 16 pairs; TA2 26 of 63 names (TA2 has the generic _Capsula articularis_,
  not "articular capsule of the knee joint"); new preset `joint-capsule` (a thin sheet, like the
  synovial sheaths).
- Both systems are off by default (`defaultVisible: false`), so their chunks load only when shown
  (FR-SYS-07).
- **Left out, with reasons in the config:** the 23 nuclei pulposi (plain spheres), membranes
  (intercostal, interosseous of forearm and leg, obturator, quadrangular), the 2 triradiate
  cartilages (a growth cartilage, absent in an adult), the 2 infrapatellar fat pads and the
  sacrococcygeal symphysis (not in the owner's list).

## Check against the bones

Measured from every part's vertices to the nearest bone or cartilage surface (373 parts):

- **Nothing floats:** every part is within 0.1 mm of a bone, except the lateral thyrohyoid
  ligaments (2.6 mm from the hyoid and thyroid cartilage) and the interpubic disc (0.9 mm).
- **Wrong side:** the source's lateral temporomandibular ligament ".l" lies on the subject's right
  (against the right temporal bone) and ".r" on the left. Their names now follow position (export
  rename); nothing was moved.
- **Touching one bone only (13 pairs):** all anatomically expected: the coraco-acromial and
  superior/inferior transverse scapular ligaments (both ends on the scapula), pterygospinous
  (sphenoid), transverse humeral (humerus), zona orbicularis and frenula capsulae (hip capsule),
  intersesamoid (sesamoids), the meniscotibial ligaments (meniscus to tibia) and the popliteofibular
  ligament (tendon to fibula).
- **Simple strips:** 134 of the source's ligaments have 1–4 faces (flat quads, e.g. the ankle's
  collateral ligaments and most wrist ligaments). Kept as they are.
- **Nested:** the interpubic disc (9 mm wide) lies inside the pubic symphysis mesh (34 mm wide).
- **Bulging capsules:** the knee capsule reaches 9.2 mm from bone and the glenohumeral capsule 8 mm,
  as capsules do.

## Consequences

- The systems list has two more toggles; the tree has their groups (all system roots start
  expanded, so the tree is longer).
- Default scene: +51 KB (desktop about 10.7 MB of 11 MB).
- Tests: importer namespace test; e2e for menisci with the skeleton, the two toggles off by
  default with nothing downloaded, ligaments loading on their own and found by their Latin name.
