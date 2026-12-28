# ADR 0014: Nervous system without the brain and ear; sense organs (eye)

- **Status:** Accepted
- **Date:** 2026-12-18

## Context

Z-Anatomy's "7: Nervous system & Sense organs" holds:

| Part                                                         | Contents                                    |
| ------------------------------------------------------------ | ------------------------------------------- |
| Brain                                                        | 251 meshes, 668 k triangles                 |
| Spinal cord, meninges                                        | Meshes                                      |
| Peripheral nerves                                            | 246 bevelled curves, median radius ≤ 1.5 mm |
| Ganglia                                                      | Meshes                                      |
| Eye (sclera, cornea, lens, iris, retina, lacrimal apparatus) | Meshes                                      |
| Ear (vestibule, cochlea, tympanic membrane, auditory tube)   | Meshes                                      |

## Decisions

- **Brain left out** (owner rule, D-10): Z-Anatomy credits its brain to outside models (Brainder,
  a white-matter model) whose licences are unverified. The planned replacement is the HuBMAP/Allen
  brain (CC BY 4.0), as a separate import. All 248 brain objects are listed with the reason in the
  import summary.
- **Ear group left out:** it contains the inner ear (CC BY-NC-SA, University of Dundee), and which
  ear objects come from that model isn't documented. The whole group (8 objects) is excluded. The
  external ear (auricle) is part of the skin.
- **Importer:** `excludeGroups` (whole source groups, with a reason) and `materialPattern` in
  category rules (e.g. `^Nerve` for the source's Nerve-1…8).
- **Tissue classes from source materials:**
  - nerves yellow (§3.4);
  - spinal cord and tracts a soft neural pink-grey;
  - meninges pearl;
  - choroid plexus artery red;
  - eye: sclera white, iris brown, clear media pale and glossy;
  - lacrimal apparatus mucosa pink; lacrimal gland.
- **Nerves** use the size-based tube resolution from ADR 0013 (all in the 10- and 6-sided tiers).
- **Starting opacities** (data: `defaultNodeOpacity`): cornea 25 % and anterior chamber 20 %, so the
  iris shows. This generalises default node overrides (with `defaultHiddenNodes`). Presets restore
  them.
- **Chunks:** central (spinal cord, meninges) 1.3 MB, peripheral 1.25 MB, sense organs 0.9 MB.
  Hidden by default.
- **Preset:** "Nerves with the skeleton".

## Measurements (M4, DPR 2, all five systems shown)

| Metric                     | Value                                      |
| -------------------------- | ------------------------------------------ |
| Triangles                  | **5.90 M (budget 6 M)**                    |
| Draw calls                 | 54                                         |
| True cost p95 (High / Low) | 9.7 / 5.2 ms                               |
| p95 with vsync (High)      | 17.3 ms                                    |
| Download, all five systems | 27.4 MB (default scene: 6.1 MB, unchanged) |

## Consequences

- The desktop triangle budget is nearly used up (5.90 of 6 M). The Phase 4 systems (respiratory,
  digestive, urinary, reproductive, lymphatic, endocrine) and the HuBMAP brain need headroom.
  Options: a lower-detail version of the muscles when zoomed out (LOD, §6.10) or reduced tube
  resolution for the smallest vessels and nerves. Owner decision before Phase 4.
- Nerve thickness follows the source, where nerves are drawn thinner than real (e.g. sciatic
  nerve radius about 1 mm). Flagged for the owner's anatomy review.
