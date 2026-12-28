"""Compare candidate sources from inspect_source.py reports (Phase 1 evaluation).

Usage: python3 -I compare_sources.py <eval_dir>
Reads <eval_dir>/reports/{z-anatomy,hubmap,bp3d}.json and BodyParts3D OBJ headers, then prints a
Markdown comparison. Name patterns are search keys for finding structures in each source, not
anatomical claims; matches are reviewed by eye before any decision.
"""

import json
import os
import re
import sys

EVAL = sys.argv[1]

# Search keys per comparison structure (case-insensitive regex on the source's English names).
SETS = {
    "Skull": r"\b(frontal bone|parietal bone|occipital bone|temporal bone|sphenoid|ethmoid|mandible|maxilla|zygomatic bone|nasal bone|lacrimal bone|palatine bone|vomer|inferior nasal concha)\b",
    "Pelvis (hip bones, sacrum, coccyx)": r"\b(hip bone|ilium|ischium|pubis|sacrum|coccyx|coccygeal)\b",
    "Heart": r"\bheart\b|\b(left|right) (atrium|ventricle)\b|myocardium|\bcardiac\b",
    "Brachial plexus": r"brachial plexus|\b(superior|middle|inferior) trunk\b|\b(lateral|medial|posterior) cord\b",
    "Hand bones": r"\b(scaphoid|lunate|triquetr|pisiform|trapezium|trapezoid|capitate|hamate|metacarpal)|phalanx.*\bhand\b|\bof (the )?hand\b.*phalanx",
}


def load(name):
    with open(os.path.join(EVAL, "reports", f"{name}.json")) as f:
        return json.load(f)


def bp3d_names():
    d = os.path.join(EVAL, "bodyparts3d", "partof_BP3D_4.0_obj_99")
    names = {}
    for fn in os.listdir(d):
        if not fn.endswith(".obj"):
            continue
        with open(os.path.join(d, fn), errors="replace") as f:
            head = f.read(800)
        m = re.search(r"# English name : (.+)", head)
        fma = re.search(r"# Concept ID : (FMA\d+)", head)
        names[fn[:-4]] = (m.group(1).strip() if m else fn, fma.group(1) if fma else None)
    return names


def readable(src, o, bpn):
    if src == "bp3d":
        return bpn.get(o["name"], (o["name"], None))[0]
    n = o["name"]
    if src == "hubmap":
        n = re.sub(r"^(VH_[MF]_|Allen_)", "", n).replace("_", " ")
    return n


def to_frame(src, b):
    """Convert Blender-space bounds to meters, Z-up (BodyParts3D OBJ is mm and was imported Y-up)."""
    if src == "bp3d":
        # Blender's OBJ importer mapped file Z (up) to -Y and file Y to Z.
        xs = (b["min"][0] / 1000, b["max"][0] / 1000)
        ys = (b["min"][2] / 1000, b["max"][2] / 1000)
        zs = (-b["max"][1] / 1000, -b["min"][1] / 1000)
        return {"min": [xs[0], ys[0], zs[0]], "max": [xs[1], ys[1], zs[1]]}
    return b


def union(bs):
    return {"min": [min(b["min"][i] for b in bs) for i in range(3)], "max": [max(b["max"][i] for b in bs) for i in range(3)]}


def center(b):
    return [(b["min"][i] + b["max"][i]) / 2 for i in range(3)]


def main():
    bpn = bp3d_names()
    srcs = {"z-anatomy": load("z-anatomy"), "hubmap": load("hubmap"), "bp3d": load("bp3d")}
    out = []
    out.append("## Overall\n")
    out.append("| Source | Real meshes | Triangles | Watertight | Height (m) | Floor z (m) | Units as delivered |")
    out.append("|---|---:|---:|---:|---:|---:|---|")
    for s, r in srcs.items():
        objs = [o for o in r["objects"] if o["tris"] > 0 and not o["hidden"]]
        b = union([to_frame(s, o["bounds"]) for o in objs if o["bounds"]])
        wt = sum(1 for o in objs if o["nonManifoldEdges"] == 0)
        unit = "mm, file Z-up" if s == "bp3d" else "m, Z-up (Blender)"
        out.append(f"| {s} | {len(objs)} | {sum(o['tris'] for o in objs):,} | {wt} ({100*wt/len(objs):.0f} %) | {b['max'][2]-b['min'][2]:.3f} | {b['min'][2]:.3f} | {unit} |")

    for label, pat in SETS.items():
        rx = re.compile(pat, re.I)
        out.append(f"\n## {label}\n")
        out.append("| Source | Meshes | Triangles | Watertight | Size x·y·z (cm) | Center (m) | Example names |")
        out.append("|---|---:|---:|---:|---|---|---|")
        for s, r in srcs.items():
            objs = [o for o in r["objects"] if o["tris"] > 0 and not o["hidden"] and rx.search(readable(s, o, bpn))]
            if not objs:
                out.append(f"| {s} | 0 | – | – | – | – | (none found) |")
                continue
            b = union([to_frame(s, o["bounds"]) for o in objs])
            size = "·".join(f"{100*(b['max'][i]-b['min'][i]):.1f}" for i in range(3))
            c = ", ".join(f"{x:.3f}" for x in center(b))
            wt = sum(1 for o in objs if o["nonManifoldEdges"] == 0)
            ex = "; ".join(sorted({readable(s, o, bpn) for o in objs})[:4])
            out.append(f"| {s} | {len(objs)} | {sum(o['tris'] for o in objs):,} | {wt}/{len(objs)} | {size} | {c} | {ex} |")
    print("\n".join(out))


main()
