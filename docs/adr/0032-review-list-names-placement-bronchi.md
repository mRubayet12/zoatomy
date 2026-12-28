# ADR 0032: Review list: brain sides, toes, placement checks, HuBMAP bronchi test

- **Status:** Accepted (owner review, 2026-12-24, Part 3)
- **Date:** 2026-12-24

## Brain names (item 6)

- All 284 paired HuBMAP/Allen brain regions now say their side, e.g. "Head of caudate (left)",
  like every other paired structure. The TA2 lookup still uses the bare name. The two hemisphere
  groups already read "Left/Right cerebral hemisphere" and are unchanged.
- Search finds both sides (e2e).

## Toes (item 7)

- Z-Anatomy names the toe bones "… phalanx of first … fifth finger of foot". TA2 names the digits of
  the foot **Great toe, Second toe, Third toe, Fourth toe, Little toe** (TA2). The 42 bones and
  their pair groups now read e.g. **"Proximal phalanx of great toe (left)"**. The old names are search
  synonyms. New importer option: `displayNames`.
- **Latin and TA2 codes:** these bones had none before. Z-Anatomy's digit-by-digit rows in its
  TA2.csv ("1510\*1 … Phalanx proximalis primum digitorum pedis") are its own expansions, not TA2
  entries, and the importer skips them on purpose. TA2 has one term per phalanx type for all toes,
  so each bone now carries it: 1510 _Phalanx proximalis pedis_, 1511 _Phalanx media pedis_,
  1512 _Phalanx distalis pedis_. Skeletal TA2 matches went from 189 to 231 of 417.
- The hand phalanges have the same "*" situation (no TA2 code); not changed (not asked).

## Placement (item 8): `pnpm assets:check:placement`

- **List:** `sources/placement.yaml`. For each structure, the check measures how deep it goes into
  each closed neighbour (three-ray parity on a BVH, then the distance to its surface) and how far it
  floats from the nearest neighbour. Anything over 3 mm is listed. Report:
  `assets-pipeline/reports/homo-sapiens.placement.summary.md`. Screenshots: `perf/placement.spec.ts`.
- **Results (152 structures):**
  - **Cartilages (31):** none listed. Each touches its neighbours, within 3 mm, and none goes more
    than 3 mm into a bone.
  - **Urinary bladder:** none listed.
  - **Nothing floats** more than 3 mm.
  - **Bursae and tendon sheaths:** 14 left/right pairs go 3.2–6.9 mm into a neighbour (below).
  - **Kidneys:** both go about 4 mm into the psoas major (1.8 % and 4.7 % of their vertices).

| Structure (both sides)                       | Goes into                      | Depth      | Share of its vertices |
| -------------------------------------------- | ------------------------------ | ---------- | --------------------- |
| Subtendinous bursa of triceps brachii muscle | Medial head of triceps brachii | 6.9 mm     | 47 %                  |
| Subtendinous bursa of iliacus muscle         | Psoas major                    | 6.5 mm     | 59 %                  |
| Subtendinous bursa of trapezius muscle       | Descending part of trapezius   | 5.9 mm     | 91 %                  |
| Subacromial bursa                            | Supraspinatus                  | 4.9 mm     | 64 %                  |
| Subdeltoid bursa                             | Acromial part of deltoid       | 4.8 mm     | 68 %                  |
| Subtendinous bursa of infraspinatus muscle   | Infraspinatus                  | 4.5 mm     | 75 %                  |
| Iliopectineal bursa                          | Iliacus                        | 4.1 mm     | 31 %                  |
| Kidney (capsule, HuBMAP)                     | Psoas major                    | 4.0–4.1 mm | 2–5 %                 |
| Sciatic bursa of gluteus maximus muscle      | Long head of biceps femoris    | 3.7 mm     | 6 %                   |
| Trochanteric bursa of gluteus minimus muscle | Femur                          | 3.6 mm     | 42 %                  |
| Tendon sheath of tibialis anterior           | Tibia                          | 3.6 mm     | 19 %                  |
| Superior bursa of biceps femoris muscle      | Semitendinosus                 | 3.5 mm     | 28 %                  |
| Tendon sheath of flexor hallucis longus      | Flexor hallucis longus         | 3.5 mm     | 8 %                   |
| Tendon sheath of extensor hallucis longus    | Tibia                          | 3.4 mm     | 11 %                  |
| Semimembranosus bursa                        | Semimembranosus                | 3.2 mm     | 89 %                  |

- A bursa lies between a muscle or tendon and a bone, so contact is expected. These go further in
  than 3 mm, as modelled in the source. Nothing was moved.

## HuBMAP bronchial tree (item 9): tested, not swapped

- **Method:** HuBMAP's tree (trachea, main bronchi, hilum trees, bronchopulmonary segments) placed
  with its own T1–T12 vertebrae onto ours (translation + uniform scale 1.062, rms 11.4 mm). Then a
  search over a further shift (±50 mm), uniform scale (0.75–1.1) and rotation about the vertical
  (±20°), maximising the share of the intrapulmonary tree inside our lungs.
- **Our lungs as a solid:** the five lobes have a few open edges; closing 3 voxels (6 mm) seals them
  (3.9 L). Our own segmental and lobar bronchi are 98.9 % inside.

| Fit                              | Intrapulmonary tree in our lungs | Trachea within 3 mm of ours | In bone |
| -------------------------------- | -------------------------------- | --------------------------- | ------- |
| Vertebra frame only              | 60.3 %                           | 0 %                         | 7.2 %   |
| Best rigid + uniform scale       | 76.0 %                           | 51.2 %                      | 3.5 %   |
| Ours (Z-Anatomy), for comparison | 98.9 %                           | —                           | —       |

- **Best fit:** 0.815 × the vertebra scale (net 0.87), 24 mm up, 12° about the vertical. Several
  segments stay mostly outside (left superior 13 %, left posterior basal 24 %, right apical 35 %).
- **Seen in the comparison:** HuBMAP's "bronchopulmonary segments" are lung-tissue volumes, not
  airway tubes. Its fine branching is in the hilum parts, and its whole lung model is smaller than ours.
- **Verdict:** it does not fit inside our lungs with moving, rotating or uniform scaling only.
  Comparison: `.cache/perf/review/bronchi-comparison.png`. Not swapped (owner).
