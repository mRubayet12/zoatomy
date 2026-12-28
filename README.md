# Zoatomy

A 3D human anatomy viewer that runs in the browser. I built it as a personal project, with help
from Claude Code.

<p align="center"><img src="docs/images/showcase.webp" alt="The muscles turning once, then fading to the organs, vessels and nerves and to the skeleton, which comes apart by region and joins again" width="640"></p>

> For learning only. This is not medical advice, and the anatomy has not been checked by an anatomy
> expert.

## What it does

- Shows 11 body systems of an adult male body (plus ligaments and joint capsules), each loaded when
  you turn it on.
- Click any structure, or find it in the tree or the search, to see its English and Latin names,
  where it sits, related structures, notes and, for 56 structures, a short description with its
  source.
- Per-system opacity, X-ray, isolate and hide.
- One cutting plane (sagittal, coronal or transverse) with solid cut faces.
- An exploded view that separates the body by region.
- Labels, predefined views, zoom toward the pointer, and links that keep the current view.
- Works on desktop, tablet and phone screens.

## Screenshots

| The app                                                                            |
| ---------------------------------------------------------------------------------- |
| ![Zoatomy showing the skeleton with the left femur selected](docs/images/hero.jpg) |

| Muscles                                               | Vessels and nerves                                                                  | Organs                                                                             |
| ----------------------------------------------------- | ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| ![Muscles over the skeleton](docs/images/muscles.jpg) | ![Arteries, veins and nerves with a faint skeleton](docs/images/vessels-nerves.jpg) | ![Lungs, heart, digestive and urinary organs with vessels](docs/images/organs.jpg) |

| Cross-section                                                               | X-ray                                                                       | Phone                                                                 |
| --------------------------------------------------------------------------- | --------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| ![A sagittal cut through the head and trunk](docs/images/cross-section.jpg) | ![The muscles see-through around the selected heart](docs/images/x-ray.jpg) | ![The phone layout with the information sheet](docs/images/phone.jpg) |

| Search and information panel                                                                     | Labels                                               | Exploded view                                                             |
| ------------------------------------------------------------------------------------------------ | ---------------------------------------------------- | ------------------------------------------------------------------------- |
| ![Search results for "biceps" and a muscle's information panel](docs/images/search-and-info.jpg) | ![Labels on the leg muscles](docs/images/labels.jpg) | ![The skeleton taken apart by body region](docs/images/exploded-view.jpg) |

## Running it locally

You need [Node.js](https://nodejs.org/) 24 or newer and [pnpm](https://pnpm.io/) 12
(`corepack enable` gives you the right version). Blender is not needed.

```sh
git clone https://github.com/mRubayet12/zoatomy.git
cd zoatomy
pnpm install
pnpm models:fetch   # downloads the 3D models (about 39 MB) and checks their checksum
pnpm dev            # then open http://localhost:5173
```

The models come from this repository's
[`models-v1` release](https://github.com/mRubayet12/zoatomy/releases/tag/models-v1). More detail
(production build, tests, rebuilding the models) is in [docs/development.md](docs/development.md).

## Controls

| Action | Mouse or trackpad              | Touch                 | Keyboard                      |
| ------ | ------------------------------ | --------------------- | ----------------------------- |
| Rotate | Drag                           | Drag with one finger  | Arrow keys                    |
| Pan    | Right-drag or Shift-drag       | Drag with two fingers | Shift + arrow keys            |
| Zoom   | Scroll or pinch                | Pinch                 | `+` / `−`                     |
| Select | Click (Ctrl or ⌘ + click adds) | Tap                   | `Enter` in the tree or search |
| Focus  | Double-click                   | Double-tap            | `F`                           |

`/` search · `1`–`6` views · `R` reset · `H` hide · `I` isolate · `X` X-ray · `C` cut ·
`E` exploded view · `L` labels · `Esc` clear · `?` help with all keys.

## Built with

TypeScript, React, three.js with React Three Fiber, Zustand, Radix UI, Tailwind CSS and Vite. The
models are prepared with Blender and glTF-Transform. Tests use Vitest and Playwright.

## Known limitations

- I haven't tested it on real phones or tablets, only in desktop browsers' device emulation.
- The anatomy hasn't been checked by an expert, and the source models have gaps (no lymphatic
  vessels, no anal canal, no vessels inside the kidneys, some heart valve parts and muscle
  attachments). The app notes these where they matter.
- One body only: an adult male.
- A thin sliver of background can show in front of each ear, and from the side the eyeballs sit
  slightly deep behind the lids.
- Developed on macOS; Windows hasn't been tested. It needs a browser with WebGL 2.

## Credits

- [Z-Anatomy](https://github.com/Z-Anatomy/Models-of-human-anatomy) (Gauthier Kervyn and
  contributors), CC BY-SA 4.0, derived from
  [BodyParts3D](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html) © The Database Center
  for Life Science (CC BY 4.0): most models, names and the hierarchy.
- [HuBMAP Human Reference Atlas](https://github.com/hubmapconsortium/ccf-releases), 3D Reference
  Object Library v2.0 (CC BY 4.0): the brain (Allen Human Reference Atlas), the urinary system, the
  prostate and the seminal glands.
- Terminologia Anatomica, 2nd edition (FIPAT): Latin terms, via Z-Anatomy's term list.
- [Wikipedia](https://en.wikipedia.org/) (CC BY-SA 4.0): the 56 descriptions, each linked to the
  revision used.
- Encyclopædia Britannica, 11th edition (1911, public domain): some notes.
- Open-source software and the [Inter](https://rsms.me/inter/) font: see
  [third-party-notices.txt](apps/web/public/third-party-notices.txt).

In the app, Help → About → Attributions and licenses lists every source and what I changed.

## Licences

The code is under [GPL-3.0](LICENSE). The anatomy content and the 3D models are CC BY-SA 4.0
(the HuBMAP-based models CC BY 4.0). [LICENSE-ASSETS.md](LICENSE-ASSETS.md) has the details.
