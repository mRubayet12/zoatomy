# ADR 0004: Structure IDs and the Z-Anatomy import

- **Status:** Accepted
- **Date:** 2026-12-18
- **Decisions:** D-08 (owner, 2026-12-17), D-10 (Phase 1 picks confirmed 2026-12-17)

## Context

Structure IDs are permanent once released (§7.4). The owner chose readable, namespaced IDs such as
`hs.bone.femur.l`, with FMA and TA2 codes stored in `externalIds`. The first real content is
Z-Anatomy's skeletal system, pinned at commit `4a317a3`.

## Decision

**ID format:** `hs.<namespace>.<slug>[.l|.r]`

- `hs.sys.<system>` for system roots (for example `hs.sys.skeletal`).
- `hs.group.<slug>` for hierarchy groups (for example `hs.group.bones-of-lower-limb`).
- `hs.<category>.<slug>` for structures. The category comes from the source: `bone`, `cartilage`,
  `tooth` or `sinus` (for example `hs.bone.femur.l`, `hs.cartilage.thyroid`, `hs.bone.vertebra-t8`).
  A trailing "bone"/"cartilage" and a leading "sinus of" are dropped from the slug.
- A left/right pair gets a parent group with the unsided ID (`hs.bone.femur`), as FR-NAV-06 requires.

**IDs are stored, not recomputed.** `assets-pipeline/mappings/z-anatomy-ids.yaml` maps each source
key (`object:<name>`, `group:<label>`, `pair:<name>|<group>`) to its ID. It is committed and
append-only. A re-import reuses existing IDs even if the naming rule changes later; new
collisions get a `-2` suffix.

**Import pipeline:**

1. `pnpm assets:import` verifies the pinned archive checksum (and refuses any other version),
   unpacks `Startup.blend`, and runs `blender/export_system.py` headless (auto-exec off). That
   exports visible geometry per system with modifiers applied, plus a JSON description.
2. `import/zanatomy.ts` (unit-tested) builds the catalog:
   - **Hierarchy** from Z-Anatomy's `.g` group-label parenting.
   - **Laterality:** `.l`/`.r` from the source; "midline" only when the mesh straddles x = 0.
   - **Latin names and TA2 codes** from Z-Anatomy's `TA2.csv`, matched on the exact English name
     only, never guessed.
   - **`part_of` relations** where the source parents a mesh to another mesh.
   - **Exclusions** from `sources/z-anatomy.yaml`, each with a reason.
   - **The chunk plan.**
3. `gltf/build-imported.ts` splits the raw export into chunks, renames nodes to IDs (matching on
   `extras.sourceName`), optimizes, verifies that every node survived, and writes the mesh
   manifest and budget report.

**Generated content:** `content/species/homo-sapiens/{structures,relations}/skeletal.yaml` is
generated and marked as such. Corrections go into the importer or source config, never into the
generated file. Everything is `reviewStatus: draft` until reviewed (D-05).

## Consequences

- No FMA codes yet: no reliable source was found (see `docs/phase-1-source-comparison.md`).
  `externalIds.fma` stays empty rather than guessed.
- TA2 names and codes are for development use until the TA2 terms check on the pre-launch
  checklist is cleared.
- Z-Anatomy's frame needs no extra transform beyond Blender → glTF (Z-up → Y-up): soles at
  y ≈ 0, body centered on x = 0, `.l` at +X.
