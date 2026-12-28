# ADR 0027: The male reproductive system from Z-Anatomy

- **Status:** Accepted (owner, 2026-12-24: "Male reproductive system, from Z-Anatomy"). The
  prostate choice is pending.
- **Date:** 2026-12-24

## Provenance and licence, part by part

Z-Anatomy's README credits four outside models: the brain (Brainder and the white-matter model,
University of Washington), the cranial nerves (University of Dundee, CC BY 4.0), the inner ear
(Dundee, CC BY-NC-SA 4.0) and the kidney (Lissie Cowley, CC BY-NC 4.0). Everything else is
BodyParts3D, mixed and modified by Z-Anatomy (its in-file licence text), shared under CC BY-SA 4.0.

| Part (Z-Anatomy)                                   | Origin                                                       | Licence                  |
| -------------------------------------------------- | ------------------------------------------------------------ | ------------------------ |
| Testis, epididymis, seminal gland (left and right) | BodyParts3D (is-a tree: testis, epididymis, seminal vesicle) | CC BY 4.0 → CC BY-SA 4.0 |
| Prostate                                           | BodyParts3D (prostate)                                       | CC BY 4.0 → CC BY-SA 4.0 |
| Corpus cavernosum, corpus spongiosum, glans penis  | BodyParts3D                                                  | CC BY 4.0 → CC BY-SA 4.0 |
| Ductus deferens, ejaculatory duct (left and right) | Z-Anatomy's own bevelled curves (not in BodyParts3D)         | CC BY-SA 4.0             |

None is credited to an outside model, so nothing was left out.

## Decisions

- **Catalog:**
  - Z-Anatomy's "Genital systems.g" group becomes `hs.sys.reproductive` (TA2 name "Genital
    systems").
  - Male genital system → internal genitalia and external genitalia (penis).
  - 14 meshes, 5 groups, 5 left/right pairs, TA2 24/24.
  - "Seminal gland" (TA2) has "Seminal vesicle" as a synonym (BodyParts3D/FMA name), through a new
    importer option, `synonyms`.
- **Presets** (natural, muted tones like the other organ presets):
  - `gland` for the prostate, seminal glands and epididymides;
  - new `erectile-tissue`, `testis` and `genital-duct`. The duct colour is paler and cooler than the
    urinary tract, so the ductus deferens and ureter look different.
- **Shared structure:** the male urethra (HuBMAP: the urethra group, prostatic urethra and other
  parts) belongs to both the urinary and reproductive systems (`alsoSystems` in the organ
  importer). It is not duplicated. The urinary chunk is tagged with both systems, so it loads with
  either.
- **Scrotum:** Z-Anatomy has no scrotum object, but the continuous skin models it. It is a named
  region of the skin.
  - **Measured:** the skin within 15 mm of the testes and epididymides; centre (0, 0.746, 0.053) m,
    radius 56 mm.
  - New region options: `otherExport`, `contact` and `hostOnly`.
  - It carries a note that its extent is approximate. Name from TA2.
- **The body is stated:** this body is an adult male. Each species variant can now carry a
  description, shown in Help under "About this model". A female body is a future project that
  needs its own body model (D-07, `docs/source-report-reproductive-lymphatic-endocrine.md`).

## Checks

- **Winding:** all 14 meshes face outward (positive signed volume).
- **Open edges:** only on the glans (6 edges), as in the source.
- **Overlaps:** small, at contact surfaces:
  - the prostate against the pelvic floor muscles: 20 % of its vertices, at most 2.7 mm;
  - the seminal glands and ejaculatory ducts against the rectum wall: up to 20 %, at most 2.3 mm;
  - the crura of the corpus cavernosum against the pubic arch: 3.7 %, 3.2 mm.
- **Prostate against our urethra:** only 7 % of our prostatic urethra lies inside Z-Anatomy's
  prostate, which sits about 20 mm lower. Z-Anatomy modelled it around its own bladder and urethra,
  which we don't use (ours are HuBMAP's).
- **Distal urethra (known issue):** HuBMAP's "Urethra (other parts)" is only 27 % inside
  Z-Anatomy's corpus spongiosum and glans, and ends 9 mm below the glans. The two sources' penis
  and urethra don't match. Options for the owner are listed in PROGRESS.

## Prostate comparison (owner to choose)

HuBMAP's prostate set was placed with the same "lower" frame as our bladder and urethra: L4, L5,
the sacrum and both hip bones, translation plus uniform scale 0.9016. No deformation.

| Measure                         | HuBMAP prostate                                                                     | Z-Anatomy prostate (in use) |
| ------------------------------- | ----------------------------------------------------------------------------------- | --------------------------- |
| Our prostatic urethra inside it | 64 %                                                                                | 7 %                         |
| Inside the bladder or rectum    | 0.1 % (1 mm) / 0 %                                                                  | 0 % / 0 %                   |
| Inside the pelvic bones         | 0 %                                                                                 | 0 %                         |
| Size (w × h × d)                | 27 × 32 × 28 mm                                                                     | 35 × 23 × 33 mm             |
| Triangles                       | 140 k (would need simplifying)                                                      | 2.8 k                       |
| Zones                           | central, peripheral and transition zones, fibromuscular stroma, utricle, colliculus | one mesh                    |

- **Recommendation:** HuBMAP's prostate. It surrounds our prostatic urethra and comes from the
  same source and frame as our bladder. It would be simplified to about 15–20 k triangles.
- **Comparison:** `.cache/perf/review/prostate-comparison.png`.

## Known gaps

- **Bulbourethral glands:** in none of Z-Anatomy, BodyParts3D or HuBMAP.
- **Coverings of the spermatic cord and the tunica vaginalis:** not modelled.
- **Scrotum:** a skin region only, with no separate layers.

## Owner decisions (2026-12-24, later)

- **Prostate: HuBMAP's** (organ set `prostate`). It is placed with the same "lower" frame as our
  bladder and urethra, joins "Male internal genitalia" as a "Prostate" group with its zones,
  utricle, colliculus and ducts, and replaces Z-Anatomy's.
  - **Simplified on import** with a 2,000-triangle cap per part (new `maxPartTriangles`;
    meshoptimizer with borders locked; error at most 0.04 mm): 140 k → about 20 k triangles.
  - **Clearance:** bones, rectum and bladder dome 0 %; bladder base 0.3 % (1 mm).
- **Seminal glands and ducts (shown to the owner before any replacement):** Z-Anatomy's sit as
  low as its prostate did.
  - **Z-Anatomy:** the ejaculatory ducts end 17 mm from the seminal colliculus, 0 % inside the
    prostate; the seminal glands are 25 mm from the bladder.
  - **HuBMAP** (same frame): the ejaculatory ducts end 1 mm from the colliculus, 36 % inside the
    prostate; the seminal vesicles are 2.4 mm from the bladder and 0.2 mm from the prostate.
  - **Vas deferens:** HuBMAP's runs the full path and comes within 5.2 mm of our (Z-Anatomy)
    epididymis.
  - **Comparison:** `.cache/perf/review/ducts-comparison.png`. Not replaced yet.
- **Urethra:** the owner's test was to keep HuBMAP's prostatic and membranous parts and take the
  spongy part from Z-Anatomy's own urethra curve, with no deformation. **It failed:**
  - where both enter the bulb of the corpus spongiosum, their centres are 5.2 mm apart (limit 3 mm)
    and their directions differ by 25°;
  - the closest approach anywhere (1.8 mm) is in the shaft, where HuBMAP's urethra is partly
    outside the penis.
  - **Fallback applied:** HuBMAP's "Urethra (other parts)" is divided by whole triangles (new
    `splitParts`; nothing moves or is added) at a plane 2 mm inside the glans, perpendicular to the
    urethra. The 382-triangle end beyond the glans is its own part, hidden by default.
  - Both pieces carry notes. A known limitation.

## Seminal glands, ejaculatory ducts and ductus deferens (owner, 2026-12-24)

- **HuBMAP's seminal glands and ejaculatory ducts** replace Z-Anatomy's. They are in the prostate set,
  with the same frame.
  - **Seminal glands:** one piece in the source, divided at HuBMAP's own midline (the colliculus,
    x = −0.006 m) by whole triangles. Each side carries a note that the boundary is approximate.
  - **Ejaculatory ducts:** two separate pieces, assigned left and right (new `splitIslands`).
  - **Search:** "Seminal vesicle" stays a synonym (new organ-set `synonyms`).
  - **IDs:** the set's IDs are now `hs.genital.*`. They were never released.
- **Ductus deferens:** Z-Anatomy's is kept from the epididymis. HuBMAP's end part was to be used
  only where the two meet within 3 mm in a continuous direction.
  - **Left:** they meet (2.0 mm, 17°).
  - **Right:** they don't (5.4 mm at best, crossing at 90°).
  - **So nothing is spliced yet**, and the options went to the owner:

    | Option                        | Left                                                    | Right                                                  |
    | ----------------------------- | ------------------------------------------------------- | ------------------------------------------------------ |
    | A. Z-Anatomy's whole (in use) | ends 19.6 mm from the seminal gland                     | ends 9.8 mm from the seminal gland                     |
    | B. HuBMAP's whole             | meets the gland (0.5 mm); 18.0 mm gap at the epididymis | meets the gland (0.2 mm); 5.2 mm gap at the epididymis |
    | C. Splice where they meet     | possible (2.0 mm, 17°)                                  | no join point: A or B                                  |

  - HuBMAP's vas deferens is left out, so there are never two copies.

## Urethra and ductus deferens, final (owner, 2026-12-24, later)

### Urethra: HuBMAP prostatic and membranous parts, Z-Anatomy spongy part

- **Checked first:** Z-Anatomy's own urethra, beyond the plane where it enters the bulb of the corpus
  spongiosum (point (−0.005, 0.807, 0.004) m, normal (0.03, −0.54, 0.84)), has a 202 mm
  centreline. Only its last 3.5 mm is outside the corpus spongiosum and glans, at most 0.25 mm, at
  the external orifice; it ends 2.8 mm from the lowest point of the glans. So it was used.
- **Its wall** reaches about 1 mm outside the thin corpus spongiosum along the shaft, and up to
  2.6 mm where it enters the bulb from above (0.7 % of its volume; `pnpm assets:check:containment`).
- **HuBMAP:** "Urethra (other parts)" is cut at the same plane (whole triangles). The part beyond it,
  the spongy part, is left out entirely with its slivers (new organ-set option `drop`). The rest
  runs from the prostate apex to the bulb: **"Membranous part of male urethra"** (TA2).
- **Z-Anatomy:** its urethra is cut at the same plane in the exporter (new explicit `plane` for
  `splitMeshes`). The far half is **"Spongy urethra"** (TA2), hung under the urethra group
  of the urinary tree (new option `adopt`), in both systems. The near half is not imported.
- **Gap:** their centres are about 5 mm apart where they meet (closest surfaces 0.8 mm). Both
  parts carry a note; a known limitation. The old hidden "end beyond the glans" part is gone.

### Ductus deferens: option C

- **HuBMAP labels its two ducts the wrong way round.** In its own frame +x is the subject's left
  (its kidney, ureter and ilium labelled L lie at +x), but `VH_M_vas_deferens_L` lies at mean
  x −0.027 m and `_R` at +0.031 m. The new organ-set option `swapSides` corrects them by position.
  Every "left" and "right" below is by position. On the owner's review list.
- **Left, spliced:** Z-Anatomy's duct from the epididymis to where the two meet (centrelines
  2.0 mm apart, 17°), then HuBMAP's end part to the seminal gland.
  - **Splice point:** (0.0405, 0.8885, 0.043) m, normal (0.72, −0.17, 0.66), their mean direction.
  - **Local cut:** both tubes cross that infinite plane again lower down (Z-Anatomy's cord in two
    small places, HuBMAP's in a 416-face stretch). So both cuts separate faces only within 6 mm of
    the point, and the rest follows by connectivity (`localSplit.ts`; `radius` in the Blender
    exporter). Z-Anatomy's cut end is capped flat; HuBMAP's is cut by whole triangles.
  - **Result:** the cut ends' surfaces are 1.5 mm apart. HuBMAP's end part, "Ductus deferens, end
    part (left)", hangs under the "Ductus deferens" pair. Both pieces carry a note that the join is
    approximate.
  - **Clearance of the end part:** no bone, bladder, small intestine, obturator internus or psoas.
    It lies against the rectum (8 % of its vertices, at most 1.7 mm) and sigmoid colon (5 %,
    1.3 mm), and touches the left ureter where it crosses it (centre 0.3 mm above and in front of
    the ureter's surface).
  - **Seen in the screenshots:** HuBMAP's end part is much thinner than Z-Anatomy's duct and dips
    about 2 cm before it reaches the bladder. That is the source geometry.
- **Right, Z-Anatomy's kept.** HuBMAP's whole right duct was checked for the owner's path (from the
  epididymis, through the inguinal canal, over the ureter, behind the bladder) and passes through
  our (Z-Anatomy) ileum: 5.1 % of its surface, up to 7.9 mm deep. So it fails the rule, and
  Z-Anatomy's right duct stays whole.

  | Right duct        | Bone          | Ileum         | Testis, epididymis | Ureter                  | Behind the bladder | Ends                                       |
  | ----------------- | ------------- | ------------- | ------------------ | ----------------------- | ------------------ | ------------------------------------------ |
  | HuBMAP (not used) | 0 %           | 5.1 %, 7.9 mm | 0 %                | touches at the crossing | yes                | 6.0 mm from epididymis, 0.1 mm from gland  |
  | Z-Anatomy (used)  | 0.3 %, 0.8 mm | 2.3 %, 3.4 mm | starts inside them | 7.2 mm away             | yes                | 0.1 mm from epididymis, 10.4 mm from gland |
  - **Known limitation:** the right duct ends about 10 mm short of the seminal gland (the 5.2 mm
    figure belonged to HuBMAP's duct at the epididymis, which is not used). Noted on the duct.

- **Fixed on the way:** split halves in the Blender exporter now keep the source's materials, so
  the material rules classify them like the whole object. The left duct had briefly turned
  erectile-tissue pink; the caecum and sigmoid colon presets are unchanged.

## Final (owner review 6, 2026-12-24)

- **HuBMAP's swapped duct labels:** the owner confirmed the correction by position. The record
  stays here; the organ set no longer imports either HuBMAP duct.
- **Left ductus deferens: Z-Anatomy's whole duct, as on the right.**
  - **Thinness:** in the source. HuBMAP's left duct is about 0.3 mm in radius for most of its
    length (1 mm near the gland), measured on the local axis of the tube; our import matched it
    exactly, so simplification was not the cause. Z-Anatomy's duct is about 1.0 mm.
  - **Redraw test:** a 1 mm tube swept along HuBMAP's own centreline (path unchanged). The path
    turns back on itself (157° and 123° between 1.5 mm steps) before the bladder, so the redrawn
    tube still looked kinked. Comparison: `.cache/perf/review/ductus-left-test.png`.
  - **Known limitation:** the left duct ends about 20 mm short of the seminal gland, the right one
    about 10 mm. Both are noted on the ducts.
- **Urethra tip:** Z-Anatomy's urethra ended square to the tube while the glans surface there is
  tilted 37°, so a small stub stuck out underneath. It is now trimmed flush, with a local cut along
  the glans surface (the glans's local plane at the opening, 0.3 mm inside it). The exporter's
  splits can now chain (cut the spongy part from the urethra, then trim it).
