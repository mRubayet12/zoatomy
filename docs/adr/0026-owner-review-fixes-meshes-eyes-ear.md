# ADR 0026: Owner review fixes: mirrored meshes, eyes, auricle, brainstem strands, selection, phone framing

- **Status:** Accepted (owner review items 6–15, 2026-12-23; done 2026-12-24)
- **Date:** 2026-12-24

Every fix below uses source geometry only. Nothing was modelled or invented.

## Mirrored Z-Anatomy objects were exported inside-out (items 7, 9, 10)

- **Cause:** most left-side (`.l`) Z-Anatomy objects are mirrored copies (world-matrix determinant
  −1). The exporter baked their transform into the vertices without reversing the face winding, so
  the faces pointed inwards. Materials draw front faces only, so the far, inner side showed.
- **Seen as:**
  - the hole in the left mastoid (item 7);
  - the left eye's missing layers (item 9);
  - the left eyebrow "buried" in the skin (item 10).
- **Fix:** `export_system.py` reverses the faces of every mirrored object after baking. All
  Z-Anatomy systems were re-imported. A signed-volume check now finds every closed left mesh
  pointing outwards like its right twin: skeleton 118/118, muscles symmetric (except open sheets),
  skin all outward.

## Eyes (item 9)

- **Two damaged left-eye parts in the source:**
  - the left zonular fibres evaluate to a 0.2 mm speck;
  - the left retina is scaled 0.751, so it no longer fits its eye.
- **Fix:** both are rebuilt as exact mirror images of their right twins (`mirrorFrom` in
  `sources/z-anatomy.yaml`). Recorded as a modification for the owner's review.
- **Pupils:** a ray through the pupil passes the cornea, then the lens. The cornea is drawn at 25 %
  opacity, the picking threshold, and used the pale "clear media" preset (#DCEAF0), which greyed the
  pupil. Two new presets fix it:
  - `lens`: dark and glossy;
  - `cornea`: a dark, glossy veil at the same opacity, so it stays clickable.
- **Result:** pupil pixels went from (131, 138, 139) to (68, 71, 74), and the iris now shows its
  brown.

## Auricle (item 11)

- **Source:** the external ear is in Z-Anatomy's skin collection ("Auricular region.g": helix,
  antihelix, concha, lobule and others; about 2.2 k triangles of open tiles). An earlier note that
  called it a licence gap was wrong, and it has been corrected.
- **Cause:** the skin fuse (ADR 0012) voxel-remeshes tiles into a closed surface. A remesh needs
  closed volumes, so the ear's thin open folds vanished. Only the outer flange stayed, around a hole.
- **Fix:** a new merge mode, `mode: join`, for the auricle:
  1. the tiles are joined and their seams welded (0.2 mm);
  2. one Catmull-Clark level is applied;
  3. a 1 mm solidify closes the sheet.
- **Even offset is off:** at sharp corners it produced spikes reaching 26 cm.
- **Result:** 27 k triangles per ear, bounds matching the source tiles.
- **Name:** "Auricle", TA2, Latin _Auricula_.

## Brainstem and spinal cord (item 6)

- **The gap is a source limit.** The HuBMAP medulla ends at the foramen magnum (1.556 m), which is
  correct. Z-Anatomy's spinal cord starts at 1.544 m. The 12 mm between them was filled by
  Z-Anatomy's medulla, which is left out with its brain (licence, D-10).
- **The loose strands** were Z-Anatomy objects that run inside that excluded brainstem, now left
  out:
  - the central canal's continuation ("Central canal'");
  - the accessory nucleus;
  - the "Sensory root of trigeminal nerve" midline ribbon (in fact the spinal trigeminal tract).
- **Kept:** the cord's own central canal and the real nerve roots.
- **The gap itself stays** and is listed as a known gap, with options for the owner.

## Brain placement check (item 8)

- **Which screenshot is current:** `closeup-brain-tlat`. `closeup-brain-lat` came from a build
  before the brain was fitted.
- **Measured on the current build:**
  - **Cerebellum below the tentorium:** 99.8 % of its vertices over the tentorium's footprint. The
    rest are within 2.3 mm.
  - **Cerebrum above the tentorium:** 96.7 % of its vertices over the footprint. 3.3 % dip below it,
    by 3.7 mm at the median and 8.2 mm at p90. These are the underside of the occipital and temporal
    lobes (lingual, fusiform and inferior occipital gyri). A few points near the tentorium's
    lateral edge reach 40 mm. That is where the temporal lobe drops into the middle cranial fossa,
    outside the tentorium.
  - **Skull crossing:** at most 0.17 % of sampled brain vertices lie inside any skull bone (the
    occipital), up to 3.8 mm; the temporal bones 0.06–0.09 %; the others ~0. These are contacts,
    not crossings.
- **Not changed:** the HuBMAP brain against the Z-Anatomy tentorium. Moving either would be a
  deformation. Left for the owner's review.

## Selection colour (item 12)

The selection tint now uses the structure's own colour, with only 5 % accent, at 0.16 emissive
intensity. Before, it was the accent at 0.22, which washed organs out to grey. The outline still
marks the selection. A unit test keeps the liver's selected hue within 0.05 of its base hue.

## Phone framing (item 15)

On the phone layout held upright, the default and predefined views now fit the visible bounding box
as seen from the view direction, not the bounding sphere. A standing body fills the screen height.
Desktop and tablet keep the sphere fit, even when their viewport is taller than wide, so the visual
baselines are unchanged.

## Hover, label and selection (item 13) and AO (item 14)

See ADR 0025.

## Tooling

- **`perf/review.spec.ts`:** before and after shots per item.
- **`perf/compare.spec.ts`:** side-by-side images.
- **`perf/pelvis-labels.spec.ts`:** a labelled pelvis view. Labels are drawn onto the screenshot
  until FR-EXP-06 exists.
- **`perf/bvh-cost.spec.ts`:** the cost of the picking BVH prebuild.

## Owner review 2, part C (2026-12-24)

- **Exporter audit (C4):** every object in our finished systems' source collections was checked.
  - **Missing anatomy found, now restored:** 14 tendon sheaths (intertubercular; flexor pollicis
    longus; flexor carpi radialis; extensor carpi ulnaris; extensor digiti minimi; extensor
    pollicis longus; extensor hallucis longus; left and right). Their surfaces are made by a Skin
    modifier on an edge skeleton, so the base meshes have no faces. Licence: Z-Anatomy CC BY-SA 4.0,
    like the rest of the muscular system. They get TA2 names, the `synovial` preset, and closed
    meshes.
  - **The exporter** now judges any face-less mesh with an active modifier by its evaluated mesh.
    It writes every skipped object, with its reason, to the import summary ("Skipped by the
    exporter"); label texts and anchors are counted, everything else is listed.
  - **Not anatomy, correctly skipped:**
    - label texts and anchors (about 1,500 skeletal, 210 muscular, 81 cardiovascular, 253 nervous,
      92 respiratory, 173 digestive);
    - the hidden group-label meshes ("Skeletal system.g" and others);
    - helper curves (ciliary body, zonule and oesophagus profiles);
    - reference lines of the eyeball (axes, equator, meridians);
    - a one-face label anchor ("Pharynx.j").
  - **Correctly excluded:** the two solitary-tract nuclei (inside the excluded brainstem).
  - **Elsewhere in the source:** 705 muscle attachment areas ("2: Muscular insertions"), for
    typed origin and insertion relations later (FR-REL-02).
  - **No nested collections:** none exist, so the exporter's direct-objects loop misses nothing.
- **Eyes (C5):** the toothed ring between the iris and the sclera is the zonular fibres, an array
  of fins.
  - The source has no ciliary-body surface (only a helper curve) and no separate limbus.
  - The sclera opening is wider than the iris, and the fibres reach out to 8.2 mm against the
    iris's 7.2 mm. So they show from the front exactly as in Z-Anatomy (front render of the
    source).
  - Not changed; a display-only fix is suggested to the owner.
- **Pylorus (C6):** the stomach and duodenum base meshes meet exactly. The source's Subdivision
  modifier on the stomach (none on the duodenum) pulls the pyloric rim in by 1.4–2.9 mm, and
  Z-Anatomy shows the same gap. A known limitation.
- **Taeniae coli (C7):** they touch the colon all along (closest approach 0.1–0.3 mm per 1 cm
  slice in the raw export). The band spans the dips between haustra, as in the source.
  Simplification is not involved (the close-up shows full detail), so nothing was changed.

## Zonular fibres (owner decision, 2026-12-24)

- **Hiding them** left a pale ring around the iris. The first solid surface there is the front of
  Z-Anatomy's vitreous body; making it translucent showed another pale layer behind it, so that
  change was reverted.
- **Now:** they show in a dark pigment colour in the normal view (preset `zonule-pigment`) and take
  their natural colour (`ligament`) when isolated, through a new preset field, `isolatedPreset`.
  - An isolated mesh with a swapped preset draws on its own, outside the batches.
  - The content build checks the field.
- **What remains:** the pale vitreous still shows between the dark fins, so the ring reads as
  stripes. On the owner's list.

### Update (owner, 2026-12-24, later)

- **The vitreous body** is drawn dark too (preset `vitreous-dark`), like the pupil. With the dark
  fibres it now reads as one dark limbal ring, with no pale gaps.
- **Natural colours** return when a part is **selected or isolated**. The preset field is now
  `naturalPreset`, renamed from `isolatedPreset`.
- **Both eyes match** (the left eye's damaged parts are mirrored from the right; see above).

### Pale sliver and pupil edge (owner, 2026-12-24, later)

- **Found by hiding parts one at a time from one camera** and hovering points (`perf/eye-probe.spec.ts`):
  the pale crescent above the iris, inside the dark ring, is the **iris's own rolled outer rim**. Its
  clearcoat (roughness 0.2) caught a bright highlight there at grazing angles (up to 229/255).
- **Fix:** the iris preset is matte (roughness 0.6, no clearcoat). The rim now reads brown (at
  most 161/255 at the brightest point, against 229). The cornea keeps the eye's gloss and the
  catchlight. Both eyes checked.
- **Tried and reverted:** a dark anterior chamber. It made no difference.
- **Flat edge at the bottom of the pupil:** in the source. Z-Anatomy's iris rim has no vertices
  there in both eyes, so one long straight edge cuts across. The raw export and the built chunk
  are identical (pupil radius 1.52–1.60 mm all round except 1.65–1.79 mm in the two 15° bins at the
  bottom). Simplification did not cause it, so it was not changed. A known limitation.

### Pale sliver, again (owner review 7, 2026-12-25)

- **Still there after the matte iris.** Hidden one at a time from the review camera
  (`perf/eye-parts.spec.ts`, mean brightness of the patch): only hiding the **iris** removes it
  (the cornea, vitreous and zonular fibres change the patch, but the crescent stays).
- **Cause:** the ordinary (dielectric) highlight on the iris's rolled rim at a grazing angle, which a
  matte surface still has.
- **Fix, material only:** a new preset field `specular` (MeshPhysicalMaterial `specularIntensity`,
  0–1, default 1); the iris has `specular: 0`. The crescent is gone in both eyes; the cornea keeps
  the catchlight.

## Owner review 8 (2026-12-26): the dark ring between the iris and the white of the eye

- **No source part is hidden or too transparent.** Z-Anatomy has no ciliary body mesh (only a
  hidden curve). Its sclera's front opening has a radius of 6.8 mm, its iris 6.46 mm, so a 0.35 mm
  ring shows what lies behind: the zonular fibres (drawn dark, as decided in this ADR), whose front
  edge also sits 0.1 mm in front of the iris's outer 0.2 mm. The right eye is the same (the left
  zonular fibres are a mirror of the right). Not changed; listed for the owner.

## Revision (owner review 9, 2026-12-26)

- **Zonular fibres** are no longer drawn while their eye's iris and sclera are drawn fully opaque
  and nothing is cut (they read as black spikes around the iris); drawn when the iris or sclera is
  hidden, see-through or cut, or when the fibres are selected, searched or isolated (species
  `displayHidden`, ADR 0042). A plain dark ring remains where the ciliary body would be.
