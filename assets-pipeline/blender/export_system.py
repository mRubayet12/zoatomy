"""Export one system from the Z-Anatomy .blend as a raw GLB plus a JSON description of its objects.

  blender -b --factory-startup --disable-autoexec Startup.blend --python export_system.py -- \
      --collection "1: Skeletal system" --glb out/raw/skeletal.glb --json out/raw/skeletal.source.json

Only visible geometry is exported (meshes with faces, and bevelled curves converted to meshes),
with modifiers applied at viewport levels. Node names are the Z-Anatomy object names, and
`extras.sourceName` repeats them. IDs, catalog data and chunking are done later in Node
(assets-pipeline/import), so this script contains no anatomy logic.
"""

import argparse
import json
import os
import re
import sys

import math

import bmesh
import bpy
from mathutils import Matrix


def args_():
    argv = sys.argv[sys.argv.index("--") + 1 :]
    p = argparse.ArgumentParser()
    p.add_argument("--collection", required=True)
    p.add_argument("--glb", required=True)
    p.add_argument("--json", required=True)
    p.add_argument("--subdivide-below", type=int, default=0, help="Apply one Catmull-Clark level to meshes with fewer triangles")
    p.add_argument("--subdivide-twice-below", type=int, default=0, help="Apply two levels instead to meshes with fewer triangles than this")
    # Fuse many surface patches into one closed surface (e.g. Z-Anatomy's skin tiles, ADR 0012).
    p.add_argument(
        "--smooth-angle",
        type=float,
        default=0.0,
        help="Extra Catmull-Clark level for meshes whose median dihedral angle (degrees) is above this",
    )
    p.add_argument("--smooth-max-tris", type=int, default=0, help="Only meshes below this many triangles get the extra level")
    p.add_argument(
        "--smooth-names",
        default="[]",
        help="JSON list of name patterns (regex) that get the extra level whatever their angle: large "
        "bones with few triangles whose silhouettes look faceted up close (ADR 0018)",
    )
    p.add_argument(
        "--curve-spec",
        default="",
        help='JSON [{"minRadius": m, "bevelResolution": n, "resolutionU": n}, ...] largest first: '
        "tube resolution by the curve's median radius (vessels, nerves); caps filled",
    )
    p.add_argument(
        "--merge-spec",
        default="",
        help='JSON {"skipMaterials": [...], "groups": [{"name", "voxel", "targetTris", "chainIncludes"?, "nameSuffix"?}]}; '
        "objects go to the first matching group (a group without conditions takes the rest)",
    )
    p.add_argument(
        "--split-curves",
        default="[]",
        help='JSON [{"name", "fraction", "first", "rest"}]: split a one-spline Bezier curve at the '
        "control point nearest that fraction of its length (from the spline's start) into two "
        "objects, `first` (start side) and `rest`; both keep the original's settings and parent",
    )
    p.add_argument(
        "--split-meshes",
        default="[]",
        help='JSON [{"name", "below", "above", "atCurveStart" | "plane": {"co", "no"}}]: cut a mesh '
        "with the horizontal plane through the start point of a curve (world height, taken before "
        "any curve split), or with a given plane (Blender world coordinates; `below` is the side "
        "the normal points away from); the cut faces are filled",
    )
    p.add_argument(
        "--mirror-from",
        default="{}",
        help='JSON {"target": "source"}: export the target object as the mirror image (across '
        "x = 0) of the source object's evaluated mesh, for a left part that is defective in the "
        "source while its right counterpart is sound",
    )
    p.add_argument(
        "--rename",
        default="{}",
        help='JSON {"source name": "export name"}: objects exported under another name '
        "(e.g. a source label corrected after review, ADR 0024)",
    )
    return p.parse_args(argv)


def skip_reason(o):
    """Why is_geometry() rejected an object, for the import summary (labels are counted, not listed)."""
    if o.type == "FONT":
        return "label text"
    if o.type == "MESH" and len(o.data.polygons) == 0 and o.name.endswith((".j", ".i")):
        return "label anchor"
    if o.hide_get() or o.hide_viewport:
        return "hidden"
    if o.type == "MESH":
        return "no faces"
    if o.type == "CURVE":
        return "curve without thickness"
    return f"type {o.type}"


def is_geometry(o):
    if o.hide_get() or o.hide_viewport:
        return False
    if o.type == "MESH":
        if len(o.data.polygons) > 0:
            return True
        # Objects built by modifiers have no base faces (geometry nodes: the "Mucosa of stomach";
        # Skin + Subdivision on an edge skeleton: tendon sheaths). Judge them by their evaluated mesh
        # (owner review 2026-12-24).
        if any(m.show_viewport for m in o.modifiers):
            ev = o.evaluated_get(bpy.context.evaluated_depsgraph_get())
            me = ev.to_mesh()
            n = len(me.polygons)
            ev.to_mesh_clear()
            return n > 0
        return False
    if o.type == "CURVE":
        return o.data.bevel_depth > 0 or o.data.bevel_object is not None
    return False


def subdivide(me, levels):
    """Catmull-Clark levels for low-poly meshes, so small bones have smooth silhouettes up close."""
    tmp = bpy.data.objects.new("_subdiv_tmp", me)
    # Link into the active scene so the context depsgraph evaluates the modifier.
    bpy.context.scene.collection.objects.link(tmp)
    mod = tmp.modifiers.new("subdiv", "SUBSURF")
    mod.levels = levels
    mod.render_levels = levels
    mod.subdivision_type = "CATMULL_CLARK"
    dg = bpy.context.evaluated_depsgraph_get()
    dg.update()
    out = bpy.data.meshes.new_from_object(tmp.evaluated_get(dg), preserve_all_data_layers=False, depsgraph=dg)
    bpy.data.objects.remove(tmp, do_unlink=True)
    return out


def apply_modifier(me, kind, **props):
    """Applies one modifier to a mesh via a temporary object in the active scene."""
    tmp = bpy.data.objects.new("_mod_tmp", me)
    bpy.context.scene.collection.objects.link(tmp)
    mod = tmp.modifiers.new("m", kind)
    for k, v in props.items():
        setattr(mod, k, v)
    dg = bpy.context.evaluated_depsgraph_get()
    dg.update()
    out = bpy.data.meshes.new_from_object(tmp.evaluated_get(dg), preserve_all_data_layers=False, depsgraph=dg)
    bpy.data.objects.remove(tmp, do_unlink=True)
    return out


def join_tiles(meshes, weld, thickness, levels):
    """Joins open surface tiles without remeshing (owner review 11): welds shared seams, smooths
    with Catmull-Clark and gives the sheet a small thickness so it is closed and visible from both
    sides. Voxel remeshing loses folds thinner than the voxel, which emptied the auricle."""
    bm = bmesh.new()
    for me in meshes:
        bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=weld)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    joined = bpy.data.meshes.new("_joined")
    bm.to_mesh(joined)
    bm.free()
    out = subdivide(joined, levels) if levels else joined
    if thickness:
        out = apply_modifier(out, "SOLIDIFY", thickness=thickness, offset=-1.0, use_even_offset=False, use_rim=True)
    out.shade_smooth()
    return out


def fuse(meshes, voxel, target_tris):
    """Joins meshes, voxel-remeshes them into one closed surface (closing gaps and grooves narrower
    than the voxel), decimates to the target and shades smooth."""
    bm = bmesh.new()
    for me in meshes:
        bm.from_mesh(me)
    joined = bpy.data.meshes.new("_fused")
    bm.to_mesh(joined)
    bm.free()
    remeshed = apply_modifier(joined, "REMESH", mode="VOXEL", voxel_size=voxel, adaptivity=0.0, use_smooth_shade=True)
    tris = sum(len(p.vertices) - 2 for p in remeshed.polygons)
    out = remeshed
    if tris > target_tris:
        out = apply_modifier(remeshed, "DECIMATE", decimate_type="COLLAPSE", ratio=target_tris / tris)
    out.shade_smooth()
    return out


def tune_curves(objects, spec):
    """Sets each bevelled curve's tube resolution from its median real radius (spec, largest first)
    and fills the end caps, so thick vessels stay round and thin ones stay cheap (ADR 0013)."""
    for o in objects:
        if o.type != "CURVE" or not is_geometry(o):
            continue
        d = o.data
        scale = max(o.matrix_world.to_scale())
        radii = sorted(bp.radius for sp in d.splines for bp in sp.bezier_points) or [1.0]
        r = radii[len(radii) // 2] * d.bevel_depth * scale
        rule = next((t for t in spec if r >= t["minRadius"]), spec[-1])
        d.bevel_resolution = rule["bevelResolution"]
        d.resolution_u = rule["resolutionU"]
        d.use_fill_caps = True
        for sp in d.splines:
            sp.use_smooth = True


def angularity(me):
    """Median angle (degrees) between adjacent triangles: high when a smooth-shaded surface is
    coarse everywhere, so it looks faceted up close. Sharp anatomical crests barely move the median."""
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    angles = sorted(e.calc_face_angle(0.0) for e in bm.edges if e.is_manifold)
    bm.free()
    if not angles:
        return 0.0
    return math.degrees(angles[len(angles) // 2])


def parent_chain(o):
    out = []
    p = o.parent
    while p:
        out.append({"name": p.name, "type": p.type})
        p = p.parent
    return out


def flip_faces(me):
    """Reverses the winding (and so the normals) of every face of a mesh."""
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
    bm.to_mesh(me)
    bm.free()


def curve_start_height(name):
    o = bpy.data.objects[name]
    sp = o.data.splines[0]
    co = sp.bezier_points[0].co if sp.type == "BEZIER" else sp.points[0].co.xyz
    return (o.matrix_world @ co).z


def split_curve(src, spec):
    """Splits a one-spline Bezier curve at the control point nearest `fraction` of its length."""
    from mathutils.geometry import interpolate_bezier

    o = bpy.data.objects[spec["name"]]
    if len(o.data.splines) != 1 or o.data.splines[0].type != "BEZIER":
        raise SystemExit(f"split-curves: {o.name} must have exactly one Bezier spline")
    sp = o.data.splines[0]
    pts = sp.bezier_points
    M = o.matrix_world
    cum = [0.0]
    for i in range(len(pts) - 1):
        seg = interpolate_bezier(
            M @ pts[i].co, M @ pts[i].handle_right, M @ pts[i + 1].handle_left, M @ pts[i + 1].co, 24
        )
        cum.append(cum[-1] + sum((seg[j + 1] - seg[j]).length for j in range(len(seg) - 1)))
    total = cum[-1]
    k = min(range(1, len(pts) - 1), key=lambda i: abs(cum[i] / total - spec["fraction"]))

    # The tube is built once from the whole curve and cut at control point k (split_tube): two
    # separate curves each start a fresh twist, so their end rings didn't line up (owner review A3).
    P = M @ pts[k].co
    T = (M @ pts[k].handle_right - M @ pts[k].handle_left).normalized()
    print(
        f"[export-system] split curve '{o.name}' at control point {k}/{len(pts) - 1}: "
        f"{cum[k] / total:.3f} of {total:.3f} m from its start -> '{spec['first']}' + '{spec['rest']}'"
    )
    return {"object": o.name, "k": k, "first": spec["first"], "rest": spec["rest"], "point": P, "tangent": T, "start": M @ pts[0].co}


def weld_coincident(me, dist=1e-7):
    """Merges vertices at the same position. A bevelled curve's filled end caps are separate islands
    sitting exactly on the tube's end rings; welding closes the tube (owner review A4)."""
    bm = bmesh.new()
    bm.from_mesh(me)
    n = len(bm.verts)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=dist)
    if len(bm.verts) != n:
        bm.to_mesh(me)
    bm.free()
    return me


def _normal_key(co):
    return (round(co.x, 6), round(co.y, 6), round(co.z, 6))


def _halves(bm, side_of_face, ring_edges):
    """Builds the two halves of `bm` (faces split by `side_of_face`), caps the cut and keeps the
    uncut surface's smooth normals on the wall, so both sides shade identically at the seam. Caps
    are flat, so they get their own vertices in glTF and the wall's cut edge stays a locked border
    when lower-detail versions are made (owner review A2)."""
    bm.normal_update()
    smooth = {_normal_key(v.co): v.normal.copy() for v in bm.verts}
    ring = {_normal_key(v.co) for e in ring_edges for v in e.verts}
    sides = [side_of_face(f) for f in bm.faces]
    out = []
    for keep in (False, True):
        h = bm.copy()
        h.faces.ensure_lookup_table()
        bmesh.ops.delete(h, geom=[f for f, sd in zip(h.faces, sides) if sd != keep], context="FACES")
        border = [e for e in h.edges if e.is_boundary and all(_normal_key(v.co) in ring for v in e.verts)]
        caps = bmesh.ops.holes_fill(h, edges=border, sides=0)["faces"] if border else []
        for f in caps:
            f.smooth = False
        bmesh.ops.recalc_face_normals(h, faces=h.faces[:])
        me = bpy.data.meshes.new("_half")
        h.to_mesh(me)
        h.free()
        normals = []
        for poly in me.polygons:
            for li in poly.loop_indices:
                v = me.vertices[me.loops[li].vertex_index]
                normals.append(smooth.get(_normal_key(v.co), poly.normal) if poly.use_smooth else poly.normal)
        me.normals_split_custom_set(normals)
        out.append(me)
    return out[0], out[1]


def split_tube(me, cut):
    """Cuts a curve's tube mesh at the vertex ring through cut["point"]; returns (first, rest)."""
    bm = bmesh.new()
    bm.from_mesh(me)
    P, T = cut["point"], cut["tangent"]
    # A bevelled curve's mesh is a grid in ring order: (points - 1) × resolution + 1 rings of equal
    # size. The ring through control point k is ring k × resolution (checked by its distances).
    o = bpy.data.objects[cut["object"]]
    sp = o.data.splines[0]
    res, n = sp.resolution_u, len(sp.bezier_points)
    rings = (n - 1) * res + 1
    size = len(bm.verts) // rings
    # Filled end caps add their own vertices after the grid (at most two rings' worth).
    if size < 3 or len(bm.verts) - size * rings > 2 * size + 2:
        raise SystemExit(f"split-curves: {o.name}'s tube is not a ring grid ({len(bm.verts)} vertices, {rings} rings)")
    bm.verts.ensure_lookup_table()
    start = cut["k"] * res * size
    near = [bm.verts[i] for i in range(start, start + size)]
    radii = [(v.co - P).length for v in near]
    if max(radii) - min(radii) > 0.02 * max(radii):
        raise SystemExit(f"split-curves: ring {cut['k'] * res} is not centred on the split point")
    print(f"[export-system] tube ring at the split: {size} vertices, radius {min(radii) * 1000:.2f}–{max(radii) * 1000:.2f} mm")
    ring_v = set(near)
    barrier = [e for e in bm.edges if all(v in ring_v for v in e.verts)]
    if len(barrier) < 3:
        raise SystemExit(f"split-curves: no vertex ring at the split point ({len(near)} vertices)")
    # Faces by ring: those between rings K and K+1 or later are the rest. The end caps are separate
    # islands after the grid; each goes with the end it is nearer.
    K = cut["k"] * res
    grid = size * rings
    start_pt = cut["start"]

    def is_rest(f):
        idx = [v.index // size for v in f.verts if v.index < grid]
        if idx:
            return max(idx) > K
        # A cap: the one at the curve's start goes with the first part, the other with the rest.
        return (f.calc_center_median() - start_pt).length > 0.02

    first = {f for f in bm.faces if not is_rest(f)}
    if not first or len(first) == len(bm.faces):
        raise SystemExit("split-curves: the ring does not separate the tube")
    a, b = _halves(bm, lambda f: f not in first, barrier)
    bm.free()
    return a, b


def split_mesh(me, co, no, radius=None):
    """Splits `me` (see _split_mesh) and gives both halves the source's materials, so the material
    rules classify them like the whole object."""
    below, above = _split_mesh(me, co, no, radius)
    for half in (below, above):
        for m in me.materials:
            half.materials.append(m)
    return below, above


def _split_mesh(me, co, no, radius=None):
    """Returns (below, above) halves of a world-space mesh cut by a plane, with matching cut edges,
    flat caps and shared normals (see _halves). With `radius`, the cut is local: faces are separated
    only along cut edges within `radius` of `co`, and the rest of the mesh follows by connectivity,
    so a tube that crosses the infinite plane again further away stays whole there (ADR 0027)."""
    from mathutils import Vector

    bm = bmesh.new()
    bm.from_mesh(me)
    co, no = Vector(co), Vector(no)
    res = bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=co, plane_no=no)
    cut = [e for e in res["geom_cut"] if isinstance(e, bmesh.types.BMEdge)]
    if radius is None:
        below, above = _halves(bm, lambda f: (f.calc_center_median() - co).dot(no) > 0, cut)
        bm.free()
        return below, above
    cut = [e for e in cut if ((e.verts[0].co + e.verts[1].co) / 2 - co).length <= radius]
    if not cut:
        raise SystemExit(f"split: no cut edges within {radius} m of {tuple(co)}")
    blocked = set(cut)
    bm.faces.ensure_lookup_table()
    parent = list(range(len(bm.faces)))

    def find(x):
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    for e in bm.edges:
        if e in blocked:
            continue
        fs = list(e.link_faces)
        for f in fs[1:]:
            parent[find(f.index)] = find(fs[0].index)
    far = set()
    near = set()
    for e in cut:
        for f in e.link_faces:
            ((far if (f.calc_center_median() - co).dot(no) > 0 else near)).add(find(f.index))
    if far & near or not far or not near:
        raise SystemExit(f"split: the local cut at {tuple(co)} does not divide the mesh")
    below, above = _halves(bm, lambda f: find(f.index) in far, cut)
    bm.free()
    return below, above


def main():
    a = args_()
    src = bpy.data.collections[a.collection]
    for old, new in json.loads(a.rename).items():
        obj = bpy.data.objects.get(old)
        if obj is None:
            raise SystemExit(f"rename: no object named {old!r}")
        obj.name = new
        if obj.name != new:
            raise SystemExit(f"rename: {new!r} is already taken")
        print(f"[export-system] renamed {old!r} -> {new!r}")
    mirror_from = json.loads(a.mirror_from)
    mesh_splits = json.loads(a.split_meshes)
    # Planes first: heights come from curves that may be split next.
    split_planes = {}
    for m in mesh_splits:
        if "plane" in m:
            split_planes[m["name"]] = (tuple(m["plane"]["co"]), tuple(m["plane"]["no"]), m["plane"].get("radius"))
        else:
            split_planes[m["name"]] = ((0.0, 0.0, curve_start_height(m["atCurveStart"])), (0.0, 0.0, 1.0), None)
    curve_cuts = {spec["name"]: split_curve(src, spec) for spec in json.loads(a.split_curves)}
    if a.curve_spec:
        tune_curves(src.all_objects, json.loads(a.curve_spec))
    depsgraph = bpy.context.evaluated_depsgraph_get()
    depsgraph.update()
    scene = bpy.data.scenes.new("zoatomy-export")
    rows = []
    skipped = []
    spec = json.loads(a.merge_spec) if a.merge_spec else None
    skip = spec["skipMaterials"] if spec else []
    groups = spec["groups"] if spec else []
    to_fuse = {g["name"]: [] for g in groups}
    fuse_parents = None
    items = []

    def group_for(name, chain):
        labels = [c["name"] for c in chain]
        for g in groups:
            if "chainIncludes" in g and g["chainIncludes"] not in labels:
                continue
            if "nameSuffix" in g and not name.endswith(g["nameSuffix"]):
                continue
            if "excludePattern" in g and re.search(g["excludePattern"], name):
                continue
            return g["name"]
        return None

    for o in sorted(src.objects, key=lambda x: x.name):
        if not is_geometry(o):
            skipped.append({"name": o.name, "type": o.type, "reason": skip_reason(o), "parents": [c["name"] for c in parent_chain(o)]})
            continue
        mirror_src = mirror_from.get(o.name)
        geo = bpy.data.objects[mirror_src] if mirror_src else o
        ev = geo.evaluated_get(depsgraph)
        me = bpy.data.meshes.new_from_object(ev, preserve_all_data_layers=False, depsgraph=depsgraph)
        me.transform(geo.matrix_world)
        if mirror_src:
            # Mirror across the body's midline (x = 0), then restore outward-facing winding.
            me.transform(Matrix.Scale(-1.0, 4, (1.0, 0.0, 0.0)))
            flip_faces(me)
            print(f"[export-system] {o.name}: mirror image of {mirror_src}")
        # Mirrored objects (negative scale; most ".l" objects in Z-Anatomy are mirror copies) keep
        # their winding when the transform is baked, so their faces end up pointing inward and
        # front-face rendering shows the inside (owner review 2026-12-23). Flip them back.
        if geo.matrix_world.determinant() < 0:
            flip_faces(me)
        first = me.materials[0].name if len(me.materials) and me.materials[0] else ""
        chain = parent_chain(o)
        target = group_for(o.name, chain) if groups and first not in skip else None
        if target:
            g_spec = next(g for g in groups if g["name"] == target)
            # A voxel remesh only keeps closed volumes. Z-Anatomy gives its skin tiles a solidify
            # modifier (3 mm, inward); the few without one (the dorsal skin of the toes) are open
            # sheets that the remesh dropped, leaving the toes uncovered (owner review 7). They get
            # the same thickness as their neighbours, inward, so the outer surface stays where it is.
            if g_spec.get("thicken") and g_spec.get("mode") != "join" and not any(m.type == "SOLIDIFY" for m in o.modifiers):
                me = apply_modifier(me, "SOLIDIFY", thickness=g_spec["thicken"], offset=-1.0, use_rim=True)
                print(f"[export-system] {o.name}: open tile thickened {g_spec['thicken'] * 1000:.1f} mm inward before fusing")
            to_fuse[target].append(me)
            # Fused objects hang under the collection's top group label.
            if fuse_parents is None and chain:
                fuse_parents = [chain[-1]]
            continue
        cut = curve_cuts.get(o.name)
        if cut:
            first_me, rest_me = (weld_coincident(h) for h in split_tube(me, cut))
            items.append((cut["first"], o.type, chain, first_me, False))
            items.append((cut["rest"], o.type, chain, rest_me, False))
            continue
        if o.type == "CURVE":
            weld_coincident(me)
        # Splits can chain: a half named like another split's source is split again (e.g. the
        # spongy urethra cut from the urethra, then trimmed flush with the glans).
        def split_into(name, mesh):
            split = next((m for m in mesh_splits if m["name"] == name), None)
            if not split:
                items.append((name, o.type, chain, mesh, False))
                return
            co, no, radius = split_planes[name]
            below, above = split_mesh(mesh, co, no, radius)
            print(f"[export-system] split mesh '{name}' by the plane through {co} normal {no}")
            for half_name, half in ((split["below"], below), (split["above"], above)):
                if half_name == name:
                    items.append((half_name, o.type, chain, half, False))
                else:
                    split_into(half_name, half)

        split_into(o.name, me)
    for g in groups:
        meshes = to_fuse[g["name"]]
        if not meshes:
            continue
        if g.get("mode") == "join":
            fused = join_tiles(meshes, g.get("weld", 0.0002), g.get("thickness", 0.0), g.get("levels", 0))
            print(f"[export-system] joined {len(meshes)} tiles into '{g['name']}' (no remesh)")
        else:
            fused = fuse(meshes, g["voxel"], g["targetTris"])
            print(f"[export-system] fused {len(meshes)} patches into '{g['name']}' ({g['voxel'] * 1000:.1f} mm voxels)")
        items.append((g["name"], "MESH", fuse_parents or [], fused, True))
    smooth_names = json.loads(a.smooth_names)
    for name, otype, parents, me, is_fused in items:
        source_tris = sum(len(p.vertices) - 2 for p in me.polygons)
        levels = 0
        if a.subdivide_twice_below and source_tris < a.subdivide_twice_below:
            levels = 2
        elif a.subdivide_below and source_tris < a.subdivide_below:
            levels = 1
        # Only real meshes: curve tubes get their resolution from --curve-spec instead.
        if levels and not is_fused and otype == "MESH":
            me = subdivide(me, levels)
        # Smoothness pass (ADR 0016): one more level where the mesh still looks angular.
        ang_before = angularity(me) if otype == "MESH" else 0.0
        ang = ang_before
        smoothed = False
        by_name = any(re.search(pat, name) for pat in smooth_names)
        if (
            (a.smooth_angle or by_name)
            and not is_fused
            and otype == "MESH"
            and (ang_before > a.smooth_angle or by_name)
            and sum(len(p.vertices) - 2 for p in me.polygons) < a.smooth_max_tris
        ):
            me = subdivide(me, 1)
            levels += 1
            smoothed = True
            ang = angularity(me)
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.triangulate(bm, faces=bm.faces[:])
        non_manifold = sum(1 for e in bm.edges if not e.is_manifold)
        xs = [v.co.x for v in bm.verts]
        ys = [v.co.y for v in bm.verts]
        zs = [v.co.z for v in bm.verts]
        bm.to_mesh(me)
        tris = len(bm.faces)
        bm.free()
        copy = bpy.data.objects.new(name, me)
        copy["sourceName"] = name
        scene.collection.objects.link(copy)
        rows.append(
            {
                "name": name,
                "sourceType": otype,
                "parents": parents,
                "fused": is_fused,
                "tris": tris,
                "nonManifoldEdges": non_manifold,
                "sourceTris": source_tris,
                "angularity": round(ang, 2),
                "angularityBefore": round(ang_before, 2),
                "smoothed": smoothed,
                # Source material names per mesh part, in order (e.g. a muscle belly and its tendon).
                "materials": [m.name for m in me.materials if m],
                "subdivided": levels > 0,
                "subdivisionLevels": levels,
                # Blender space: Z-up, −Y anterior, +X subject's left.
                "bounds": {"min": [min(xs), min(ys), min(zs)], "max": [max(xs), max(ys), max(zs)]},
            }
        )
    os.makedirs(os.path.dirname(os.path.abspath(a.glb)), exist_ok=True)
    with bpy.context.temp_override(scene=scene, view_layer=scene.view_layers[0]):
        bpy.ops.export_scene.gltf(
            filepath=a.glb,
            use_active_scene=True,
            export_format="GLB",
            export_apply=True,
            export_extras=True,
            export_yup=True,
            export_materials="NONE",
            export_texcoords=False,
        )
    with open(a.json, "w") as f:
        json.dump({"collection": a.collection, "blenderVersion": bpy.app.version_string, "objects": rows, "skipped": skipped}, f, indent=1)
    print(f"[export-system] {a.collection}: {len(rows)} objects, {sum(r['tris'] for r in rows)} tris -> {a.glb}")


main()
