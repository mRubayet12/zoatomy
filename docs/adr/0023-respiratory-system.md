# ADR 0023: The respiratory system from Z-Anatomy

- **Status:** Accepted (source choice made by Claude under D-10 "compare per system"; on the owner's
  review list)
- **Date:** 2026-12-23

## Context

Both sources have a respiratory system.

- **Z-Anatomy** (CC BY-SA 4.0):
  - five smooth lung lobes with clear fissures and the cardiac notch;
  - the trachea and 28 named bronchi down to the segmental bronchi (BI–BX), as bevelled curves;
  - the pleura, the epiglottis and the nasal mucosa.
- **HuBMAP HRA v2.0** (CC BY 4.0):
  - lungs split into the 18 bronchopulmonary segments, but coarse: 19 k triangles for both lungs,
    open shells with gaps between parts;
  - a realistic tracheobronchial tree with cartilage rings (255 k triangles);
  - laryngeal cartilages.

Both were rendered side by side in headless Blender (Workbench, anterior view).

## Decisions

- **Source: Z-Anatomy for the whole system.** Its lungs are clearly better.
  - **Why Z-Anatomy's bronchial tree:** HuBMAP's tree is more realistic, but Z-Anatomy's sits in its
    own lungs by construction, so there's no registration error. Every bronchus also has a standard
    segmental name with a TA2 match (46 of 46 entries), and it costs about 100 k triangles instead
    of 255 k.
  - **Possible upgrade:** HuBMAP's tree, with a "points inside our lungs" refinement in the organ
    importer (ADR 0022). That is a configuration change plus that refinement mode.
  - **Not used:** HuBMAP's coarse lung segments. HuBMAP's larynx isn't needed either: Z-Anatomy's
    laryngeal cartilages are already under the skeletal system (on the review list since Phase 1).
- **Export:** Z-Anatomy files some respiratory objects under other collections; the epiglottis is
  under "Digestive system". So the whole "8: Visceral systems" collection is exported, and a new
  `onlyUnderRoot` option keeps only objects under `Respiratory system.g` and the pleura's
  `Thoracic cavity.g`.
  - Group chains are now cut at the system root, because Z-Anatomy has a "Visceral systems.g" group
    above it.
  - Both changes are unit-tested.
- **Tree:**
  - Respiratory system → Lungs (left/right → lobes);
  - Tracheobronchial tree (trachea; bronchi);
  - Larynx (epiglottis);
  - Nose (nasal mucosa);
  - Thoracic cavity (pleura).
- **Visibility:** the pleura starts hidden (`defaultHiddenNodes`), because it wraps the lungs like
  the fasciae wrap the muscles.
- **Looks:**
  - Bronchi become tubes with the same radius-based resolution as vessels and nerves.
  - New presets: `lung` (soft rose), `airway` (pale cartilage cream) and `pleura`.
  - Chunk `respiratory.lungs`: 1.18 MB, 211 k triangles, with LODs.
- **Floor shadow (found while checking this system):** the soft floor shadow sat under the lowest
  _loaded_ structure. A system shown on its own therefore got a dark "floor" right under it; under
  the lungs it looked like two black discs. Species can now declare `anatomicalFrame.floor`
  (humans: 0, the soles, ADR 0002), and the shadow sits there, so floating organs cast none. Species
  without it keep the old behaviour. The default view and the visual baselines are unchanged.

## Measurements (M4, auto tier = High, DPR 2)

| Scene                          | Triangles | Draw calls | True cost p95 | Vsync p95 |
| ------------------------------ | --------- | ---------- | ------------- | --------- |
| All seven systems              | 4.55 M    | 66         | 11.4 ms       | 17.1 ms   |
| Skeleton + respiratory (AO on) | 0.77 M    | 21         | 13.5 ms       | 17.5 ms   |

- **Default scene unchanged:** desktop 9.6 MB, 2.0 s; phone 4.2 MB, 4.4 s.
- **Other budgets:** GPU memory 742 MB with everything loaded; search p95 15.6 ms.

## For the owner's review

- **Source choice:** Z-Anatomy's schematic tubes or HuBMAP's realistic tree. Renders are in the
  session notes.
- **Bronchus laterality:** "Left main bronchus" and "Right main bronchus" show laterality "midline":
  their meshes start at the carina and cross the midline. That's the existing rule (the side comes
  from a `.l`/`.r` suffix or the geometry), and the names already carry the side.
- **Segment slots:** the lobes carry material slots "Lung-1" … "Lung-9", and the bronchi
  "Bronchi-1" … "Bronchi-8". They appear to mark the bronchopulmonary segments, and could become
  selectable segments later. Not used yet.
