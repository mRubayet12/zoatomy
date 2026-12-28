"""Export named structure sets from a source .blend to GLB (Phase 1 evaluation; base of the import step).

  blender -b --factory-startup --disable-autoexec source.blend --python export_sets.py -- \
      --sets sets.json --outdir dir [--include-hidden]

For each set: objects whose names match the regex (meshes, plus bevelled curves converted to meshes)
are copied with modifiers applied into a clean scene and exported as <outdir>/<set>.glb.
Objects hidden in the source file are skipped unless --include-hidden is given.
"""

import argparse
import json
import os
import re
import sys

import bpy


def args_():
    argv = sys.argv[sys.argv.index("--") + 1 :]
    p = argparse.ArgumentParser()
    p.add_argument("--sets", required=True)
    p.add_argument("--outdir", required=True)
    p.add_argument("--include-hidden", action="store_true")
    return p.parse_args(argv)


def is_geometry(o):
    if o.type == "MESH":
        return len(o.data.polygons) > 0
    if o.type == "CURVE":
        return o.data.bevel_depth > 0 or o.data.bevel_object is not None
    return False


def main():
    a = args_()
    sets = json.load(open(a.sets))
    os.makedirs(a.outdir, exist_ok=True)
    src_scene = bpy.context.scene
    depsgraph = bpy.context.evaluated_depsgraph_get()
    for name, pat in sets.items():
        rx = re.compile(pat, re.I)
        objs = [
            o
            for o in src_scene.objects
            if is_geometry(o) and rx.search(o.name) and (a.include_hidden or not (o.hide_get() or o.hide_viewport))
        ]
        scene = bpy.data.scenes.new(f"export-{name}")
        for o in objs:
            ev = o.evaluated_get(depsgraph)
            me = bpy.data.meshes.new_from_object(ev, preserve_all_data_layers=False, depsgraph=depsgraph)
            me.transform(o.matrix_world)
            copy = bpy.data.objects.new(o.name, me)
            scene.collection.objects.link(copy)
        out = os.path.join(a.outdir, re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-") + ".glb")
        if objs:
            window_scene = bpy.context.window.scene if bpy.context.window else None
            with bpy.context.temp_override(scene=scene, view_layer=scene.view_layers[0]):
                bpy.ops.export_scene.gltf(filepath=out, use_active_scene=True, export_apply=True, export_extras=True)
            del window_scene
        print(f"[export] {name}: {len(objs)} objects -> {out if objs else '(none)'}", flush=True)
        bpy.data.scenes.remove(scene)


main()
