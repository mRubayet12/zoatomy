# Asset pipeline

Turns the open source models into the optimized GLB chunks the app loads, with a mesh manifest,
body regions and budget reports. **You only need this to change the models**; to run the app, use
`pnpm models:fetch` (see the main README).

## Requirements

- Blender (tested with 5.3.1) on your `PATH` as `blender`, or set `BLENDER=/path/to/blender`.
- The pinned source downloads below, in `assets-downloads/` (git-ignored). The importers check each
  file's SHA-256 and stop on a mismatch.

| File                                                         | Get it from                                                                                                     | SHA-256                                                            |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| `assets-downloads/z-anatomy/Z-Anatomy.zip`                   | https://github.com/Z-Anatomy/Models-of-human-anatomy/raw/4a317a3b751835be3f4dcbc5550d3b7cd2cb8e97/Z-Anatomy.zip | `e029688545627bd0214b269e1063143abb580aad72b2c2445d6d8a9a0d9da736` |
| `assets-downloads/z-anatomy/TA2.csv`                         | https://github.com/Z-Anatomy/Models-of-human-anatomy/raw/4a317a3b751835be3f4dcbc5550d3b7cd2cb8e97/TA2.csv       | `0f9092a328b27dcd15d696d9f9a4087deb229a1aad21b75876657622de835974` |
| `assets-downloads/hubmap-hra/3d-vh-m-united.glb.zip`         | https://github.com/hubmapconsortium/ccf-releases/raw/main/v2.0/models/3d-vh-m-united.glb.zip                    | `8e7e941afaf685b13b614586ae078444fdbbdd1ca4ded8cf62b7d766e3fd41d5` |
| `assets-downloads/hubmap-hra/asct-b-3d-models-crosswalk.csv` | https://github.com/hubmapconsortium/ccf-releases/raw/main/v2.0/models/asct-b-3d-models-crosswalk.csv            | `3c39c2d13d5e44562e7ce291fc4d1111279cef6c92eeefc2b68e20013d0b7f80` |

Use only this Z-Anatomy commit: Z-Anatomy material shared from 2027 onward is non-commercial
(CC BY-NC-SA 4.0); this earlier version is CC BY-SA 4.0.

## Steps

```sh
pnpm assets:import            # every Z-Anatomy system, exported with headless Blender (--system <id> for one)
pnpm assets:import:brain      # HuBMAP/Allen brain, registered into the skull
pnpm assets:import:organs     # HuBMAP urinary system and prostate, placed into the body
pnpm assets:import:relations  # muscle relations from Z-Anatomy's own data
pnpm assets:build             # optimized GLB chunks, mesh manifest, body regions, budget report
pnpm content:build            # validate content/ and compile the app's bundles
```

The importers write the catalog YAML in `content/species/homo-sapiens/structures/` (generated: edit
the source configuration in `sources/` or the importer, then re-run), a stable ID map in
`mappings/` (append-only: IDs are never reused) and reports in `reports/`.

`pnpm models:pack` packs `out/homo-sapiens/` into the release archive and updates
`models-release.json` with its checksum.

## What is where

| Path                   | Contents                                                                                                                  |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `sources/*.yaml`       | Per-source configuration: what to import, what to leave out and why, renames, notes, placement of HuBMAP organs           |
| `registry/assets.yaml` | Licence registry: every third-party asset with its licence, credit and what we changed. The build refuses unlisted assets |
| `blender/`             | Headless Blender scripts (export, validation)                                                                             |
| `import/`              | Importers (TypeScript): source export → raw GLB, catalog YAML, IDs                                                        |
| `gltf/`                | Chunk build with glTF-Transform (weld, Meshopt, LOD copies), body regions, budget report                                  |
| `mappings/`            | Stable ID maps from source names to Zoatomy IDs                                                                           |
| `reports/`             | Generated summaries (budgets, imports, checks)                                                                            |
| `out/`                 | Built chunks (git-ignored; supplied by `pnpm models:fetch`)                                                               |

Rules the pipeline enforces: every 3D source is listed in the licence registry, every 3D node is
named with its structure ID, structures are never merged, and no chunk is larger than 8 MB (plus
10 %).
