# ADR 0001: Technology stack

- **Status:** Accepted
- **Date:** 2026-12-17

## Context

CLAUDE.md §4.1 recommends the stack. Phase 0 installed it and checked current versions and peer
compatibility on 2026-12-17. Everything must be free (§1.5) and the app is static files only (§4.2).

## Decision

pnpm monorepo (`apps/web`, `packages/anatomy-schema`, `packages/content-build`, `assets-pipeline`).
Exact versions are pinned in each `package.json`. The main pins:

| Concern               | Package                                                         | Version                  |
| --------------------- | --------------------------------------------------------------- | ------------------------ |
| Package manager       | pnpm (Homebrew)                                                 | 12.29.0                  |
| Runtime               | Node.js                                                         | 24                       |
| Language              | TypeScript                                                      | 6.0.3 (see deviations)   |
| UI                    | React / React DOM                                               | 19.3.1                   |
| 3D                    | three / @react-three/fiber / @react-three/drei                  | 0.187.0 / 9.8.2 / 10.7.9 |
| Camera                | camera-controls (via drei `CameraControls`)                     | 3.1.x                    |
| State                 | zustand                                                         | 5.1.0                    |
| Build                 | Vite (Rolldown) + @vitejs/plugin-react                          | 8.4.4 / 6.3.1            |
| Styling               | Tailwind CSS v4 + design tokens in `ui/tokens/tokens.css`       | 4.3.5                    |
| Accessible primitives | radix-ui                                                        | 1.9.0                    |
| Icons / font          | lucide-react (ISC) / Inter via @fontsource-variable (OFL)       | 1.92.0 / 5.3.2           |
| Tree virtualization   | @tanstack/react-virtual                                         | 3.15.1                   |
| Validation            | zod                                                             | 4.6.7                    |
| Search index          | minisearch                                                      | 7.2.0                    |
| Asset pipeline        | @gltf-transform/* + meshoptimizer                               | 4.5.1 / 1.3.0            |
| Unit tests            | vitest + Testing Library + jsdom                                | 5.1.2                    |
| E2E                   | @playwright/test + @axe-core/playwright                         | 1.66.0 / 4.14.1          |
| Lint / format         | ESLint 9 + typescript-eslint + react-hooks + jsx-a11y; Prettier | 9.39.5 / 8.76.0; 3.10.3  |

Renderer: three.js `WebGLRenderer` (WebGL 2). All renderer code stays in `apps/web/src/engine/`.

## Deviations from "latest" and why

- **TypeScript 6.0.3, not 7.1.** typescript-eslint 8.76 supports TypeScript `< 6.1`. TypeScript 7 (the
  native port) can be adopted when typescript-eslint supports it.
- **ESLint 9, not 10.** eslint-plugin-jsx-a11y 6.10.2 declares support only up to ESLint 9, and
  §3.7 needs it. ESLint 9 now shows as deprecated, so revisit when jsx-a11y supports ESLint 10.
- **Releases less than a day old were not pinned.** pnpm 12 has a minimum-release-age guard
  against supply-chain attacks. We keep the guard and pinned the newest version older than a day
  (for example @playwright/test 1.66.0 rather than 1.66.1).
- **i18n:** a small typed message catalog (`src/i18n/`) instead of i18next. It is enough for
  English only and has no dependency. Revisit when D-02 adds languages.
- **Layer boundaries** (§5) use ESLint's built-in `no-restricted-imports` per folder instead of
  eslint-plugin-boundaries: one less dependency, same effect (tested with a probe import).
- **Not yet installed:** postprocessing, three-mesh-bvh, KTX2 tooling, detect-gpu. They arrive in
  Phase 2, when real meshes and textures need them.
- **Zod in production:** content is validated at build time and in dev at runtime. The production
  bundle doesn't include Zod at all (a dynamic import under `import.meta.env.DEV`).

## Known upstream issue

three.js r183+ deprecates `THREE.Clock`, and @react-three/fiber 9.8.2 still creates one, so the
browser console shows one deprecation warning. The e2e console check allows exactly this message.
Remove the allowance when R3F switches to `THREE.Timer`.

## Consequences

Measured initial JS (gzipped): app 14.6 KB, React/Radix vendor 110 KB, three/R3F vendor 277 KB.
That is within the §8.2 budgets (≤ 400 KB app, ≤ 300 KB 3D vendor).
