# ADR 0029: The lymphatic system from Z-Anatomy

- **Status:** Accepted (owner, 2026-12-24)
- **Date:** 2026-12-24

## Provenance and licence

- **Source:** all 163 objects come from Z-Anatomy's "Lymphoid organs.g" (collection "6: Lymphoid
  organs").
- **Licence:** Z-Anatomy's README credits outside models only for the brain, cranial nerves, inner
  ear and kidney. None of these objects is among them, so all fall under CC BY-SA 4.0. Nothing
  was left out.
- **BodyParts3D** has only the spleen and thymus. The lymph nodes and tonsils are Z-Anatomy's own
  work. Five pelvic nodes are geometry-nodes objects and come in through the exporter fix.

## Decisions

- **Contents:** about 158 lymph nodes, the spleen, the thymus (left and right lobes) and the
  palatine tonsils. 163 meshes, 45 groups, 54 left/right pairs, TA2 259/262, all closed.
- **Tree:** the source's own regional groups: lymph nodes of the head, neck, upper limb, thoracic,
  abdominal, pelvic and lower limb, each with named node groups inside.
  - Nodes Z-Anatomy marks as inconstant keep its parentheses (e.g. "(Proximal deep inguinal
    node)").
- **Presets:**
  - `lymph-node`: lymphatics green (CLAUDE.md §3.4), also used for the tonsils;
  - `spleen`: dark plum red;
  - `thymus`: pale.
- **Shared:** the thymus also belongs to the endocrine system (`alsoSystems`, ADR 0028).
- **System note:** the root ("Lymphoid organs") says the lymphatic vessels are not modelled.
  Importer notes can now target groups.

## Checks

- **Spleen against:**
  - the stomach: 4.2 % of its vertices inside, at most 1.3 mm (they border each other);
  - the left kidney (HuBMAP), left ribs 9–11, diaphragm, transverse and descending colon: 0 %.
- **Nodes against nearby vessels:**
  - 80 of 158 nodes touch a vessel (more than 2 % of their vertices inside), almost all by less
    than 2 mm. Nodes lie along vessels.
  - **Deeper, in the source:** the intermediate common iliac nodes are 70 % inside the left common
    iliac vein (6.6 mm), and the lateral aortic nodes 25 % inside the inferior vena cava (4.1 mm).
    These are known limitations, and nothing was moved.

## Known gaps

- **Lymphatic vessels:** the thoracic duct, cisterna chyli, lymphatic trunks and right lymphatic
  duct. They are in no free source (Z-Anatomy, BodyParts3D, HuBMAP).
- **Tonsils:** the lingual and pharyngeal tonsils are not modelled.
