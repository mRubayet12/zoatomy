# ADR 0033: Attributions page generated from the registry

- **Status:** Accepted (owner, 2026-12-24, Part 4)
- **Date:** 2026-12-24

## Decision

- **Single source:** the asset registry (`assets-pipeline/registry/assets.yaml`) gains optional
  `title`, `url`, `adaptedLicense` and `adaptedLicenseUrl`. The content build already compiled
  `attributions.<hash>.json` from the registry, limited to the assets the built chunks use. It now
  also carries title, authors, link, license and link, share-alike, the license of our adaptations,
  what we changed and how many structures use each asset.
- **Names and notes:** the page also lists the catalog's sources (`sources.yaml`: TA2,
  BodyParts3D, Encyclopædia Britannica 1911) with links and licenses.
- **Page:** `AttributionsDialog`, loaded on demand when opened. Full screen on phones, a centred
  panel on desktop. Opened from Help ("Attributions and licenses") or directly with `#attributions`
  in the address (kept there while open, so the page can be linked).
- **Statement:** Z-Anatomy's entry says our adapted meshes are CC BY-SA 4.0 (share-alike). The
  footer states that the app's code is MIT and the 3D models keep their own licenses.
- **Can't go out of date:** nothing on the page is written by hand. An asset that stops being used
  disappears from the list at the next build; a new one appears with its registry record.
- **Tests:** e2e (Help link, both assets, the BY-SA link target, the sources list, `#attributions` on
  a 390 px phone); unit test for the license labels.

## Revision: TA2 terms (owner review 7, 2026-12-25)

- Read FIPAT's TA2 front matter (the owner's page `libraries.dal.ca/Fipat/ta2.html` returned 404 to
  the fetcher on 2026-12-25; the same text is in the front-matter PDF on cdn.dal.ca): individual
  terms are in the public domain; the publication is CC BY-ND 4.0; unaltered PDFs may be copied;
  derivative works need the FIPAT Chair's permission.
- The source list records this, and the Attributions page now cites TA2 as FIPAT asks ("FIPAT.
  Terminologia Anatomica. 2nd ed. FIPAT.library.dal.ca. Federative International Programme for
  Anatomical Terminology, 2019."), from a new optional source field `citation`.
- What we ship beyond individual terms (codes, TA2 ordering, our level qualifiers, Z-Anatomy's
  matching) stays a launch blocker until FIPAT replies (CLAUDE.md checklist). No one was contacted.
