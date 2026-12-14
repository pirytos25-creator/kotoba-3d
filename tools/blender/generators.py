"""Generatory obiektów. Każdy: f(root, **params). Przód patrzy w -Y, podstawa leży na z = 0."""
import math

from kit import KEN, Part


def chabudai(parent, shape="round", width=0.9, wood="wood_dark"):
    body, h = Part("body"), 0.33
    if shape == "round":
        body.cylinder((0, 0, h - 0.015), width / 2, 0.03, wood, sides=48, bevel=0.006)
        body.cylinder((0, 0, h - 0.05), width / 2 - 0.08, 0.05, wood, sides=48)
    else:
        body.box((0, 0, h - 0.015), (width, width, 0.03), wood, 0.006, segments=2)
        body.box((0, 0, h - 0.05), (width - 0.14, width - 0.14, 0.05), wood)
    reach = width / 2 * (0.6 if shape == "round" else 0.74)
    for sx in (-1, 1):
        for sy in (-1, 1):
            body.box((sx * reach, sy * reach, 0.145), (0.05, 0.05, 0.29), wood, 0.008)
    body.build(parent)


def zabuton(parent, cloth="cloth_indigo", width=0.6):
    body = Part("body")
    body.box((0, 0, 0.045), (width, width, 0.09), cloth, 0.04, segments=4)
    body.cylinder((0, 0, 0.088), 0.012, 0.004, "washi", sides=10)
    ob = body.build(parent)
    for p in ob.data.polygons:
        p.use_smooth = True
    # Poduszka: środek wypukły, rogi lekko ściągnięte.
    for v in ob.data.vertices:
        r = max(abs(v.co.x), abs(v.co.y)) / (width / 2)
        if v.co.z > 0.045:
            v.co.z = 0.045 + (v.co.z - 0.045) * (1 - 0.35 * r ** 3)


def tansu(parent, drawers=3, width=0.95, depth=0.45, height=0.82):
    body, t = Part("body"), 0.025
    for sx in (-1, 1):
        body.box((sx * (width - t) / 2, 0, height / 2), (t, depth, height), "wood_dark")
    for z in (t / 2, height - t / 2):
        body.box((0, 0, z), (width - 2 * t + 0.004, depth, t), "wood_dark")
    body.box((0, depth / 2 - 0.006, height / 2), (width - 2 * t + 0.004, 0.012, height - 2 * t + 0.004), "wood_dark", 0)
    body.build(parent)
    slot = (height - 2 * t) / drawers
    for i in range(drawers):
        z = t + slot * (i + 0.5)
        drawer = Part(f"part_drawer_{i + 1}", (0, -depth / 2, z))
        w, d, h = width - 2 * t - 0.008, depth - 0.03, slot - 0.008
        drawer.box((0, -depth / 2 + 0.01, z), (w, 0.02, h), "wood_light")
        drawer.box((0, -depth / 2 + d / 2, z - h / 2 + 0.012), (w - 0.03, d - 0.03, 0.01), "wood_light", 0)
        for sx in (-1, 1):
            drawer.box((sx * (w / 2 - 0.012), -depth / 2 + d / 2, z - 0.015), (0.012, d - 0.03, h - 0.05), "wood_light", 0)
            drawer.box((sx * 0.045, -depth / 2 - 0.008, z), (0.01, 0.018, 0.014), "iron", 0.002)
        drawer.box((0, -depth / 2 - 0.016, z), (0.11, 0.008, 0.012), "iron", 0.002)
        drawer.build(parent)


def andon(parent, width=0.3, height=0.62):
    body = Part("body")
    body.box((0, 0, 0.02), (width + 0.02, width + 0.02, 0.04), "wood_dark", 0.006)
    r = width / 2 - 0.014
    for sx in (-1, 1):
        for sy in (-1, 1):
            body.box((sx * r, sy * r, height / 2 + 0.005), (0.02, 0.02, height - 0.01), "wood_dark", 0.003)
    for z in (0.1, 0.35, height - 0.02):
        for s in (-1, 1):
            body.box((0, s * r, z), (2 * r, 0.014, 0.014), "wood_dark", 0.002)
            body.box((s * r, 0, z), (0.014, 2 * r, 0.014), "wood_dark", 0.002)
    body.build(parent)
    # Papier to osobny węzeł: aplikacja zapala go i gasi.
    shade = Part("part_shade", (0, 0, 0.1))
    shade.box((0, 0, 0.1 + (height - 0.12) / 2), (2 * r - 0.004, 2 * r - 0.004, height - 0.12), "washi", 0)
    shade.build(parent)


def tatami(parent):
    body = Part("body")
    body.box((0, 0, 0.0275), (KEN / 2 - 0.06, KEN, 0.055), "tatami", 0.003)
    for s in (-1, 1):
        body.box((s * (KEN / 4 - 0.015), 0, 0.0275), (0.03, KEN, 0.055), "cloth_indigo", 0.003)
    body.build(parent)


def wall_into(body, kind, at, angle, floor_z, post_right, door_parent=None, door_name="part_door"):
    """Dokłada przęsło ściany 1 ken do istniejącej siatki; at = środek dolnej krawędzi."""
    ca, sa, height = math.cos(angle), math.sin(angle), 2.7

    def place(x, y, z):
        return (at[0] + x * ca - y * sa, at[1] + x * sa + y * ca, floor_z + z)

    def box(part, x, y, z, size, mat, bevel=0.004):
        part.box(place(x, y, z), size, mat, bevel, rotation=(0, 0, angle))

    half = KEN / 2
    box(body, -half, 0, height / 2, (0.12, 0.12, height), "wood_dark")
    if post_right:
        box(body, half, 0, height / 2, (0.12, 0.12, height), "wood_dark")
    inner = KEN - 0.12  # różne naddatki niżej: warstwy wchodzą w słup na różną głębokość, bez wspólnych płaszczyzn
    # Belki cofnięte o 5 mm względem słupów: wspólna płaszczyzna migotałaby (z-fighting).
    box(body, 0, 0, height - 0.075, (inner + 0.022, 0.1, 0.14), "wood_dark")
    box(body, 0, 0, 0.0625, (inner + 0.028, 0.1, 0.115), "wood_dark")
    if kind == "plain":
        box(body, 0, 0, 1.75, (inner + 0.034, 0.07, 1.66), "plaster", 0)
        box(body, 0, 0, 0.53, (inner + 0.040, 0.08, 0.84), "wood_light", 0)
        box(body, 0, 0, 0.94, (inner + 0.046, 0.1, 0.05), "wood_dark")
        return
    box(body, 0, 0, 2.31, (inner + 0.052, 0.07, 0.54), "plaster", 0)
    box(body, 0, 0, 2.03, (inner + 0.058, 0.1, 0.06), "wood_dark")
    if kind == "window":
        box(body, 0, 0, 0.48, (inner + 0.064, 0.08, 0.74), "wood_light", 0)
        box(body, 0, 0, 0.87, (inner + 0.070, 0.12, 0.06), "wood_dark")
        box(body, 0, 0.02, 1.45, (inner + 0.076, 0.01, 1.14), "washi", 0)
        for i in range(13):  # krata koushi
            box(body, -inner / 2 + (i + 0.5) * inner / 13, -0.03, 1.45, (0.03, 0.03, 1.14), "wood_dark", 0.002)
        return
    for i, sx in enumerate((-1, 1)):
        x, y, w = sx * inner / 4, 0.018 * sx, inner / 2 + 0.02
        part = body if i == 0 else Part(door_name, place(x, y, 0.12))
        box(part, x, y, 1.06, (w - 0.02, 0.008, 1.84), "washi", 0)
        for s in (-1, 1):
            box(part, x + s * (w / 2 - 0.02), y, 1.06, (0.04, 0.03, 1.89), "wood_light", 0.003)
        for z in (0.14, 0.45, 0.83, 1.21, 1.59, 1.98):
            box(part, x, y, z, (w - 0.06, 0.02, 0.04 if z in (0.14, 1.98) else 0.015), "wood_light", 0.002)
        box(part, x, y, 1.21, (0.015, 0.016, 1.5), "wood_light", 0.002)
        if i == 1:
            part.build(door_parent)


def wall(parent, kind="plain"):
    body = Part("body")
    wall_into(body, kind, (0, 0), 0.0, 0.0, True, parent)
    body.build(parent)


def building(parent, bays=2, depth=2, floors=1):
    body, base = Part("body"), 0.25
    w, d = bays * KEN, depth * KEN
    body.box((0, 0, base / 2), (w + 0.3, d + 0.3, base), "stone", 0.02)
    for f in range(floors):
        z = base + f * 2.7
        for i in range(bays):
            x = -w / 2 + (i + 0.5) * KEN
            front = "door" if f == 0 and i == bays - 1 else "window"
            wall_into(body, front, (x, -d / 2), 0.0, z, False, parent, f"part_door_{i + 1}")
            wall_into(body, "plain", (x, d / 2), math.pi, z, False)
        for j in range(depth):
            y = -d / 2 + (j + 0.5) * KEN
            wall_into(body, "plain", (w / 2, y), math.pi / 2, z, False)
            wall_into(body, "plain", (-w / 2, y), -math.pi / 2, z, False)
        body.box((0, 0, z + 0.06), (w - 0.1, d - 0.1, 0.04), "wood_light", 0)
        if f:  # daszek nad parterem (hisashi)
            body.box((0, -d / 2 - 0.4, z - 0.1), (w + 0.5, 0.95, 0.05), "kawara", 0.01, rotation=(math.radians(18), 0, 0))
    # Dach dwuspadowy z rzędami dachówek
    top, over, pitch = base + floors * 2.7, 0.62, math.radians(28)
    run = d / 2 + over
    slope, rise = run / math.cos(pitch), run * math.tan(pitch)
    length = w + 2 * over
    eave = top - over * math.tan(pitch) + 0.06
    for s in (-1, 1):
        mid = (0, s * run / 2, eave + rise / 2)
        body.box(mid, (length, slope, 0.08), "kawara", 0.01, rotation=(-s * pitch, 0, 0))
        rows = round(length / 0.3)
        for i in range(rows + 1):
            x = -length / 2 + 0.04 + i * (length - 0.08) / rows
            lift = 0.045
            center = (x, mid[1] + s * math.sin(pitch) * lift, mid[2] + math.cos(pitch) * lift)
            body.cylinder(center, 0.045, slope - 0.03, "kawara", sides=8, rotation=(math.pi / 2 - s * pitch, 0, 0))
    body.box((0, 0, eave + rise + 0.07), (length + 0.06, 0.24, 0.2), "kawara", 0.03)
    for s in (-1, 1):  # szczyty
        for k in range(8):
            t = (k + 0.5) / 8
            body.box((s * w / 2, 0, top + t * (d / 2) * math.tan(pitch) - 0.02),
                     (0.06, d * (1 - t) + 0.1, (d / 2) * math.tan(pitch) / 8), "plaster", 0)
    body.build(parent)


GENERATORS = {"chabudai": chabudai, "zabuton": zabuton, "tansu": tansu, "andon": andon,
              "tatami": tatami, "wall": wall, "building": building}
