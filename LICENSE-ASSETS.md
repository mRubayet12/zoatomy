# Licences and credits

Zoatomy combines software we wrote with anatomy material adapted from open sources. Each part
keeps its own licence.

## The split

| What                                                                                     | Where                                                                                                                     | Licence                                                                                                                                                                        |
| ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Code**: the web app, shared packages, asset pipeline, scripts, tests and configuration | `apps/`, `packages/`, `assets-pipeline/` (scripts and configuration), `scripts/`, `e2e/`, `perf/`, `.github/`, root files | [GPL-3.0-only](LICENSE)                                                                                                                                                        |
| **Anatomy content**: names, hierarchy, relations, notes and descriptions                 | `content/species/homo-sapiens/`                                                                                           | [CC BY-SA 4.0](LICENSES/CC-BY-SA-4.0.txt)                                                                                                                                      |
| **Built 3D models** (the release download, not stored in git)                            | `assets-pipeline/out/homo-sapiens/` after `pnpm models:fetch`                                                             | CC BY-SA 4.0 (adapted from Z-Anatomy) and [CC BY 4.0](LICENSES/CC-BY-4.0.txt) (adapted from HuBMAP)                                                                            |
| **Test fixture**: a made-up species of boxes and spheres used by the tests               | `content/species/_fixture-species/`, `assets-source/_dev/`                                                                | CC0-1.0 (geometry); the rest as code                                                                                                                                           |
| **Third-party software and the Inter font**                                              | installed with `pnpm install`; bundled into the built site                                                                | their own licences (MIT, ISC, BSD, Apache-2.0, Zlib, 0BSD; Inter: SIL OFL 1.1), listed in [`apps/web/public/third-party-notices.txt`](apps/web/public/third-party-notices.txt) |

Note texts written in `assets-pipeline/sources/*.yaml` are copied into `content/` and are also
available under CC BY-SA 4.0.

**Why two licences?** The models and most names come from Z-Anatomy, which is CC BY-SA 4.0
(share-alike), so what we adapt from it stays CC BY-SA 4.0. Creative Commons recommends software
licences for software, so the code is GPL-3.0; Creative Commons lists GPLv3 as compatible with
BY-SA 4.0.

## 3D models

| Model                                                                                                                                                                                                                                             | Licence      | Credit                                                                                                                                                              |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Skeletal (with joint cartilages and discs), ligaments, joint capsules, muscular, cardiovascular, nervous (without the brain), integumentary, respiratory, digestive, male reproductive (with the spongy urethra), endocrine and lymphatic systems | CC-BY-SA-4.0 | Z-Anatomy – The libre 3D atlas of anatomy (Gauthier Kervyn and Z-Anatomy contributors), commit 4a317a3, derived from BodyParts3D © DBCLS (Kousaku Okubo; CC BY 4.0) |
| Brain (Allen Human Reference Atlas brain), mirrored left-right and placed in the skull                                                                                                                                                            | CC-BY-4.0    | HuBMAP CCF 3D Reference Object Library, Human Reference Atlas v2.0 (Browne, Schlehlein, Herr II, Quardokus, Bueckle, Börner); Visible Human data, US NLM            |
| Urinary system (kidneys, renal pelvis and calyces, ureters, bladder, prostatic and membranous urethra), placed in the Z-Anatomy body                                                                                                              | CC-BY-4.0    | as above                                                                                                                                                            |
| Prostate, seminal glands, ejaculatory ducts and the end part of the left ductus deferens, placed in the Z-Anatomy body                                                                                                                            | CC-BY-4.0    | as above                                                                                                                                                            |

What we changed in each model is listed in [`assets-pipeline/registry/assets.yaml`](assets-pipeline/registry/assets.yaml)
(the source of truth) and on the app's Attributions page (Help → About → Attributions and
licenses), which is generated from it.

**Share-alike.** The adapted models are published as the release download, and this repository
holds the scripts that rebuild them from the pinned public Z-Anatomy release (commit 4a317a3) and
the HuBMAP v2.0 files. The Blender source files themselves are not stored here.

## Text and names

- **Names and hierarchy:** Z-Anatomy (CC BY-SA 4.0).
- **Latin names:** Terminologia Anatomica, 2nd edition (FIPAT), as distributed in Z-Anatomy's term
  list. FIPAT states that the individual terms are in the public domain. Zoatomy uses individual
  terms only, not TA2 codes or TA2's ordering.
- **Descriptions:** 56 short descriptions adapted from English Wikipedia (CC BY-SA 4.0); each links
  to the exact article revision used.
- **Notes:** written for Zoatomy; some cite the 1911 Encyclopædia Britannica (public domain) or the
  sources above.

The full list of sources, with links, is in
[`content/species/homo-sapiens/sources.yaml`](content/species/homo-sapiens/sources.yaml).

## Left out on purpose

Not shipped and not in the download, because they are non-commercial or have no clear licence:
Z-Anatomy's kidney (CC BY-NC 4.0), inner ear (CC BY-NC-SA 4.0) and brain (no clear licence), the
auditory ossicles (provenance unclear), and Z-Anatomy's intrarenal arteries and veins (drawn inside
the non-commercial kidney model). Z-Anatomy releases from 2027 onward are non-commercial and are
never used. No non-commercial asset is listed in the licence registry, and the build refuses any
3D source that isn't listed there.

This is a self-check by the project, not legal advice.
