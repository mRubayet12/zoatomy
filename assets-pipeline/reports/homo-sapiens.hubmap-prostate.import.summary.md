# Import summary: homo-sapiens / prostate (HuBMAP HRA v2.0)

- Source subtree: `VH_M_male_reproductive_system`: 18 meshes in 8 groups, 23,906 triangles
- Frame `lower`: scale 0.9016, landmark RMS 7.1 mm (worst 10.7 mm) over 5 bones
- Left out: `VH_M_vas_deferens` (Z-Anatomy's ductus deferens is used on both sides (owner, 2026-12-24): HuBMAP's right duct passes through our ileum; its left duct is about 0.3 mm thick and kinked in the source (ADR 0027).)
- Crosswalk labels: 14/18 parts; UBERON IDs: 13
- TA2 exact matches: 12 (Prostate, Peripheral zone of prostate, Seminal gland, Ejaculatory duct, Prostatic utricle, Seminal colliculus, Apex of prostate, Base of prostate)

## Clearance (share of the organ's vertices more than 0.5 mm inside a neighbour; nearest vertex)

| Organ | Neighbour | Inside | Deepest | Nearest (negative: inside) |
| ----- | --------- | ------ | ------- | -------------------------- |
| prostate | Hip bone.l | 0.0 % | 0 mm | 18.2 mm |
| prostate | Hip bone.r | 0.0 % | 0 mm | 11.0 mm |
| prostate | Sacrum | 0.0 % | 0 mm | 50.0 mm |
| prostate | Coccyx | 0.0 % | 0 mm | 50.0 mm |
| prostate | Rectum | 0.0 % | 0 mm | 7.2 mm |
| prostate | VH_M_fundus_of_urinary_bladder_dome | 0.0 % | 0 mm | 15.9 mm |
| prostate | VH_M_fundus_of_urinary_bladder_base1 | 0.4 % | 1.0 mm | -1.0 mm |
| prostate | VH_M_trigone_of_urinary_bladder | 0.0 % | 0 mm | 0.3 mm |
