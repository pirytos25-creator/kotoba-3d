"""Wspólne klocki fabryki: paleta materiałów, budowanie siatek, UV w metrach."""
import math

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

KEN = 1.82  # moduł budynków; mata tatami ma 1 x 0,5 ken

# Jedna paleta dla całego świata. nazwa: (kolor sRGB, szorstkość, metaliczność)
PALETTE = {
    "wood_dark": ("#4a2e20", 0.55, 0.0),
    "wood_light": ("#b98a58", 0.6, 0.0),
    "plaster": ("#e9dfca", 0.9, 0.0),
    "washi": ("#f6ecd6", 0.85, 0.0),
    "kawara": ("#3c434b", 0.5, 0.0),
    "stone": ("#8b8880", 0.95, 0.0),
    "iron": ("#2b2b2d", 0.45, 0.9),
    "tatami": ("#b5ad6c", 0.9, 0.0),
    "cloth_indigo": ("#27406b", 0.95, 0.0),
    "cloth_madder": ("#a3392f", 0.95, 0.0),
}


def _linear(hex_color):
    values = [int(hex_color[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return [v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in values] + [1.0]


def material(key):
    name = f"mat_{key}"
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    color, roughness, metallic = PALETTE[key]
    mat = bpy.data.materials.new(name)
    node = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    node.inputs["Base Color"].default_value = _linear(color)
    node.inputs["Roughness"].default_value = roughness
    node.inputs["Metallic"].default_value = metallic
    return mat


class Part:
    """Jeden węzeł GLB złożony z brył. Węzły ruchome mają nazwę part_*."""

    def __init__(self, name, origin=(0, 0, 0)):
        self.name, self.origin = name, Vector(origin)
        self.bm, self.slots = bmesh.new(), []

    def _finish(self, before, mat, matrix, bevel, segments=1):
        if mat not in self.slots:
            self.slots.append(mat)
        new = [f for f in self.bm.faces if f not in before]
        if bevel:
            edges = list({e for f in new for e in f.edges})
            bmesh.ops.bevel(self.bm, geom=edges, offset=bevel, segments=segments, profile=0.5, affect="EDGES", clamp_overlap=True)
            new = [f for f in self.bm.faces if f not in before]
        for f in new:
            f.material_index = self.slots.index(mat)
        verts = list({v for f in new for v in f.verts})
        bmesh.ops.transform(self.bm, matrix=matrix, verts=verts)
        return new

    def box(self, center, size, mat, bevel=0.004, rotation=(0, 0, 0), segments=1):
        before = set(self.bm.faces)
        bmesh.ops.create_cube(self.bm, size=1, matrix=Matrix.Diagonal((*size, 1)))
        self._finish(before, mat, Matrix.LocRotScale(Vector(center), Euler(rotation), None), bevel, segments)
        return self

    def cylinder(self, center, radius, height, mat, top=None, sides=24, bevel=0.0, rotation=(0, 0, 0)):
        before = set(self.bm.faces)
        bmesh.ops.create_cone(self.bm, cap_ends=True, segments=sides, radius1=radius,
                              radius2=radius if top is None else top, depth=height)
        new = self._finish(before, mat, Matrix.LocRotScale(Vector(center), Euler(rotation), None), bevel)
        for f in new:
            f.smooth = len(f.verts) == 4
        return self

    def build(self, parent):
        # UV z rzutu prostopadłego: 1 jednostka UV = 1 metr, więc każda tekstura ma tę samą gęstość.
        uv = self.bm.loops.layers.uv.new("UVMap")
        self.bm.normal_update()
        for f in self.bm.faces:
            axis = max(range(3), key=lambda i: abs(f.normal[i]))
            u, v = ((1, 2), (0, 2), (0, 1))[axis]
            for loop in f.loops:
                loop[uv].uv = (loop.vert.co[u], loop.vert.co[v])
        bmesh.ops.translate(self.bm, vec=-self.origin, verts=self.bm.verts)
        mesh = bpy.data.meshes.new(self.name)
        self.bm.to_mesh(mesh)
        self.bm.free()
        for key in self.slots:
            mesh.materials.append(material(key))
        ob = bpy.data.objects.new(self.name, mesh)
        bpy.context.scene.collection.objects.link(ob)
        ob.parent, ob.location = parent, self.origin
        return ob


def root(name):
    ob = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def triangles(objects):
    return sum(len(p.vertices) - 2 for o in objects if o.type == "MESH" for p in o.data.polygons)


def bounds(objects):
    bpy.context.view_layer.update()
    points = [o.matrix_world @ v.co for o in objects if o.type == "MESH" for v in o.data.vertices]
    low = Vector(min(p[i] for p in points) for i in range(3))
    high = Vector(max(p[i] for p in points) for i in range(3))
    return low, high


__all__ = ["KEN", "PALETTE", "Part", "bounds", "material", "math", "root", "triangles"]
