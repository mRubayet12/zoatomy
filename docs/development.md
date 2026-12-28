# Development

Notes for building, testing and changing Zoatomy. The README has the quick start.

## Requirements

- Node.js 24 or newer and pnpm 12 (`corepack enable`, or install pnpm yourself).
- The built 3D models: `pnpm models:fetch`. Without them only the test species (boxes and spheres)
  builds, which is what CI uses.
- Blender only to rebuild the models from their sources (see below).

## The 3D models

`pnpm models:fetch` downloads `zoatomy-models-homo-sapiens-v1.tar.gz` from the `models-v1` release,
checks it against the SHA-256 in `assets-pipeline/models-release.json` and unpacks it into
`assets-pipeline/out/` (not tracked by git). It skips the download when the same version is already
there. With a local copy: `pnpm models:fetch --file path/to/the.tar.gz`.

The archive holds the built chunks (`homo-sapiens/`), a README with the licences and credits,
`MODELS-LICENSE.md` and the full licence texts. `pnpm models:pack` builds a new archive from
`assets-pipeline/out/homo-sapiens/` and updates the checksum.

## Scripts

| Script                  | What it does                                                                  |
| ----------------------- | ----------------------------------------------------------------------------- |
| `pnpm dev`              | Build the content, then start the dev server (http://localhost:5173)          |
| `pnpm build`            | Asset build, content build, production web build into `apps/web/dist/`        |
| `pnpm preview`          | Serve the production build (http://localhost:4173)                            |
| `pnpm build:production` | Like `build`, but without the test species and refusing unapproved assets     |
| `pnpm check`            | Lint, format check, type check, unit tests                                    |
| `pnpm e2e`              | Playwright end-to-end tests in Chromium (after `pnpm build`)                  |
| `pnpm e2e:all`          | The same in Chromium, Firefox and WebKit                                      |
| `pnpm perf:budgets`     | Load time, scene size and latency on this machine's GPU (after `pnpm build`)  |
| `pnpm licence:check`    | Checks every file of a production build against the licence registry          |
| `pnpm models:fetch`     | Download and unpack the built models                                          |
| `pnpm assets:build`     | Build GLB chunks, the mesh manifest and reports into `assets-pipeline/out/`   |
| `pnpm content:build`    | Validate `content/` and compile the bundles into `apps/web/public/generated/` |

The site in `apps/web/dist/` is static; any static host can serve it.

## Tests

- `pnpm check`: about 350 unit tests (content rules, visibility, camera maths, search, layout and
  more) plus lint, formatting and strict type checks.
- `pnpm build && pnpm e2e:all`: about 100 end-to-end tests per browser: loading, selection, search,
  the tree, desktop, tablet and phone layouts, camera and zoom (mouse and touch), cross-sections,
  the exploded view, labels, shared links and accessibility (axe). Tests on the human atlas need the
  models; without them they skip themselves.
- Tests wait for the app's own `data-settled` state (camera still, animations done, labels laid
  out) rather than fixed times.

## How it's built

```
content/species/          anatomy data: names, hierarchy, relations, notes, descriptions, sources
assets-pipeline/          import from the source models, build optimized GLB chunks, licence registry
packages/anatomy-schema/  Zod schemas and types for all content
packages/content-build/   validates content/ and compiles it into JSON bundles and a search index
apps/web/                 the app: React UI (src/features, src/ui) and the 3D engine (src/engine)
e2e/, perf/               Playwright tests and performance measurements
docs/adr/                 design decisions, one file each
```

- **Data, not code:** systems, views, the tree, relations and descriptions are data in `content/`. A
  made-up test species with its own systems and views makes sure nothing human is hard-coded.
- **Stable IDs:** every structure has a permanent, readable ID such as `hs.bone.femur.l`. The 3D
  nodes are named with these IDs; that's the only link between the data and the meshes, and the
  content build checks it both ways.
- **Engine:** WebGL 2 through three.js and React Three Fiber, rendering only when something changes;
  shared materials per tissue; BVH picking; stencil-capped cross-sections; quality tiers by device.
  The UI never touches three.js objects; both sides talk through Zustand stores.
- **Pipeline:** Blender exports each system from the pinned sources; glTF-Transform welds,
  compresses (Meshopt) and splits them into chunks of at most 8 MB.
- `CLAUDE.md` is the original specification the project was built from, and `docs/adr/` records the
  decisions made along the way.

## Rebuilding the models

Only needed to change them. It needs Blender (tested with 5.3.1) and the pinned source downloads
(Z-Anatomy commit 4a317a3 and the HuBMAP Human Reference Atlas v2.0), checked by SHA-256. The steps
are in [`assets-pipeline/README.md`](../assets-pipeline/README.md).
