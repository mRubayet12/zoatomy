# ADR 0028: The endocrine system from Z-Anatomy, with shared structures

- **Status:** Accepted (owner, 2026-12-24)
- **Date:** 2026-12-24

## Provenance and licence

The owner asked for this check first, especially for the pituitary and pineal, which might come
from the same outside models as Z-Anatomy's excluded brain. Each Z-Anatomy gland was compared with
BodyParts3D (CC BY 4.0, the body Z-Anatomy derives from), after lining up centroids.

| Z-Anatomy gland                        | BodyParts3D                           | Surface distance (p50 / p90) | Origin                         |
| -------------------------------------- | ------------------------------------- | ---------------------------- | ------------------------------ |
| Adenohypophysis + neurohypophysis      | pituitary gland (FJ1796), 13×13×10 mm | 0.4–0.5 / 0.5–0.8 mm         | BodyParts3D                    |
| Pineal gland                           | pineal body (FJ1795)                  | 0.3–0.4 / 0.5–0.7 mm         | BodyParts3D                    |
| Suprarenal gland (left, right)         | adrenal glands (FJ3129, FJ3130)       | 0.7 / 1.0–1.2 mm             | BodyParts3D                    |
| Thyroid gland, four parathyroid glands | not in BodyParts3D                    | —                            | Z-Anatomy's own (CC BY-SA 4.0) |

- **The pituitary and pineal** are BodyParts3D shapes, not the excluded brain models (Brainder,
  white matter), so they are verified.
- **The thyroid and parathyroids** are not credited to any outside model in Z-Anatomy's README, so
  they fall under its CC BY-SA 4.0. Nothing is left out on licence grounds.
- **Evidence only:** the BodyParts3D archive was re-downloaded for the comparison (checksum as
  recorded in ADR 0024) and deleted again.

## Decisions

- **Glands imported:** the hypophysis (adenohypophysis and neurohypophysis), thyroid gland, four
  parathyroid glands and both suprarenal glands. 9 meshes, TA2 15/15, `gland` preset.
- **Pineal:** the HuBMAP/Allen pineal body already in the atlas is used. Z-Anatomy's pineal gland is
  excluded as a duplicate.
- **Shared structures get a second system, not a copy** (new `alsoSystems` in the Z-Anatomy and
  brain importers):
  - the pancreas (digestive + endocrine);
  - the testes (reproductive + endocrine);
  - the pineal body and hypothalamus (nervous + endocrine);
  - the thymus (lymphatic + endocrine; ADR 0029).
- **Chunks** that hold shared structures are tagged with the endocrine system too, so they load
  when it is shown.

## Placement checks (our body)

| Gland        | Against                              | Nearest | Inside          |
| ------------ | ------------------------------------ | ------- | --------------- |
| Pituitary    | Sphenoid (sella turcica)             | 0.4 mm  | 0.1 % (0.5 mm)  |
| Pituitary    | HuBMAP hypothalamus                  | 16.7 mm | 0 %             |
| Suprarenal L | Our (HuBMAP) left kidney             | 0.1 mm  | 0.9 % (0.7 mm)  |
| Suprarenal R | Our (HuBMAP) right kidney            | 0.2 mm  | 1.1 % (0.7 mm)  |
| Thyroid      | Thyroid and cricoid cartilages       | 0.1 mm  | 0.1 % (0.6 mm)  |
| Thyroid      | Trachea                              | 0.9 mm  | 0 %             |
| Parathyroids | Thyroid gland (they lie on its back) | 0.1 mm  | 13.9 % (0.9 mm) |

## Known gaps

- **Pituitary stalk (infundibulum):** in no source. The 16.7 mm between the pituitary and the
  hypothalamus is empty.
- **Pancreatic islets:** microscopic; the pancreas carries the endocrine system.
