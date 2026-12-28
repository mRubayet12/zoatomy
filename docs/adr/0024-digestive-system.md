# ADR 0024: The digestive system from Z-Anatomy, with its gaps filled without new geometry

- **Status:** Accepted (owner decision, 2026-12-23: "Z-Anatomy throughout, no deformation of HuBMAP
  organs; fill the gaps; don't invent geometry")
- **Date:** 2026-12-23

## Context

HuBMAP HRA v2.0 has realistic, complete abdominal organs: liver with capsule and segments,
pancreas, biliary tree, small intestine with the ileum, and colon with the caecum, rectum and
flexures. Placed with the same spine and pelvis frames as the urinary system (ADR 0022), most of
them don't fit our body:

| HuBMAP part        | In front of our abdominal wall's inner surface |
| ------------------ | ---------------------------------------------- |
| Pancreas, duodenum | 0 %                                            |
| Gallbladder, ducts | 2.6 %                                          |
| Liver              | 22 %, up to 46 mm                              |
| Jejunum and ileum  | 46 %, up to 58 mm                              |
| Colon              | 44 %, up to 67 mm                              |

The Visible Human man's abdomen is much deeper than the Z-Anatomy body's. A front-to-back squeeze
would have to be about 25 % on average and up to 50 % in places.

## Decision

**Z-Anatomy throughout**, as it fits our body exactly. Its gaps were then searched for in other
sources, in the order the owner set.

### Gap search

1. **Z-Anatomy itself:** no caecum, rectum, anal canal, separate ileum or flexure objects. The
   appendix and taeniae are there. There are no label anchors for these parts either.
2. **BodyParts3D** (CC BY 4.0; same body as Z-Anatomy):
   - **Licence:** re-verified on 2026-12-23 (licence page updated 2025-02-27).
   - **Download:** `partof_BP3D_4.0_obj_99.zip`, checksum in `assets-downloads/SHA256SUMS`.
   - **Fit:** BodyParts3D → our body was fitted on L1–L5, the sacrum and both hip bones (scale
     1.026, 3.8°, residuals 2–7 mm).
   - **Rectum:** BodyParts3D's rectum _is_ Z-Anatomy's "Sigmoid colon" mesh, reworked (typical
     surface distance 3 mm, centroids 7 mm apart). Importing it would duplicate geometry. See the
     review item below.
   - **Caecum:** only the small "ileocaecal junction" element (FJ2599). The caecum proper lies
     inside both sources' ascending colon.
   - **Ileum and jejunum:** present as many small pieces. Z-Anatomy's single tube is the better
     mesh to divide.
   - **Anal canal:** not in BodyParts3D.
   - **Result:** BodyParts3D adds no usable geometry, so it is not used and has no registry entry.
3. **Open 3D Anatomical Model:** unavailable. Every AnatomyTOOL page returned HTTP 503 on
   2026-12-23 (404 in Phase 1).
4. **HuBMAP rectum (owner's fallback):** not tested, because a rectum mesh exists (point 2).
   HuBMAP has no anal canal either.

### Gaps filled, all from existing geometry

- **Caecum:** Z-Anatomy's ascending colon reaches below the ileal entry. It is cut by the horizontal
  plane through the ileocaecal junction, which is the start point of the source's small-intestine
  curve, at 0.965 m. The part below (4.3 cm) is the caecum. Both pieces are closed, with capped
  cuts (`splitMeshes` in `sources/z-anatomy.yaml`).
- **Ileum and jejunum:** the source's one small-intestine curve (named "Jejunum") runs from the
  ileocaecal junction to the duodenojejunal flexure. It is split at the control point nearest
  three-fifths of its length from the ileocaecal end (`splitCurves`), following the source below.
  Both pieces carry a note that the boundary is approximate.
- **Right and left colic flexures:** named **regions**, a new kind of catalog entry. A region is a
  named part of one or more meshes with no mesh of its own.
  - **Placement:** each centre and radius is measured where the two colon meshes meet: the vertices
    of each mesh within 5 mm of the other, plus a 10 mm margin.
  - **Right colic flexure:** (−0.073, 1.091, 0.028), radius 35 mm.
  - **Left colic flexure:** (0.082, 1.109, 0.023), radius 41 mm; higher than the right, as
    expected.
  - **Names:** TA2 names, with "Hepatic flexure" and "Splenic flexure" as synonyms.
- **Source for the caveats:** _Encyclopædia Britannica_ (1911), "Alimentary Canal", public domain,
  via Wikisource (`eb1911-alimentary-canal`). Quotes checked on 2026-12-23:
  - the jejunum is "the upper two-fifths", the ileum "the remaining three-fifths", and "there is no
    absolute point at which the one ends and the other begins";
  - the caecum is a blind sac "below the ileo-caecal junction";
  - "the rectum … begins in front of the third piece of the sacrum".
  - _Gray's Anatomy_ (1918) was the first choice, but no copy could be reached: Bartleby is retired
    and the UNSW mirror returned 503.

### New app and schema features

- **`kind: "region"`** with `region: { of, center, radius }`:
  - `leaves()` resolves a region to its host meshes, so highlight, isolate and visibility work
    unchanged; tree visibility and opacity act on the hosts.
  - Focus frames the region's own sphere.
  - The info panel shows "Region of" chips.
  - The content build checks that hosts exist and have meshes.
- **`notes`:** short caveats with their own sources, shown under "Note" in the info panel. Their
  sources join the structure's "Sources" list.
- **Importer:** `splitCurves`, `splitMeshes`, `regions` and `notes` in the Z-Anatomy config.
  - **Splits:** done in Blender (`export_system.py`).
  - **Regions:** measured from the raw export (`import/regions.ts`).
  - **Tests:** unit-tested (pipeline, schema, content build, web), plus an e2e test.
- **Liver segments:** Z-Anatomy has the whole liver _and_ its eight Couinaud segments, filling the
  same space. The segments start hidden (`defaultHiddenNodes`), so the two don't overlap on screen.
- **Presets:** `digestive-tract`, `liver`, `gallbladder` (the bile duct too). The pancreas and
  salivary glands use `gland`.
- **Chunk:** `digestive.organs`, 1.36 MB, 253 k triangles, 47 meshes and 2 regions; TA2 66/66.

## Measurements (M4, auto tier = High, DPR 2)

| Scene             | Triangles | Draw calls | True cost p95 | Vsync p95 |
| ----------------- | --------- | ---------- | ------------- | --------- |
| All eight systems | 4.64 M    | 72         | 11.1 ms       | 17.3 ms   |

- **Default scene unchanged:** desktop 9.6 MB, 2.0 s; phone 4.2 MB, 4.4 s.
- **Other budgets:** GPU memory 748 MB; search p95 17.5 ms.

## Known gaps (not filled; no geometry was invented)

- **Anal canal:** in none of Z-Anatomy, BodyParts3D or HuBMAP. The Open 3D Model was unreachable.
- **Sigmoid colon vs rectum:** resolved by the owner on 2026-12-23 (see "Owner review" below).
- **The jejunum–ileum boundary and the caecum's upper limit** are conventions, stated in notes.

## Owner review (2026-12-23)

- **Approved:** the digestive system as built.
- **Rectum:** Z-Anatomy's "Sigmoid colon" mesh is renamed **Rectum** (TA2, Latin _Rectum_,
  FMA14544 from BodyParts3D). The rename happens at export (`rename` in `sources/z-anatomy.yaml`),
  so it gets the ID `hs.canal.rectum`. A note says Z-Anatomy labels it differently.
- **Sigmoid colon:** the "Descending colon" mesh continues past the pelvic brim into the true
  pelvis.
  - **Evidence:** 29 % of its vertices lie below the brim, down to 0.871 m, curving to the midline.
    It touches the rectum mesh within 0.3 mm.
  - **Split:** at the pelvic brim, the plane through the sacral promontory (0.007, 0.951, −0.009)
    and the top of the pubic symphysis (0.010, 0.854, 0.045), measured from our skeleton
    (`import/landmarks.ts`). It is tilted 61° from horizontal.
  - **Result:** the pelvic part is the **Sigmoid colon** (7.7 k triangles, closed). It keeps the ID
    `hs.canal.sigmoid-colon`, which was never released, so it now names the right structure. A note
    says the boundary is approximate.
- **Still missing:** the anal canal (a known gap).
- **BodyParts3D files:** deleted after recording their provenance (below).

## Possible later upgrade: HuBMAP's abdominal organs

HuBMAP's realistic liver, pancreas, biliary tree and bowel could replace or join these if a
non-distorting fit is found. One example is a future body variant with a deeper abdomen.

- **Already in the organ importer** (ADR 0022 extensions, kept):
  - joining an existing system (`parent`);
  - leaving out subtrees (`excludeNodes`);
  - crosswalk part names (`partNames: crosswalk`);
  - frames blended by height;
  - a "nearest" column in the clearance report.
- **The tried configuration:** a group over `VH_M_digestive_system` with the urinary frames blended
  between L3 and L5, palatine tonsils excluded, and crosswalk names with overrides for "Liver
  segments", "Ligaments of liver" and "Minor duodenal papilla".
- **What it showed:**
  - The pancreas and duodenum fit as they are.
  - The stomach (Z-Anatomy) met the HuBMAP duodenum within 0.6 mm.
  - The liver, bowel and colon did not fit (table above).

## BodyParts3D: what was downloaded for the gap search (files deleted 2026-12-23)

Used only as evidence (no geometry ships). To reproduce, download from
<https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html>, version **BodyParts3D 4.0, part-of
tree**, `LATEST` folder; the archive's members are dated 2026-11-19, the archive was last
modified 2026-11-27. Licence CC BY 4.0, licence page updated 2025-02-27.

| File (under `https://dbarchive.biosciencedbc.jp/data/bodyparts3d/LATEST/`) | Size         | SHA-256                                                            |
| -------------------------------------------------------------------------- | ------------ | ------------------------------------------------------------------ |
| `partof_BP3D_4.0_obj_99.zip`                                               | 64,785,437 B | `1fba9424c85fafa28ccebf939fd4a6b36cce216f51ae5936f790b0419cccee11` |
| `partof_element_parts.txt`                                                 | 651,179 B    | `3f5f6df1028eb122b30de77c711597b6bb8e5541658e5985859fd228adbf88ea` |
| `partof_parts_list_e.txt`                                                  | 59,351 B     | `9224080557053e6f1322f1e13ab27f0ecde0db19bb3b505f0631afad230eeebd` |

Elements used for the comparison: rectum FJ2571, ileocaecal junction FJ2599, appendix FJ2565,
ascending/transverse/descending colon FJ2566/FJ2572/FJ2567, taeniae FJ2568–FJ2570; fit bones
L1–L5 FJ3157/FJ3159/FJ3162/FJ3165/FJ3168, sacrum FJ3393, hip bones FJ3288 (left), FJ3152 (right).

## Owner review 2 (2026-12-24): stomach, cuts and holes

- **Stomach opening:** the Z-Anatomy stomach has a **deliberate round cutaway window** in its
  anterior wall (a 156 mm boundary loop), filled in the source by a separate "Mucosa of stomach"
  object showing the rugae.
  - **Why it was missing:** that object is built by geometry nodes and has no base faces, so the
    exporter skipped it. The exporter now judges such objects by their evaluated mesh.
  - **Result:** the mucosa is restored as its own structure (TA2 _Tunica mucosa gastris_, preset
    `mucosa`), and the stomach looks as it does in the source. It is the only geometry-nodes object
    in the systems built so far; five pelvic lymph nodes come in with the lymphatic system.
  - **BodyParts3D alternative (not swapped, for the owner):** its stomach (FJ2564, FMA7148) is
    closed. It was placed with the existing rigid move and uniform scale, with no deformation.
    - Fit: centroid within 7 mm; surfaces 3.1 / 8.0 mm apart (p50 / p90), at most 27 mm.
    - Mesh: coarse, 1,810 triangles against 9,468, with visible facets.
    - Comparison: `.cache/perf/review/stomach-zanatomy-vs-bodyparts3d.png`.
    - The archive was re-downloaded for this check; its checksum matched the record above, and it
      was deleted again.
- **Cuts:** every cut (descending/sigmoid, ascending/caecum, jejunum/ileum) now gives both pieces
  the same edge vertices. Each piece also gets a flat cap, and smooth normals taken from the uncut
  surface. The flat cap has its own vertices in glTF, so the wall's cut edge is a locked border when
  lower-detail versions are made.
- **Jejunum and ileum:** the curve used to be split into two curves, and each half built its own
  tube with a fresh twist. Their end rings were rotated against each other, leaving a 0.4 mm jagged
  crack (the "tear" in the liver screenshots). The tube is now built once and cut at the
  control-point ring (ring k × resolution of the curve's grid).
- **Curve tubes:** coincident vertices are welded, which joins filled end caps to the tube.
- **Pinches at tight bends** of the small intestine are in the source: the curve bends more tightly
  than the tube's radius at about 80 places, at every resolution including the source's own.

## Owner decisions (2026-12-24)

- **Digestive system approved.**
- **Stomach:** keep Z-Anatomy's stomach with its mucosa. The stomach and the mucosa each carry a note
  that the round opening is a cutaway window in the source model, showing the mucosa, and not a
  natural opening. The stomach's note names its natural openings (cardiac orifice and pylorus,
  _Britannica_ 1911).
  - The mucosa is its own structure: found in search by "Mucosa of stomach" or _Tunica mucosa
    gastris_, and selectable in 3D (e2e test).
  - **Considered and not used:** BodyParts3D's closed stomach (FJ2564). It is coarse (1,810
    triangles), with the fit described above.
- **Brainstem gap** (nervous; ADR 0026): accepted as a known gap. The medulla (pyramidal part and
  tegmentum, both sides) and the white matter of the spinal cord each carry a note that they are
  continuous in the body, and that the gap is a limit of the source models (_Britannica_ 1911,
  "Brain" and "Spinal Cord").
