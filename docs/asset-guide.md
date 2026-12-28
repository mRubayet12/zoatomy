# Asset guide

Modeling and export rules for 3D assets (CLAUDE.md §6). Phase 1 expands this with the Blender
workflow.

- **One node per structure.** The node name and `extras.structureId` both equal the structure ID.
  The app reads `extras` first, because three.js strips `.` from node names when loading.
- Left and right are separate nodes and IDs (mirroring is fine while authoring).
- Units are meters, glTF +Y up, standard anatomical position, origin on the floor between the feet
  (ADR 0002).
- Clean, closed (watertight) meshes where possible; non-watertight ones are flagged for capping.
- No geometry without a license-registry entry (`assets-pipeline/registry/assets.yaml`).
- Downloads go in `assets-downloads/` (git-ignored). Ask the owner before downloading any model.
- Built GLB chunks stay ≤ 8 MB, never go into Git or LFS, and are published to GitHub Releases.
- Blender: compression on, purge unused data before saving, no `.blend1` backups.
