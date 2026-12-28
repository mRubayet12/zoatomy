"""Inspect a candidate source model in headless Blender and write a JSON report (Phase 1 evaluation).

Run with auto-exec disabled so no script embedded in a downloaded .blend can run:

  blender -b --factory-startup --disable-autoexec <file.blend> --python inspect_source.py -- --out report.json
  blender -b --factory-startup --disable-autoexec --python inspect_source.py -- --gltf model.glb --out report.json
  blender -b --factory-startup --disable-autoexec --python inspect_source.py -- --obj-dir dir/ --out report.json

Per mesh object: name, collections, parent, modifiers, vertex/triangle counts (after modifiers),
world-space bounds, non-manifold edges (0 = watertight), loose vertices, degenerate faces, materials.
"""

import argparse
import json
import os
import sys
import time

import bmesh
import bpy


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--out", required=True)
    p.add_argument("--gltf")
    p.add_argument("--obj-dir")
    p.add_argument("--limit", type=int, default=0, help="Max OBJ files to import (0 = all)")
    return p.parse_args(argv)


def import_sources(args):
    if args.gltf:
        bpy.ops.object.select_all(action="SELECT")
        bpy.ops.object.delete()
        bpy.ops.import_scene.gltf(filepath=args.gltf)
    if args.obj_dir:
        bpy.ops.object.select_all(action="SELECT")
        bpy.ops.object.delete()
        files = sorted(f for f in os.listdir(args.obj_dir) if f.lower().endswith(".obj"))
        if args.limit:
            files = files[: args.limit]
        for f in files:
            # OBJ files are Y-up; Blender converts to Z-up on import (forward -Z, up Y defaults).
            bpy.ops.wm.obj_import(filepath=os.path.join(args.obj_dir, f))


def world_bounds(obj):
    pts = [obj.matrix_world @ v.co for v in obj.data.vertices] if obj.type == "MESH" else []
    if not pts:
        return None
    mn = [min(p[i] for p in pts) for i in range(3)]
    mx = [max(p[i] for p in pts) for i in range(3)]
    return {"min": [round(x, 5) for x in mn], "max": [round(x, 5) for x in mx]}


def mesh_stats(obj, depsgraph):
    ev = obj.evaluated_get(depsgraph)
    me = ev.to_mesh()
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.transform(obj.matrix_world)
    tris = sum(len(f.verts) - 2 for f in bm.faces)
    non_manifold = sum(1 for e in bm.edges if not e.is_manifold)
    loose = sum(1 for v in bm.verts if not v.link_edges)
    degenerate = sum(1 for f in bm.faces if f.calc_area() < 1e-12)
    if bm.verts:
        xs = [v.co.x for v in bm.verts]
        ys = [v.co.y for v in bm.verts]
        zs = [v.co.z for v in bm.verts]
        bounds = {"min": [min(xs), min(ys), min(zs)], "max": [max(xs), max(ys), max(zs)]}
        bounds = {k: [round(x, 5) for x in v] for k, v in bounds.items()}
    else:
        bounds = None
    out = {
        "verts": len(bm.verts),
        "tris": tris,
        "nonManifoldEdges": non_manifold,
        "looseVerts": loose,
        "degenerateFaces": degenerate,
        "bounds": bounds,
    }
    bm.free()
    ev.to_mesh_clear()
    return out


def main():
    args = parse_args()
    t0 = time.time()
    import_sources(args)
    depsgraph = bpy.context.evaluated_depsgraph_get()
    objects = []
    for obj in bpy.context.scene.objects:
        if obj.type != "MESH":
            continue
        entry = {
            "name": obj.name,
            "data": obj.data.name,
            "collections": [c.name for c in obj.users_collection],
            "parent": obj.parent.name if obj.parent else None,
            "hidden": obj.hide_get() or obj.hide_viewport,
            "modifiers": [m.type for m in obj.modifiers],
            "materials": [s.material.name for s in obj.material_slots if s.material],
            "customProps": [k for k in obj.keys() if not k.startswith("_")],
        }
        entry.update(mesh_stats(obj, depsgraph))
        objects.append(entry)

    scene = bpy.context.scene
    report = {
        "file": bpy.data.filepath or args.gltf or args.obj_dir,
        "blenderVersion": bpy.app.version_string,
        "unitSystem": scene.unit_settings.system,
        "unitScale": scene.unit_settings.scale_length,
        "objectTypes": {t: sum(1 for o in scene.objects if o.type == t) for t in {o.type for o in scene.objects}},
        "collections": len(bpy.data.collections),
        "textBlocks": [t.name for t in bpy.data.texts],
        "meshObjects": len(objects),
        "totalTris": sum(o["tris"] for o in objects),
        "watertight": sum(1 for o in objects if o["nonManifoldEdges"] == 0),
        "seconds": round(time.time() - t0, 1),
        "objects": objects,
    }
    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    with open(args.out, "w") as f:
        json.dump(report, f)
    print(f"[inspect] {report['meshObjects']} meshes, {report['totalTris']} tris -> {args.out}")


main()
