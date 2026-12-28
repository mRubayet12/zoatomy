# Import summary: homo-sapiens / urinary (HuBMAP HRA v2.0)

- Source subtree: `VH_M_urinary_system`: 81 meshes in 26 groups, 240,560 triangles
- Frame `upper`: scale 0.9524, landmark RMS 5.4 mm (worst 8.0 mm) over 6 bones
- Frame `lower`: scale 0.9016, landmark RMS 7.1 mm (worst 10.7 mm) over 5 bones
- kidney-left: fixed shift (-5.6, 1.0, -2.5) mm
- kidney-right: fixed shift (6.5, -1.1, -6.9) mm
- Bent between `kidney-left` and `pelvis`: VH_M_ureter_L
- Bent between `kidney-right` and `pelvis`: VH_M_ureter_R
- Left out: the part of `VH_M_other_urethra` beyond its split plane (spongy part: runs outside the Z-Anatomy penis; Z-Anatomy's own spongy urethra is used)
- Crosswalk labels: 80/81 parts; UBERON IDs: 98
- TA2 exact matches: 14 (Urinary system, Kidney, Renal medulla, Urinary bladder, Urethra, Renal pelvis, Ureter, Hilum of kidney, Membranous part of male urethra, Prostatic urethra)

## Clearance (share of the organ's vertices more than 0.5 mm inside a neighbour; nearest vertex)

| Organ | Neighbour | Inside | Deepest | Nearest (negative: inside) |
| ----- | --------- | ------ | ------- | -------------------------- |
| kidney-left | Vertebra T12 | 0.0 % | 0 mm | 3.2 mm |
| kidney-left | Vertebra L1 | 0.0 % | 0 mm | 2.6 mm |
| kidney-left | Vertebra L2 | 0.0 % | 0 mm | 20.8 mm |
| kidney-left | Eleventh rib.l | 0.0 % | 0 mm | 14.2 mm |
| kidney-left | Twelfth rib.l | 0.0 % | 0 mm | 0.4 mm |
| kidney-left | Psoas major.l | 0.4 % | 5.2 mm | -5.2 mm |
| kidney-left | Quadratus lumborum muscle.l | 0.0 % | 0 mm | 12.0 mm |
| kidney-left | Diaphragm | 0.7 % | 3.7 mm | -3.7 mm |
| kidney-right | Vertebra T12 | 0.0 % | 0 mm | 11.1 mm |
| kidney-right | Vertebra L1 | 0.0 % | 0 mm | 6.5 mm |
| kidney-right | Vertebra L2 | 0.0 % | 0 mm | 11.0 mm |
| kidney-right | Eleventh rib.r | 0.0 % | 0 mm | 23.0 mm |
| kidney-right | Twelfth rib.r | 0.0 % | 0 mm | 9.5 mm |
| kidney-right | Psoas major.r | 0.8 % | 5.3 mm | -5.3 mm |
| kidney-right | Quadratus lumborum muscle.r | 0.0 % | 0 mm | 13.8 mm |
| kidney-right | Diaphragm | 0.0 % | 0 mm | 2.0 mm |
| pelvis | Hip bone.l | 0.0 % | 0 mm | 3.4 mm |
| pelvis | Hip bone.r | 0.0 % | 0 mm | -0.5 mm |
| pelvis | Sacrum | 0.0 % | 0 mm | 50.0 mm |
| pelvis | Coccyx | 0.0 % | 0 mm | 50.0 mm |
| pelvis | Obturator internus.l | 0.0 % | 0 mm | 15.7 mm |
| pelvis | Obturator internus.r | 0.0 % | 0 mm | 2.0 mm |
| pelvis | Rectus abdominis muscle.l | 0.0 % | 0 mm | 5.7 mm |
| pelvis | Rectus abdominis muscle.r | 1.1 % | 2.2 mm | -2.2 mm |
| VH_M_ureter_L | Hip bone.l | 0.0 % | 0 mm | 18.9 mm |
| VH_M_ureter_L | Vertebra L4 | 0.0 % | 0 mm | 50.0 mm |
| VH_M_ureter_L | Vertebra L5 | 0.0 % | 0 mm | 20.8 mm |
| VH_M_ureter_L | Sacrum | 0.0 % | 0 mm | 19.3 mm |
| VH_M_ureter_L | Psoas major.l | 0.0 % | 0 mm | 18.7 mm |
| VH_M_ureter_R | Hip bone.r | 0.0 % | 0 mm | 15.7 mm |
| VH_M_ureter_R | Vertebra L4 | 0.0 % | 0 mm | 50.0 mm |
| VH_M_ureter_R | Vertebra L5 | 0.0 % | 0 mm | 23.3 mm |
| VH_M_ureter_R | Sacrum | 0.0 % | 0 mm | 20.0 mm |
| VH_M_ureter_R | Psoas major.r | 0.0 % | 0 mm | 16.0 mm |
