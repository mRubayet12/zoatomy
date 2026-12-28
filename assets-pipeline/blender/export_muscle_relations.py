"""Export Z-Anatomy's own data for muscle relations (owner review 10), headless:

  blender -b --factory-startup --disable-autoexec Startup.blend \
    --python export_muscle_relations.py -- --json out.json

- Each muscle object's collections: Z-Anatomy links every muscle into a collection named after
  the nerve that supplies it (e.g. "Femoral nerve"); the nerve collections are those under the
  "Bonus collection" > "Nervous system" tree.
- Each attachment area in "2: Muscular insertions": named "<muscle>.o…" (origin) or "<muscle>.e…"
  (insertion), and parented to the bone it lies on.
Nothing is changed in the file.
"""
import json
import sys

import bpy

args = sys.argv[sys.argv.index("--") + 1 :]
out_path = args[args.index("--json") + 1]


def subtree(c, acc):
    acc.add(c.name)
    for ch in c.children:
        subtree(ch, acc)
    return acc


bonus = bpy.data.collections["Bonus collection"]
nervous = next(c for c in bonus.children if c.name == "Nervous system")
nerve_collections = sorted(subtree(nervous, set()) - {nervous.name})
# Nerve collections nest by branching (e.g. "Deep fibular nerve" inside "Common fibular nerve"
# inside "Sciatic nerve"): each one's parent collection.
nerve_parent = {}
for name in nerve_collections:
    for c in bpy.data.collections[name].children:
        nerve_parent[c.name] = name


def centre(o):
    """World-space centre of an object's bounding box (side by position)."""
    from mathutils import Vector

    pts = [o.matrix_world @ Vector(v) for v in o.bound_box]
    return [sum(p[i] for p in pts) / 8 for i in range(3)]


muscles = [
    {"name": o.name, "collections": sorted(c.name for c in o.users_collection)}
    for o in bpy.data.collections["4: Muscular system"].all_objects
    if o.type == "MESH"
]
areas = []
for o in bpy.data.collections["2: Muscular insertions"].all_objects:
    areas.append(
        {
            "name": o.name,
            "parent": o.parent.name if o.parent else None,
            "centre": centre(o),
            "parentCentre": centre(o.parent) if o.parent else None,
        }
    )
# A left and a right reference, to tell which side a position is on.
ref = {n: centre(bpy.data.objects[n]) for n in ("Femur.l", "Femur.r")}

json.dump(
    {
        "nerveCollections": nerve_collections,
        "nerveParent": nerve_parent,
        "muscles": muscles,
        "areas": areas,
        "reference": ref,
    },
    open(out_path, "w"),
    indent=1,
)
print(f"muscle relations: {len(muscles)} muscles, {len(areas)} attachment areas")
