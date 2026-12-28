"""Render comparison images of named structure sets from a candidate source (Phase 1 evaluation).

  blender -b --factory-startup --disable-autoexec [file.blend] --python render_sets.py -- \
      --source z-anatomy|hubmap|bp3d [--gltf f.glb | --obj-dir d] --sets sets.json --outdir dir

sets.json: {"Skull": "<regex>", ...}. Matching objects (meshes, and bevelled curves for nerves and
vessels) are shown; everything else is hidden. Anterior view (camera on -Y looking +Y), Workbench.
"""

import argparse
import json
import math
import os
import re
import sys

import bpy
from mathutils import Vector


def args_():
    argv = sys.argv[sys.argv.index("--") + 1 :]
    p = argparse.ArgumentParser()
    p.add_argument("--source", required=True)
    p.add_argument("--gltf")
    p.add_argument("--obj-dir")
    p.add_argument("--sets", required=True)
    p.add_argument("--outdir", required=True)
    p.add_argument("--res", type=int, default=640)
    p.add_argument("--raw-names", action="store_true", help="Match patterns against object names as stored")
    return p.parse_args(argv)


def import_(a):
    if a.gltf or a.obj_dir:
        bpy.ops.object.select_all(action="SELECT")
        bpy.ops.object.delete()
    if a.gltf:
        bpy.ops.import_scene.gltf(filepath=a.gltf)
    if a.obj_dir:
        names = {}
        for f in sorted(os.listdir(a.obj_dir)):
            if not f.endswith(".obj"):
                continue
            path = os.path.join(a.obj_dir, f)
            with open(path, errors="replace") as fh:
                m = re.search(r"# English name : (.+)", fh.read(800))
            before = set(bpy.data.objects)
            # BodyParts3D files are Z-up millimeters.
            bpy.ops.wm.obj_import(filepath=path, forward_axis="Y", up_axis="Z", global_scale=0.001)
            for o in set(bpy.data.objects) - before:
                o["label"] = m.group(1).strip() if m else f
    bpy.context.view_layer.update()


def label(src, o):
    if RAW_NAMES:
        return o.name
    if src == "bp3d":
        return o.get("label", o.name)
    if src == "hubmap":
        return re.sub(r"^(VH_[MF]_|Allen_)", "", o.name).replace("_", " ")
    return o.name


def renderable(o):
    if o.type == "MESH":
        return len(o.data.polygons) > 0
    if o.type == "CURVE":
        return o.data.bevel_depth > 0 or o.data.bevel_object is not None
    return False


def bounds(objs):
    dg = bpy.context.evaluated_depsgraph_get()
    mn = Vector((1e9, 1e9, 1e9))
    mx = -mn
    for o in objs:
        ev = o.evaluated_get(dg)
        for c in ev.bound_box:
            w = o.matrix_world @ Vector(c)
            mn = Vector(map(min, mn, w))
            mx = Vector(map(max, mx, w))
    return mn, mx


def setup_scene(res):
    s = bpy.context.scene
    s.render.engine = "BLENDER_WORKBENCH"
    s.render.use_freestyle = False  # some source files enable Freestyle lines, which is very slow
    s.display.shading.light = "STUDIO"
    s.display.shading.color_type = "SINGLE"
    s.display.shading.single_color = (0.85, 0.82, 0.74)
    s.display.shading.show_cavity = True
    s.display.shading.show_object_outline = False
    s.render.resolution_x = res
    s.render.resolution_y = res
    s.render.film_transparent = False
    s.world = s.world or bpy.data.worlds.new("w")
    s.world.use_nodes = False
    s.world.color = (0.05, 0.05, 0.06)
    s.display.shading.background_type = "WORLD"
    cam = bpy.data.objects.get("EvalCam")
    if not cam:
        cam = bpy.data.objects.new("EvalCam", bpy.data.cameras.new("EvalCam"))
        s.collection.objects.link(cam)
    cam.data.type = "ORTHO"
    s.camera = cam
    return cam


def render_set(a, name, pat, cam):
    rx = re.compile(pat, re.I)
    # Delete everything that is not shown, so modifiers on hidden objects are never evaluated.
    cands = [
        o
        for o in bpy.context.scene.objects
        if renderable(o) and not (o.hide_get() or o.hide_viewport) and rx.search(label(a.source, o))
    ]
    # Frame on meshes when the set has any; curves (nerves, vessels) only for curve-only sets.
    meshes = [o for o in cands if o.type == "MESH"]
    keep = meshes or cands
    keep_set = set(keep) | {cam}
    for o in list(bpy.context.scene.objects):
        if o not in keep_set:
            bpy.data.objects.remove(o, do_unlink=True)
    if not keep:
        print(f"[render] {a.source} {name}: no matches", flush=True)
        return
    for o in keep:
        o.hide_render = False
        o.hide_viewport = False
        for m in getattr(o, "modifiers", []):
            if m.type == "SUBSURF":
                m.render_levels = m.levels
            if m.type == "HOOK":
                m.show_render = False
    mn, mx = bounds(keep)
    c = (mn + mx) / 2
    cam.data.ortho_scale = max(mx.x - mn.x, mx.z - mn.z) * 1.1
    cam.location = (c.x, c.y - 5, c.z)
    cam.rotation_euler = (math.pi / 2, 0, 0)
    cam.data.clip_end = 20
    out = os.path.join(a.outdir, f"{a.source}--{re.sub(r'[^a-z0-9]+', '-', name.lower())}.png")
    bpy.context.scene.render.filepath = out
    bpy.ops.render.render(write_still=True)
    print(f"[render] {a.source} {name}: {len(keep)} objects -> {out}", flush=True)


RAW_NAMES = False


def main():
    global RAW_NAMES
    a = args_()
    RAW_NAMES = a.raw_names
    sets = json.load(open(a.sets))
    os.makedirs(a.outdir, exist_ok=True)
    blend = bpy.data.filepath
    for name, pat in sets.items():
        if blend:
            bpy.ops.wm.open_mainfile(filepath=blend, load_ui=False, use_scripts=False)
        else:
            bpy.ops.wm.read_factory_settings(use_empty=True)
        import_(a)
        cam = setup_scene(a.res)
        render_set(a, name, pat, cam)


main()
