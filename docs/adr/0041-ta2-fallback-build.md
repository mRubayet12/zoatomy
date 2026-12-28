# ADR 0041: A build without TA2 codes (the TA2 fallback)

- **Status:** Accepted (owner review 8, 2026-12-26); the launch blocker stays (ADR 0033)
- **Date:** 2026-12-26

## Context

Whether what we ship from Z-Anatomy's `TA2.csv` beyond individual terms is a derivative work of
TA2 is open until FIPAT replies (pre-launch checklist; the owner writes, Claude contacts no one).
The owner asked for a build option that leaves out all TA2 codes and orders the tree by our own
rule, based on body regions, instead of TA2 numbers, with names unchanged, and for search, links and
tests to work both ways.

## Decision

- `pnpm content:build:no-ta2` (content build option `--no-ta2`, `packages/content-build/src/noTa2.ts`):
  - every structure's `externalIds.ta2` is left out (other IDs such as FMA stay);
  - every parent's child `order` (from TA2 numbers in the importers) is replaced: siblings sorted by
    body region in the species' order (head, neck, thorax, abdomen, pelvis, shoulder, arm,
    forearm, hand, thigh, leg, foot; a group by the mean over its parts), then by English name;
  - names (English and Latin), synonyms, the hierarchy, IDs, relations and everything else are
    unchanged, so search and links are the same.
- The default build is unchanged. A production build without TA2 codes would be
  `pnpm assets:build && pnpm content:build:no-ta2 && pnpm --filter @zoatomy/web build`.
- **Verified both ways:** the content-build unit test (codes gone, other IDs and names kept, order by
  region) and the full e2e suite run against a no-TA2 build (results in PROGRESS.md).

## What would still depend on TA2 in that build

- **Latin names:** from TA2's Latin terms (individual terms, public domain per FIPAT's front
  matter), reached through Z-Anatomy's matching of its English names to TA2 entries (exact English
  matches in `TA2.csv`, rows ≤ 7112). The match itself, which TA2 term goes with which structure,
  is Z-Anatomy's work over TA2 and stays in use as long as the Latin names do.
- **Explicit TA2 picks in our config:** the discs' _Discus intervertebralis_ (TA2) and C7's
  _Vertebra prominens_ (TA2), the vertebral levels added to generic Latin terms (42
  structures, e.g. _Vertebra cervicalis (C4)_), and the label group "Bones of hand" (_Ossa manus_,
  TA2).
- **The hierarchy and group names:** Z-Anatomy's groups follow TA2's arrangement and headings (e.g.
  "Bones of free part of upper limb", "Joints of lower limb"). Our tree keeps them; only the order
  of siblings changes.
- **English names:** Z-Anatomy's own labels. Where one equals TA2's English term exactly, that
  equality is how its Latin term was found; whether Z-Anatomy took its English names from TA2 is
  not documented in its repository (not checked further).
- **The source record and citation:** "Terminologia Anatomica 2" stays listed as a source of the
  Latin names, cited as FIPAT asks.
- **Z-Anatomy's own rows** (after 7112) are not used in either build.

## Consequences

- In the default build 3,955 structures carry TA2 codes (1,707 distinct), counting the joint parts
  of ADR 0039.
- The tree's sibling order differs between the builds (head to foot in the fallback); nothing in the
  app depends on TA2 codes (they were only data).
- The repository stays private and the TA2 item stays on the pre-launch checklist.

## Revision (owner review 9, 2026-12-26): the only build

- The owner will not write to FIPAT for now and made this build the default and the one published.
  `pnpm content:build` always leaves TA2 codes out and orders the tree by region; the separate
  `content:build:no-ta2` script is gone.
- **The content carries no codes either:** the importers (Z-Anatomy, HuBMAP brain and organs) use
  the TA2 lookup only to find Latin names and write neither codes nor orders from TA2 numbers; the
  config gives TA2's Latin terms instead of TA2 codes (discs, C7, toe phalanges); the content build
  fails on a structure with a code (`ta2-code-in-content`). Every system was re-imported; the
  content diff only removes `externalIds.ta2` and the TA2-number `order` lines. Code numbers were
  also removed from the docs and from test fixtures.
- `TA2.csv` was never committed (git history checked); it stays in the git-ignored download.
- **The git history still holds the codes** (the content files of every commit before this one).
  Options are with the owner; nothing was rewritten.
- **Still depending on TA2:** the Latin names (individual terms, public domain) found through
  Z-Anatomy's matching of its English names to TA2 entries, and Z-Anatomy's group hierarchy and
  headings, which follow TA2's arrangement.

## Revised in owner review 10 (2026-12-26)

- The published tree is now our own (system → body region → structure); Z-Anatomy's TA2-shaped group headings are no longer published (ADR 0043).

## Revised in owner review 11 (2026-12-26)

- The TA2 launch blocker is resolved by owner decision, not legal advice: the owner counts the 8 label groups and 38 wholes as individual terms (ADR 0044).
