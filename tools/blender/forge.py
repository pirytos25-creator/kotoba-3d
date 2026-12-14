"""Specyfikacja JSON -> GLB + podgląd PNG + raport pomiarów. Działa bez okna Blendera.

blender -b --factory-startup --python-exit-code 1 -P tools/blender/forge.py -- assets/specs/starter.json
"""
import json
import math
import re
import sys
from pathlib import Path

import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).parent))
from generators import GENERATORS  # noqa: E402
from kit import bounds, root, triangles  # noqa: E402

PROJECT = Path(__file__).resolve().parents[2]
NAME = re.compile(r"^kt_[a-z]+(_[a-z0-9]+)+$")
SCALE_TOLERANCE = 0.06  # dopuszczalne odchylenie od wymiaru ze specyfikacji


def clear():
    for ob in list(bpy.data.objects):
        bpy.data.objects.remove(ob, do_unlink=True)
    for group in (bpy.data.meshes, bpy.data.materials, bpy.data.lights, bpy.data.cameras):
        for item in list(group):
            group.remove(item)


def check(spec, low, high, tris):
    problems = []
    if not NAME.match(spec["id"]):
        problems.append("nazwa niezgodna ze standardem kt_<kategoria>_<nazwa>")
    for axis, actual, wanted in zip("xyz", high - low, spec["size"]):
        if abs(actual - wanted) > max(wanted * SCALE_TOLERANCE, 0.01):
            problems.append(f"wymiar {axis}: {actual:.3f} m, oczekiwano {wanted} m")
    if abs(low.z) > 0.001:
        problems.append(f"podstawa na z = {low.z:.3f}, nie na ziemi")
    if tris > spec["maxTriangles"]:
        problems.append(f"{tris} trójkątów, limit {spec['maxTriangles']}")
    return problems


def preview(low, high, target):
    scene = bpy.context.scene
    center, radius = (low + high) / 2, (high - low).length / 2
    camera = bpy.data.objects.new("preview_camera", bpy.data.cameras.new("preview_camera"))
    scene.collection.objects.link(camera)
    camera.data.lens = 60
    camera.data.clip_end = 1000
    direction = Vector((0.75, -1.15, 0.55)).normalized()
    camera.location = center + direction * radius / math.sin(camera.data.angle / 2) * 1.05
    camera.rotation_euler = (center - camera.location).to_track_quat("-Z", "Y").to_euler()
    sun = bpy.data.objects.new("preview_sun", bpy.data.lights.new("preview_sun", "SUN"))
    sun.data.energy, sun.data.angle = 3.2, 0.2
    sun.rotation_euler = (math.radians(48), math.radians(8), math.radians(35))
    scene.collection.objects.link(sun)
    if scene.world is None:
        scene.world = bpy.data.worlds.new("preview_world")
    background = next(n for n in scene.world.node_tree.nodes if n.type == "BACKGROUND")
    background.inputs["Color"].default_value = (0.62, 0.68, 0.75, 1)
    background.inputs["Strength"].default_value = 0.7
    scene.camera = camera
    scene.render.resolution_x = scene.render.resolution_y = 480
    scene.render.filepath = str(target)
    bpy.ops.render.render(write_still=True)


def main():
    args = sys.argv[sys.argv.index("--") + 1:]
    specs = json.loads((PROJECT / args[0]).read_text(encoding="utf-8"))
    raw, previews = PROJECT / "assets" / "raw", PROJECT / "assets" / "previews"
    raw.mkdir(parents=True, exist_ok=True)
    previews.mkdir(parents=True, exist_ok=True)
    report, failed = [], False
    for spec in specs["assets"]:
        clear()
        top = root(spec["id"])
        GENERATORS[spec["generator"]](top, **spec["params"])
        objects = [top, *top.children_recursive]
        low, high = bounds(objects)
        tris = triangles(objects)
        problems = check(spec, low, high, tris)
        failed |= bool(problems)
        top["vocabulary"] = ",".join(spec["vocabulary"])
        path = raw / f"{spec['id']}.glb"
        bpy.ops.export_scene.gltf(filepath=str(path), export_format="GLB", export_yup=True, export_apply=True,
                                  export_extras=True, export_animations=False, export_cameras=False, export_lights=False)
        preview(low, high, previews / f"{spec['id']}.png")
        report.append({"id": spec["id"], "triangles": tris, "size": [round(v, 3) for v in high - low],
                       "parts": sorted(o.name for o in objects if o.name.startswith("part_")),
                       "rawBytes": path.stat().st_size, "problems": problems})
        print("FORGE", spec["id"], tris, "tris", report[-1]["size"], problems or "ok")
    (PROJECT / "reports" / "asset-forge.json").write_text(
        json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")
    if failed:
        raise SystemExit(1)


main()
