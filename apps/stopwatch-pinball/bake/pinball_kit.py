"""Bakes the pinball art kit (apps/stopwatch-pinball/kit/) with Blender Cycles.

    Blender -b --factory-startup --python apps/stopwatch-pinball/bake/pinball_kit.py -- [--only table,ramp,...] [--fast]

Reads the table geometry from bake/layout.json (written from ../layout.ts by
bake/layout.ts), writes the kit PNGs, kit/kit.json and kit/camera.json. Then
tools/diorama/pack.ts in PocketJS checks the images and writes images.json
and kit/kit.ts. bake/README.md has the full command. Procedural geometry,
materials and playfield art only; the script never deletes files.

Style: a pastel "Moon Garden" table: a lacquered playfield printed with a
lilac-to-mint-to-peach sky, a crescent moon under the bumpers, stars and
clouds and a round moon-rabbit, white plastics, pastel caps and inserts,
pink rubbers, steel rails and a walnut cabinet. Kit space is screen space:
1 unit = 1 px, x right, y down, z up toward the viewer; the playfield is
z = 0.
"""

import argparse
import json
import math
import os
import sys
import time

APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REPO = os.path.dirname(os.path.dirname(APP))
sys.path.insert(0, os.path.join(REPO, "third_party", "pocketjs", "tools", "diorama", "blender"))

import bpy  # noqa: E402
import numpy as np  # noqa: E402

import diorama_bake as db  # noqa: E402

KIT = os.path.join(APP, "kit")
L = json.load(open(os.path.join(APP, "bake", "layout.json")))
SCREEN, SCREEN_R = 466, 100
MX = L["MIRROR_X"]

LIGHT = dict(
    key_direction=(-0.45, -0.55, 0.70),
    key_strength=0.72,
    key_color=(1.0, 0.93, 0.84),
    key_angle=6.0,
    fill_direction=(0.55, 0.40, 0.73),
    fill_strength=0.16,
    fill_color=(0.78, 0.85, 1.0),
    fill_angle=30.0,
    fill_shadow=False,
    ambient_strength=0.5,
    ambient_color=(1.0, 0.97, 0.95),
    ambient_horizon=0.55,
    ambient_ground=0.2,
)

SAMPLES = 256
FAST = False

# Pastel palette (linear-ish base colours).
PINK = (0.98, 0.52, 0.66)
MINT = (0.42, 0.86, 0.70)
LILAC = (0.66, 0.54, 0.96)
LEMON = (1.0, 0.84, 0.36)
SKY = (0.45, 0.70, 1.0)
CORAL = (1.0, 0.55, 0.45)


def samples(n):
    return max(16, n // 8) if FAST else n


def ss(k):
    return max(2, k // 2) if FAST else k


def kit_path(name):
    return os.path.join(KIT, name)


def piece(image, size, anchor, role, psm=3, **extra):
    entry = {"image": "kit/" + image, "size": list(size), "anchor": list(anchor), "role": role, "psm": psm}
    entry.update(extra)
    return entry


# --------------------------------------------------------------- materials


def _node(nt, kind, **inputs):
    n = nt.nodes.new(kind)
    for k, v in inputs.items():
        n.inputs[k].default_value = v
    return n


def _math(nt, op, a, b=None):
    n = nt.nodes.new("ShaderNodeMath")
    n.operation = op
    for i, v in enumerate((a, b)):
        if v is None:
            continue
        if isinstance(v, (int, float)):
            n.inputs[i].default_value = v
        else:
            nt.links.new(v, n.inputs[i])
    return n.outputs[0]


def _mix(nt, fac, a, b):
    n = nt.nodes.new("ShaderNodeMix")
    n.data_type = "RGBA"
    n.clamp_factor = True
    for ident, v in (("Factor_Float", fac), ("A_Color", a), ("B_Color", b)):
        s = db.socket(n.inputs, ident)
        if isinstance(v, (int, float)):
            s.default_value = v
        elif isinstance(v, tuple):
            s.default_value = v + (1.0,) if len(v) == 3 else v
        else:
            nt.links.new(v, s)
    return db.socket(n.outputs, "Result_Color")


def _smooth(nt, v, lo, hi):
    n = nt.nodes.new("ShaderNodeMapRange")
    n.interpolation_type = "SMOOTHSTEP"
    n.inputs["From Min"].default_value = lo
    n.inputs["From Max"].default_value = hi
    nt.links.new(v, n.inputs["Value"])
    return n.outputs["Result"]


def walnut(name="walnut"):
    mat = db.principled(name, (0.09, 0.05, 0.028), roughness=0.4, specular=0.3, coat=0.4, coat_roughness=0.18)
    nt = mat.node_tree
    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp = _node(nt, "ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (0.5, 0.025, 0.5)
    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])
    fine = _node(nt, "ShaderNodeTexNoise", Scale=1.0, Detail=8.0, Roughness=0.62)
    nt.links.new(mp.outputs["Vector"], fine.inputs["Vector"])
    streak = _smooth(nt, fine.outputs["Factor"], 0.36, 0.66)
    col = _mix(nt, streak, (0.05, 0.026, 0.014), (0.11, 0.06, 0.034))
    nt.links.new(col, nt.nodes["Principled BSDF"].inputs["Base Color"])
    return mat


def image_material(name, path, size, roughness=0.3, coat=0.7):
    """A lacquered surface printed with the image at `path`, which covers kit
    x 0..size, y 0..size."""
    mat = db.principled(name, (1, 1, 1), roughness=roughness, specular=0.4, coat=coat, coat_roughness=0.08)
    nt = mat.node_tree
    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp = _node(nt, "ShaderNodeMapping")
    # Object coordinates of a plane at the origin: x = kit x, y = -kit y.
    mp.inputs["Scale"].default_value = (1.0 / size, 1.0 / size, 1.0)
    mp.inputs["Location"].default_value = (0.0, 1.0, 0.0)
    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = bpy.data.images.load(path)
    tex.interpolation = "Cubic"
    tex.extension = "EXTEND"
    nt.links.new(mp.outputs["Vector"], tex.inputs["Vector"])
    nt.links.new(tex.outputs["Color"], nt.nodes["Principled BSDF"].inputs["Base Color"])
    return mat


def emissive(name, colour, strength):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Color"].default_value = tuple(colour) + (1.0,)
    em.inputs["Strength"].default_value = strength
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    nt.links.new(em.outputs[0], out.inputs["Surface"])
    return mat


def insert_material(name, colour, lit):
    """Translucent playfield insert: dim tinted plastic, or lit from below
    (emission through the plastic)."""
    if lit:
        bright = tuple(min(1.0, c * 0.6 + 0.45) for c in colour)
        return db.principled(name, colour, roughness=0.15, specular=0.5, coat=1.0, coat_roughness=0.04, emission=bright, emission_strength=2.6)
    dim = tuple(c * 0.62 + 0.1 for c in colour)
    return db.principled(name, dim, roughness=0.18, specular=0.5, coat=1.0, coat_roughness=0.04, transmission=0.15)


def clear_plastic(name, tint, transparency):
    """Clear plastic for the ramp: a transparent share and a glossy tinted
    share, so the film keeps partial alpha."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    glossy = nt.nodes.new("ShaderNodeBsdfPrincipled")
    glossy.inputs["Base Color"].default_value = tuple(tint) + (1.0,)
    glossy.inputs["Roughness"].default_value = 0.12
    glossy.inputs["Coat Weight"].default_value = 1.0
    glossy.inputs["Coat Roughness"].default_value = 0.03
    tr = nt.nodes.new("ShaderNodeBsdfTransparent")
    mix = nt.nodes.new("ShaderNodeMixShader")
    mix.inputs["Fac"].default_value = 1.0 - transparency
    nt.links.new(tr.outputs[0], mix.inputs[1])
    nt.links.new(glossy.outputs[0], mix.inputs[2])
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    nt.links.new(mix.outputs[0], out.inputs["Surface"])
    return mat


def materials(art_path):
    return {
        "playfield": image_material("playfield", art_path, 512),
        "wood": walnut(),
        "steel": db.principled("steel", (0.86, 0.87, 0.9), roughness=0.16, metallic=1.0),
        "chrome": db.principled("chrome", (0.95, 0.95, 0.97), roughness=0.06, metallic=1.0),
        "white": db.principled("white_plastic", (0.93, 0.93, 0.95), roughness=0.3, specular=0.5, coat=0.5, coat_roughness=0.1),
        "rubber": db.principled("rubber", (0.98, 0.62, 0.72), roughness=0.62, specular=0.25),
        "cap": db.principled("cap", PINK, roughness=0.2, specular=0.5, coat=1.0, coat_roughness=0.05, transmission=0.2),
        "sling": db.principled("sling_plastic", LILAC, roughness=0.2, specular=0.5, coat=1.0, coat_roughness=0.05, transmission=0.3),
        "target": db.principled("target", LEMON, roughness=0.25, specular=0.5, coat=0.8),
        "lemon": db.principled("lemon", LEMON, roughness=0.3, specular=0.5, coat=0.6),
        "dark": db.principled("dark", (0.02, 0.02, 0.025), roughness=0.5, specular=0.3),
        "glassblack": db.principled("display_glass", (0.01, 0.01, 0.012), roughness=0.04, specular=0.8, coat=1.0, coat_roughness=0.02),
        "flap": db.principled("ramp_flap", MINT, roughness=0.25, specular=0.5, coat=0.8),
        "apron": db.principled("apron", (0.96, 0.92, 0.97), roughness=0.32, specular=0.5, coat=0.6),
        "ink": db.principled("ink", (0.30, 0.22, 0.42), roughness=0.4, specular=0.3),
        "label": db.principled("label", (0.97, 0.96, 1.0), roughness=0.35, specular=0.3),
    }


# ---------------------------------------------------------------- geometry


def mirror(pts):
    return [(MX - x, y) for x, y in pts]


def pairs(flat):
    return [(flat[i], flat[i + 1]) for i in range(0, len(flat), 2)]


def offset_line(pts, d):
    """The polyline `pts` offset by `d` to its left (screen axes), mitred."""
    out = []
    n = len(pts)
    for i in range(n):
        p = np.array(pts[i], dtype=float)
        normals = []
        for j in (i - 1, i):
            if 0 <= j < n - 1:
                a, b = np.array(pts[j], float), np.array(pts[j + 1], float)
                t = (b - a) / np.linalg.norm(b - a)
                normals.append(np.array([t[1], -t[0]]))
        nrm = sum(normals)
        nrm = nrm / np.linalg.norm(nrm)
        k = 1.0 / max(0.3, float(np.dot(nrm, normals[0])))
        out.append(tuple(p + nrm * d * k))
    return out


def strip(pts, half):
    """Outline of a polyline thickened to 2·half, ends cut square."""
    return offset_line(pts, half) + list(reversed(offset_line(pts, -half)))


def arch(steps=48, inset=0.0):
    rx, ry = L["ARCH_RX"] - inset, L["ARCH_RY"] - inset
    return [(L["ARCH_CX"] + rx * math.cos(math.pi + math.pi * i / steps), L["ARCH_CY"] - ry * math.sin(math.pi * i / steps)) for i in range(steps + 1)]


def rail(name, pts, half, height, mat, bevel=1.2):
    return db.prism(name, strip(pts, half), 0.0, height, material=mat, bevel=bevel, bevel_segments=3)


def disc(name, x, y, r, z0, z1, mat, bevel=0.0, segments=48):
    pts = [(x + r * math.cos(2 * math.pi * i / segments), y + r * math.sin(2 * math.pi * i / segments)) for i in range(segments)]
    return db.prism(name, pts, z0, z1, material=mat, bevel=bevel, bevel_segments=3)


def ring(name, x, y, r0, r1, z0, z1, mat, bevel=0.0, segments=48):
    outer = [(x + r1 * math.cos(2 * math.pi * i / segments), y + r1 * math.sin(2 * math.pi * i / segments)) for i in range(segments)]
    inner = [(x + r0 * math.cos(2 * math.pi * i / segments), y + r0 * math.sin(2 * math.pi * i / segments)) for i in range(segments)]
    return db.prism(name, outer, z0, z1, holes=[inner], material=mat, bevel=bevel, bevel_segments=3)


def text(name, body, x, y, size, z, mat, extrude=0.25):
    curve = bpy.data.curves.new(name, type="FONT")
    curve.body = body
    curve.size = size
    curve.align_x = "CENTER"
    curve.align_y = "CENTER"
    curve.extrude = extrude
    ob = bpy.data.objects.new(name, curve)
    ob.location = db.to_blender((x, y, z))
    bpy.context.scene.collection.objects.link(ob)
    curve.materials.append(mat)
    return ob


def post(name, x, y, m, rubber=True):
    """A white plastic post with a pink rubber ring."""
    parts = [db.lathe(name, [(3.2, 0.0), (3.2, 10.0), (2.6, 11.5), (0.0, 12.0)], 32, m["white"], location=(x, y, 0))]
    if rubber:
        parts.append(ring(name + "_rubber", x, y, 3.0, 5.2, 3.0, 8.0, m["rubber"], bevel=1.0, segments=32))
    return parts


def playfield_outline():
    """The playfield's edge: up the left wall, over the arch, down the lane's outer wall."""
    pts = [(L["LEFT_X"] - L["RAIL_R"], 470.0)] + arch(64, -L["RAIL_R"]) + [(L["LANE_OUTER_X"] + L["RAIL_R"], 470.0)]
    return pts


# ------------------------------------------------------------ playfield art


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def blend(base, colour, alpha):
    a = np.clip(alpha, 0.0, 1.0)[..., None]
    return base * (1.0 - a) + np.array(colour) * a


def star_shape(xx, yy, x, y, r):
    dx, dy = np.abs(xx - x), np.abs(yy - y)
    d = np.sqrt(dx * dx + dy * dy)
    arms = np.exp(-dx / (r * 0.18)) * np.exp(-(dy / (r * 0.9)) ** 2) + np.exp(-dy / (r * 0.18)) * np.exp(-(dx / (r * 0.9)) ** 2)
    return np.clip(arms * (d < r) + np.exp(-(d / (r * 0.25)) ** 2), 0.0, 1.0)


def playfield_art(path):
    """The printed playfield: 512 × 512 sRGB, kit pixels."""
    n = 512
    yy, xx = np.mgrid[0:n, 0:n].astype(np.float64) + 0.5
    # Sky gradient: lilac at the top, mint in the middle, peach at the bottom.
    t = np.clip((yy - 40.0) / 420.0, 0.0, 1.0)[..., None]
    lilac, mint, peach = np.array([0.80, 0.74, 0.97]), np.array([0.72, 0.93, 0.87]), np.array([1.0, 0.86, 0.78])
    img = np.where(t < 0.5, lilac * (1 - t * 2) + mint * (t * 2), mint * (1 - (t - 0.5) * 2) + peach * ((t - 0.5) * 2))
    rng = np.random.default_rng(7)
    # Soft clouds along the bottom and the sides.
    for cx, cy, r in [(110, 300, 46), (150, 330, 36), (330, 300, 46), (300, 330, 38), (225, 420, 80), (90, 200, 30), (365, 160, 28)]:
        d = np.hypot(xx - cx, yy - cy)
        img = blend(img, (1.0, 0.99, 1.0), 0.35 * (1.0 - smoothstep(r * 0.6, r, d)))
    # The crescent moon under the bumper cluster.
    mx, my = L["ARCH_CX"], 168.0
    d1 = np.hypot(xx - mx, yy - my)
    d2 = np.hypot(xx - (mx + 26), yy - (my - 16))
    moon = (1.0 - smoothstep(66, 68, d1)) * smoothstep(58, 60, d2)
    img = blend(img, (1.0, 0.95, 0.72), 0.85 * moon)
    halo = np.exp(-((d1 - 68.0) / 10.0) ** 2) * 0.25
    img = blend(img, (1.0, 0.98, 0.88), halo)
    for k in range(6):
        a = rng.uniform(0, 2 * math.pi)
        r = rng.uniform(8, 50)
        cx, cy = mx - 20 + r * math.cos(a), my + 10 + r * math.sin(a)
        if math.hypot(cx - (mx + 26), cy - (my - 16)) < 64:
            continue
        crater = 1.0 - smoothstep(3.0, 5.5, np.hypot(xx - cx, yy - cy))
        img = blend(img, (0.95, 0.85, 0.6), 0.5 * crater * moon)
    # Stars.
    stars = 0.0
    for k in range(70):
        x, y = rng.uniform(70, 410), rng.uniform(40, 420)
        r = rng.uniform(2.0, 5.5)
        stars = np.maximum(stars, star_shape(xx, yy, x, y, r) * rng.uniform(0.5, 1.0))
    img = blend(img, (1.0, 1.0, 0.86), stars * 0.85)
    # The moon-rabbit: a round face with long ears, dot eyes and blush.
    rx, ry = 286.0, 252.0
    face = 1.0 - smoothstep(15.0, 16.2, np.hypot((xx - rx) / 1.08, yy - ry))
    for ex in (-7.0, 7.0):
        ear = 1.0 - smoothstep(0.92, 1.0, np.hypot((xx - (rx + ex)) / 5.0, (yy - (ry - 22)) / 12.0))
        inner = 1.0 - smoothstep(0.85, 1.0, np.hypot((xx - (rx + ex)) / 2.4, (yy - (ry - 21)) / 8.0))
        img = blend(img, (1.0, 0.98, 0.95), ear)
        img = blend(img, (1.0, 0.72, 0.80), inner * 0.9)
    outline = np.clip(1.0 - np.abs(np.hypot((xx - rx) / 1.08, yy - ry) - 16.0) / 1.0, 0.0, 1.0)
    img = blend(img, (0.55, 0.45, 0.70), outline * 0.6)
    img = blend(img, (1.0, 0.98, 0.95), face)
    for ex in (-5.5, 5.5):
        img = blend(img, (0.25, 0.18, 0.32), 1.0 - smoothstep(1.4, 2.2, np.hypot(xx - (rx + ex), yy - (ry - 1))))
        img = blend(img, (1.0, 0.62, 0.70), 0.7 * (1.0 - smoothstep(1.8, 3.2, np.hypot((xx - (rx + ex * 1.55)) / 1.5, yy - (ry + 4)))))
    smile = np.clip(1.0 - np.abs(np.hypot(xx - rx, yy - (ry + 1.5)) - 3.2) / 0.7, 0.0, 1.0) * (yy > ry + 2.2)
    img = blend(img, (0.35, 0.25, 0.42), smile)
    # Lane lines: thin white dashes in the inlanes and outlanes.
    for side in (0, 1):
        for lx in (79.0, 105.0):
            x = MX - lx if side else lx
            line = (np.abs(xx - x) < 0.8) * ((yy % 10) < 6) * (yy > 300) * (yy < 360)
            img = blend(img, (1.0, 1.0, 1.0), line * 0.6)
    # The shooter lane: a pale sky strip with chevrons.
    lane = (xx > L["LANE_INNER_X"]) * (xx < L["LANE_OUTER_X"]) * (yy > L["LANE_TOP_Y"])
    img = blend(img, (0.78, 0.86, 1.0), lane * 0.8)
    cx = (L["LANE_INNER_X"] + L["LANE_OUTER_X"]) / 2.0
    chev = lane * (np.abs((yy + np.abs(xx - cx) * 0.8) % 22.0 - 11.0) < 1.6) * (yy < 400)
    img = blend(img, (1.0, 1.0, 1.0), chev * 0.7)
    # The score display: a black window with dim dot-matrix cells.
    dx0, dy0 = L["DISPLAY_X"], L["DISPLAY_Y"]
    half_w = L["DIGITS"] * L["DIGIT_STEP"] / 2.0 + 6.0
    window = (np.abs(xx - dx0) < half_w) * (np.abs(yy - dy0) < 15.0)
    img = blend(img, (0.03, 0.02, 0.04), window)
    dots = np.zeros_like(xx)
    for i in range(L["DIGITS"]):
        cxd = dx0 + (i - (L["DIGITS"] - 1) / 2.0) * L["DIGIT_STEP"]
        for c in range(5):
            for r in range(7):
                px, py = cxd + (c - 2) * DOT_PITCH, dy0 + (r - 3) * DOT_PITCH
                dots = np.maximum(dots, 1.0 - smoothstep(0.5, 1.1, np.hypot(xx - px, yy - py)))
    img = blend(img, (0.35, 0.16, 0.05), dots * window)
    db.write_png(path, np.clip(img, 0.0, 1.0))


# --------------------------------------------------------------- the table


def table_objects(m, with_lamps_lit=False):
    """Every static part of the table. Returns (objects, ramp objects)."""
    obs = []
    floor = db.mesh_object("playfield", [(0, 0, 0), (512, 0, 0), (512, 512, 0), (0, 512, 0)], [(0, 1, 2, 3)], m["playfield"], smooth=False)
    obs.append(floor)
    # The cabinet: walnut outside the playfield edge, a steel rail on its lip.
    # One simple polygon around the playfield (a U open at the bottom), so
    # the fill needs no hole.
    edge = playfield_outline()
    cabinet = [(-8.0, 470.0)] + edge + [(SCREEN + 8.0, 470.0), (SCREEN + 8.0, -8.0), (-8.0, -8.0)]
    obs.append(db.prism("cabinet", cabinet, 0.0, 16.0, material=m["wood"], bevel=3.0, bevel_segments=5))
    obs.append(rail("arch_rail", [(L["LEFT_X"], 470.0)] + arch(64) + [(L["LANE_OUTER_X"], 470.0)], L["RAIL_R"], 10.0, m["steel"]))
    # The shooter lane's inner wall and the funnel to the drain.
    obs.append(rail("lane_wall", [(L["LANE_INNER_X"], L["LANE_TOP_Y"]), (L["LANE_INNER_X"], 480.0)], 2.5, 10.0, m["steel"]))
    funnel = [(L["LEFT_X"], L["FUNNEL_Y"]), (L["DRAIN_X0"], L["DRAIN_Y"])]
    obs.append(rail("funnel_l", funnel, 2.5, 8.0, m["steel"]))
    obs.append(rail("funnel_r", list(reversed(mirror(funnel))), 2.5, 8.0, m["steel"]))
    # Separators and inlane guides, with posts at their tops.
    guide = pairs(L["GUIDE"])
    for side, pts in (("l", guide), ("r", list(reversed(mirror(guide))))):
        obs.append(rail("guide_" + side, pts, L["GUIDE_R"], 9.0, m["steel"]))
    for x, y in (guide[0], mirror(guide)[0]):
        obs += post("guide_post", x, y, m)
    # The deflector: two posts and a rubber band between them.
    dfl = pairs(L["DEFLECTOR"])
    for x, y in dfl:
        obs += post("deflector_post", x, y, m, rubber=False)
    obs.append(db.prism("deflector_band", strip(dfl, L["DEFLECTOR_R"]), 3.0, 8.5, material=m["rubber"], bevel=1.0))
    # Slingshots: posts at the corners, a rubber band, a lilac plastic on top.
    sling = pairs(L["SLING"])
    for side, pts in (("l", sling), ("r", mirror(sling))):
        for x, y in pts:
            obs += post("sling_post_" + side, x, y, m, rubber=False)
        band = pts + [pts[0]]
        obs.append(db.prism("sling_band_" + side, strip(band, 2.2), 3.0, 8.5, material=m["rubber"], bevel=1.0))
        cx = sum(p[0] for p in pts) / 3.0
        cy = sum(p[1] for p in pts) / 3.0
        shrink = [(cx + (x - cx) * 0.78, cy + (y - cy) * 0.78) for x, y in pts]
        obs.append(db.prism("sling_plastic_" + side, shrink, 12.0, 14.0, material=m["sling"], bevel=1.0))
    # Pop bumpers: white base and body, pastel cap.
    for i, (x, y) in enumerate(pairs(L["BUMPERS"])):
        obs += bumper(m, x, y, i)
    # Stand-up targets on the right wall.
    for i, y in enumerate(L["TARGET_YS"]):
        x = L["TARGET_X"]
        obs.append(db.prism("target_%d" % i, db.rounded_rect(x - L["TARGET_HW"], y - L["TARGET_HH"], x + L["TARGET_HW"], y + L["TARGET_HH"], 1.5, 4), 0.0, 11.0, material=m["target"], bevel=1.0))
        obs.append(db.prism("target_base_%d" % i, db.rounded_rect(x + 2.0, y - 4.0, x + 9.0, y + 4.0, 1.0, 3), 0.0, 7.0, material=m["white"], bevel=0.8))
    # The saucer: a steel cup with a dark well.
    obs += saucer(m)
    # Inserts (unlit).
    obs += inserts(m, lit=False)
    # The display's glass and bezel.
    half_w = L["DIGITS"] * L["DIGIT_STEP"] / 2.0 + 6.0
    dx, dy = L["DISPLAY_X"], L["DISPLAY_Y"]
    obs.append(db.prism("display_bezel", db.rounded_rect(dx - half_w - 3, dy - 18, dx + half_w + 3, dy + 18, 4.0, 6), 0.0, 2.0, holes=[db.rounded_rect(dx - half_w, dy - 15, dx + half_w, dy + 15, 2.0, 4)], material=m["chrome"], bevel=0.8))
    return obs


def bumper(m, x, y, i):
    r = L["BUMPER_R"]
    base = db.lathe("bumper_base_%d" % i, [(r + 4.0, 0.0), (r + 4.0, 1.5), (r + 2.5, 2.5), (r - 1.0, 2.5)], 48, m["white"], location=(x, y, 0))
    body = db.lathe("bumper_body_%d" % i, [(r - 2.0, 2.0), (r - 2.0, 11.0), (r - 1.0, 12.0)], 48, m["white"], location=(x, y, 0))
    cap = bumper_cap(m["cap"], x, y, "bumper_cap_%d" % i)
    return [base, body, cap]


def bumper_cap(mat, x, y, name):
    r = L["BUMPER_R"]
    prof = [(r + 1.0, 12.0), (r + 1.0, 14.0), (r, 15.5), (r - 4.0, 17.0), (r - 7.0, 17.5), (0.0, 17.8)]
    return db.lathe(name, prof, 48, mat, location=(x, y, 0), sharp_angle=50)


def saucer(m):
    x, y, r = L["SAUCER_X"], L["SAUCER_Y"], L["SAUCER_R"]
    rim = db.lathe("saucer_rim", [(r + 3.0, 0.0), (r + 3.0, 1.2), (r + 1.0, 1.8), (r, 0.6), (r - 1.0, -2.0)], 48, m["chrome"], location=(x, y, 0))
    cup = db.lathe("saucer_cup", [(r - 1.0, -2.0), (r - 4.0, -6.0), (0.0, -7.0)], 48, m["steel"], location=(x, y, 0))
    return [rim, cup]


def arrow_outline(x, y, toward, length=16.0, width=12.0):
    d = np.array(toward, float) - np.array((x, y), float)
    d /= np.linalg.norm(d)
    n = np.array([-d[1], d[0]])
    c = np.array((x, y), float)
    tip = c + d * length * 0.5
    back = c - d * length * 0.5
    pts = [tip, back + n * width * 0.5 + d * 2.0, back + d * 5.0, back - n * width * 0.5 + d * 2.0]
    return [tuple(p) for p in pts]


INSERTS = [
    # (name, colour, kind, params)
    ("x2", LILAC, "circle", (0,)),
    ("x3", LILAC, "circle", (1,)),
    ("x5", LILAC, "circle", (2,)),
]


def inserts(m, lit):
    """The playfield inserts; `lit` gives the emissive versions for lamp
    sprites. Returns objects (with their labels)."""
    obs = []
    key = "lit" if lit else "dim"

    def mat(name, colour):
        return insert_material("%s_%s" % (name, key), colour, lit)

    mult = pairs(L["MULT_LAMPS"])
    for (x, y), label in zip(mult, ("2x", "3x", "5x")):
        obs.append(disc("ins_mult_" + label, x, y, 10.0, -0.5, 0.4, mat("mult", LILAC)))
        obs.append(text("lbl_" + label, label, x, y + 0.5, 11.0, 0.4, m["label"], 0.2))
    obs.append(disc("ins_again", L["SHOOT_AGAIN_X"], L["SHOOT_AGAIN_Y"], 9.0, -0.5, 0.4, mat("again", CORAL)))
    obs.append(text("lbl_again", "+1", L["SHOOT_AGAIN_X"], L["SHOOT_AGAIN_Y"] + 0.5, 10.0, 0.4, m["label"], 0.2))
    ramp = pairs(L["RAMP"])
    obs.append(db.prism("ins_ramp", arrow_outline(L["RAMP_LAMP_X"], L["RAMP_LAMP_Y"], ramp[0], 18.0, 14.0), -0.5, 0.4, material=mat("ramp", MINT), bevel=0.3))
    for i, y in enumerate(L["TARGET_YS"]):
        obs.append(disc("ins_target_%d" % i, L["TARGET_LAMP_X"], y, 5.5, -0.5, 0.4, mat("target", LEMON)))
    obs.append(ring("ins_saucer", L["SAUCER_X"], L["SAUCER_Y"], L["SAUCER_R"] + 4.0, L["SAUCER_R"] + 8.0, -0.5, 0.4, mat("saucer", SKY)))
    return obs


def ramp_heights(n):
    """Height of the ramp at each centre-line point: up from the playfield
    over the first four points, level, down to 8 px over the last three."""
    out = []
    for i in range(n):
        h = L["RAMP_HEIGHT"] * min(1.0, i / 3.0)
        if i >= n - 3:
            h = L["RAMP_HEIGHT"] - (L["RAMP_HEIGHT"] - 8.0) * (i - (n - 3)) / 2.0
        out.append(h)
    return out


def wire(name, a, b, r, mat):
    """A straight round wire of radius `r` between kit points a and b (x, y, z)."""
    a, b = np.array(a, float), np.array(b, float)
    d = b - a
    length = float(np.linalg.norm(d))
    ob = db.lathe(name, [(r, 0.0), (r, length)], 10, mat, smooth=True, sharp_angle=89)
    # The lathe stands along kit z; turn it onto a → b.
    z = d / length
    zb = np.array([z[0], -z[1], z[2]])
    from mathutils import Vector

    ob.rotation_mode = "QUATERNION"
    ob.rotation_quaternion = Vector((0.0, 0.0, 1.0)).rotation_difference(Vector(tuple(zb)))
    ob.location = db.to_blender(tuple(a))
    return ob


def ramp_objects(m):
    """The wire ramp: two bottom wires the ball rolls on and two side wires
    7 px above them, held by U hoops at every centre-line point, a mint
    plastic flap at the mouth and two steel posts. From above it is steel
    wire over open space, so its overlay is opaque or empty almost
    everywhere."""
    pts = pairs(L["RAMP"])
    n = len(pts)
    half = L["RAMP_HALF"]
    hs = ramp_heights(n)
    obs = []
    lines = {k: offset_line(pts, d) for k, d in (("sl", half), ("bl", 6.0), ("br", -6.0), ("sr", -half))}
    rise = {"sl": 7.0, "bl": 0.0, "br": 0.0, "sr": 7.0}
    for k, line in lines.items():
        for i in range(n - 1):
            a = (line[i][0], line[i][1], hs[i] + rise[k] + 1.2)
            b = (line[i + 1][0], line[i + 1][1], hs[i + 1] + rise[k] + 1.2)
            obs.append(wire("ramp_%s_%d" % (k, i), a, b, 1.2, m["chrome"]))
    for i in range(1, n):
        z = hs[i] + 1.2
        sl, bl, br, sr = (lines[k][i] for k in ("sl", "bl", "br", "sr"))
        obs.append(wire("hoop_a_%d" % i, (sl[0], sl[1], z + 7.0), (bl[0], bl[1], z), 0.9, m["chrome"]))
        obs.append(wire("hoop_b_%d" % i, (bl[0], bl[1], z), (br[0], br[1], z), 0.9, m["chrome"]))
        obs.append(wire("hoop_c_%d" % i, (br[0], br[1], z), (sr[0], sr[1], z + 7.0), 0.9, m["chrome"]))
    # The mouth: a plastic flap from the playfield up to the first hoop.
    l0, r0 = offset_line(pts[:2], half), offset_line(pts[:2], -half)
    flap = [l0[0], l0[1], r0[1], r0[0]]
    verts = [(flap[0][0], flap[0][1], 0.4), (flap[1][0], flap[1][1], hs[1]), (flap[2][0], flap[2][1], hs[1]), (flap[3][0], flap[3][1], 0.4)]
    obs.append(db.mesh_object("ramp_flap", verts, [(0, 1, 2, 3)], m["flap"], smooth=False))
    for i in (4, 8):
        x, y = pts[i]
        obs.append(db.lathe("ramp_post_%d" % i, [(2.2, 0.0), (2.2, hs[i]), (0.0, hs[i])], 24, m["steel"], location=(x, y, 0)))
    return obs


def apron_objects(m):
    a = L["APRON_Y"]
    outline = [(L["LEFT_X"] - 4, a + 4), (150.0, 450.0), (300.0, 450.0), (L["LANE_INNER_X"] + 2.5, a + 4), (L["LANE_INNER_X"] + 2.5, 482.0), (L["LEFT_X"] - 4, 482.0)]
    apron = db.prism("apron", outline, 0.0, 14.0, material=m["apron"], bevel=3.0, bevel_segments=6)
    title = text("apron_title", "MOON GARDEN", 225.0, 466.0, 9.0, 14.0, m["ink"], 0.2)
    return [apron, title]


# ------------------------------------------------------------------- steps


DOT_PITCH = 2.5


def bake_table(m):
    ramp = ramp_objects(m)
    apron = apron_objects(m)
    obs = table_objects(m)
    res = db.render_piece(None, obs, (512, 512), (0, 0), supersample=ss(3), samples=samples(256), context=ramp + apron, opaque=True)
    # The cover glass's reflection, baked into the plate rather than drawn
    # as a full-screen overlay: a soft window band across the playfield.
    rgb, a = glass_band()
    db.write_png(kit_path("table.png"), res["rgb"] * (1.0 - a[..., None]) + rgb * a[..., None])
    return {"table": piece("table.png", (512, 512), (0, 0), "base", psm=0)}


RAMP_TILE = 64


def bake_ramp(m):
    """The wire ramp over the ball, cut into 64 px tiles; empty tiles are
    dropped, so the overlay covers only the wire's boxes. Writes the tiles,
    kit/ramp_tiles.ts (their top-left corners and names) and the pieces."""
    ramp = ramp_objects(m)
    floor = db.mesh_object("floor_ctx", [(-50, -50, 0), (560, -50, 0), (560, 560, 0), (-50, 560, 0)], [(0, 1, 2, 3)], m["playfield"], smooth=False)
    res = db.render_piece(None, ramp, (512, 256), (0, 0), supersample=ss(4), samples=samples(256), context=[floor])
    rgb, alpha = res["rgb"], res["alpha"]
    alpha = np.where(alpha < 3.0 / 255.0, 0.0, alpha)
    out = {}
    corners, names = [], []
    t = RAMP_TILE
    for ty in range(0, 256, t):
        for tx in range(0, 512, t):
            a = alpha[ty:ty + t, tx:tx + t]
            if a.max() <= 0.0:
                continue
            name = "ramp_%d_%d.png" % (tx // t, ty // t)
            db.write_png(kit_path(name), rgb[ty:ty + t, tx:tx + t], a)
            out[name[:-4]] = piece(name, (t, t), (0, 0), "overlay", psm=5)
            corners += [tx, ty]
            names.append("kit/" + name)
    covered = float((alpha > 0).mean())
    with open(kit_path("ramp_tiles.ts"), "w") as f:
        f.write("// Generated by bake/pinball_kit.py: the wire ramp's overlay tiles (%d px),\n" % t)
        f.write("// top-left corners in screen px and image names. %.1f %% of the tiles' area\n// is covered.\n" % (100.0 * covered * 512 * 256 / max(1, len(names) * t * t)))
        f.write('import type { f64 } from "@pocketjs/framework/solid/std";\n\n')
        f.write("export const RAMP_TILE_SIZE: f64 = %d.0;\n" % t)
        f.write("export const RAMP_TILE_CORNERS: f64[] = [%s];\n" % ", ".join("%d.0" % v for v in corners))
        f.write("export const RAMP_TILE_IMAGES: string[] = [\n%s\n];\n" % "\n".join('  "%s",' % nm for nm in names))
    print("pinball kit: ramp %d tiles" % len(names))
    return out


def bake_apron(m):
    apron = apron_objects(m)
    floor = db.mesh_object("floor_ctx", [(-50, -50, 0), (560, -50, 0), (560, 560, 0), (-50, 560, 0)], [(0, 1, 2, 3)], m["playfield"], smooth=False)
    db.render_piece(kit_path("apron.png"), apron, (512, 64), (0, 0), at=(0, L["APRON_Y"]), supersample=ss(4), samples=samples(256), context=[floor])
    return {"apron": piece("apron.png", (512, 64), (0, 0), "overlay", psm=5)}


def flipper_objects(m, side, angle):
    """A flipper turned to `angle` degrees about its pivot: a tapered white
    plastic bat (radius FLIP_R at the pivot, 4 at the tip) with a pink rubber
    edge and a steel pivot cap."""
    px = L["FLIP_X"] if side == "l" else MX - L["FLIP_X"]
    py = L["FLIP_Y"]
    r0, r1, length = L["FLIP_R"], 4.2, L["FLIP_LEN"]
    pts = []
    for i in range(17):
        a = math.radians(90 + 180 * i / 16)
        pts.append((r0 * math.cos(a), r0 * math.sin(a)))
    for i in range(17):
        a = math.radians(-90 + 180 * i / 16)
        pts.append((length + r1 * math.cos(a), r1 * math.sin(a)))
    pts = list(reversed(pts))
    th = math.radians(angle)
    rot = [(px + x * math.cos(th) - y * math.sin(th), py + x * math.sin(th) + y * math.cos(th)) for x, y in pts]
    inner = [(px + (x * 0.82) * math.cos(th) - (y * 0.7) * math.sin(th), py + (x * 0.82) * math.sin(th) + (y * 0.7) * math.cos(th)) for x, y in pts]
    rubber = db.prism("flip_rubber", rot, 1.0, 7.0, material=m["rubber"], bevel=1.6)
    bat = db.prism("flip_bat", inner, 0.0, 8.5, material=m["white"], bevel=1.8)
    cap = db.lathe("flip_cap", [(3.4, 8.0), (3.4, 9.2), (2.4, 10.0), (0.0, 10.2)], 24, m["chrome"], location=(px, py, 0))
    return [rubber, bat, cap]


def over(top_rgb, top_a, bottom_rgb, bottom_a):
    """Straight-alpha `top` over `bottom` (display values)."""
    a = top_a + bottom_a * (1.0 - top_a)
    rgb = (top_rgb * top_a[..., None] + bottom_rgb * (bottom_a * (1.0 - top_a))[..., None]) / np.maximum(a, 1e-6)[..., None]
    return rgb, a


FLIP_CANVAS = (128, 64)
FLIP_PIVOT_L = (24, 28)


def bake_flippers(m):
    floor = db.mesh_object("floor_ctx", [(-50, -50, 0), (560, -50, 0), (560, 560, 0), (-50, 560, 0)], [(0, 1, 2, 3)], m["playfield"], smooth=False)
    out = {}
    nframes = L["FLIP_FRAMES"]
    for side in ("l", "r"):
        px = L["FLIP_X"] if side == "l" else MX - L["FLIP_X"]
        anchor = FLIP_PIVOT_L if side == "l" else (FLIP_CANVAS[0] - FLIP_PIVOT_L[0], FLIP_PIVOT_L[1])
        frames = []
        for i in range(nframes):
            u = i / (nframes - 1)
            a = L["FLIP_REST"] + (L["FLIP_ACTIVE"] - L["FLIP_REST"]) * u
            angle = a if side == "l" else 180.0 - a
            obs = flipper_objects(m, side, angle)
            at = (px, L["FLIP_Y"])
            body = db.render_piece(None, obs, FLIP_CANVAS, anchor, at=at, supersample=ss(6), samples=samples(192), context=[floor])
            shadow = db.render_shadow(None, obs, FLIP_CANVAS, anchor, at=at, floor_material=m["playfield"], supersample=ss(4), samples=samples(128), ao=0.4, ao_distance=6.0)
            rgb, alpha = over(body["rgb"], body["alpha"], np.zeros(FLIP_CANVAS[::-1] + (3,)), shadow * 0.85)
            name = "flip_%s_%02d.png" % (side, i)
            db.write_png(kit_path(name), rgb, alpha)
            frames.append("kit/" + name)
            for ob in obs:
                bpy.data.objects.remove(ob)
        out["flip_" + side] = piece(frames[0][4:], FLIP_CANVAS, anchor, "frames", psm=5, frames=frames)
    return out


PLUNGER_CANVAS = (32, 64)
PLUNGER_ANCHOR = (16, 6)


def bake_plunger(m):
    floor = db.mesh_object("floor_ctx", [(-50, -50, 0), (560, -50, 0), (560, 560, 0), (-50, 560, 0)], [(0, 1, 2, 3)], m["playfield"], smooth=False)
    x, y = L["PLUNGER_X"], L["PLUNGER_Y"]
    hw, hh = L["PLUNGER_HW"], L["PLUNGER_HH"]
    tip = db.prism("plunger_tip", db.rounded_rect(x - hw, y - hh, x + hw, y + hh, 2.5, 4), 2.0, 10.0, material=m["lemon"], bevel=1.5)
    obs = [tip]
    # The rod along +y and the spring around it, seen from above.
    rod = db.prism("plunger_rod", db.rounded_rect(x - 2.5, y + hh, x + 2.5, y + 60, 1.2, 3), 4.0, 8.0, material=m["chrome"], bevel=1.0)
    obs.append(rod)
    for k in range(9):
        cy = y + hh + 3.0 + k * 4.2
        obs.append(db.prism("spring_%d" % k, db.rounded_rect(x - 6.0, cy - 0.9, x + 6.0, cy + 0.9, 0.8, 2), 3.0, 9.0, material=m["steel"], bevel=0.6))
    body = db.render_piece(None, obs, PLUNGER_CANVAS, PLUNGER_ANCHOR, at=(x, y), supersample=ss(6), samples=samples(192), context=[floor])
    shadow = db.render_shadow(None, obs, PLUNGER_CANVAS, PLUNGER_ANCHOR, at=(x, y), floor_material=m["playfield"], supersample=ss(4), samples=samples(128))
    rgb, alpha = over(body["rgb"], body["alpha"], np.zeros(PLUNGER_CANVAS[::-1] + (3,)), shadow * 0.8)
    db.write_png(kit_path("plunger.png"), rgb, alpha)
    return {"plunger": piece("plunger.png", PLUNGER_CANVAS, PLUNGER_ANCHOR, "over", psm=5)}


def build_ball(mat, r):
    prof = [(0.0, 2 * r)]
    for i in range(1, 48):
        t = math.pi * i / 48
        prof.append((r * math.sin(t), r + r * math.cos(t)))
    prof.append((0.0, 0.0))
    return db.lathe("ball", prof, 96, mat, sharp_angle=89)


def card(name, direction, distance, size, mat, target, stretch=1.0):
    d = np.array(db.unit(direction))
    u = np.cross(d, [0.0, 0.0, 1.0])
    u = u / np.linalg.norm(u) if np.linalg.norm(u) > 1e-6 else np.array([1.0, 0.0, 0.0])
    v = np.cross(d, u)
    c = np.array(target) + d * distance
    h = size / 2.0
    verts = [tuple(c + su * h * stretch * u + sv * h * v) for su, sv in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    return db.mesh_object(name, verts, [(0, 1, 2, 3)], mat, smooth=False)


def bake_ball(m):
    """Lookups of the steel ball (radius BALL_R on a 32 px canvas): the
    diffuse light a white surface would receive, the normals, and the
    highlights of the key and fill lights and of two long lamp cards (the
    cabinet's lighting) on a mirror sphere, without the room or the floor,
    which the runtime mirrors from the plate."""
    r = L["BALL_R"]
    floor = db.mesh_object("floor_ctx", [(-500, -500, 0), (500, -500, 0), (500, 500, 0), (-500, 500, 0)], [(0, 1, 2, 3)], m["playfield"], smooth=False)
    white = db.principled("ball_white", (1.0, 1.0, 1.0), roughness=0.5, specular=0.0)
    ball = build_ball(white, r)
    db.render_passes({"normal": kit_path("ball_normal.png"), "diffuse": kit_path("ball_diffuse.png")}, [ball], (32, 32), (16, 16), supersample=ss(8), samples=samples(512), context=[floor], diffuse_scale=2.0)
    bpy.data.objects.remove(ball)
    steel = db.principled("ball_steel", (0.95, 0.95, 0.97), roughness=0.07, metallic=1.0)
    ball = build_ball(steel, r)
    background = next(nd for nd in bpy.context.scene.world.node_tree.nodes if nd.type == "BACKGROUND")
    background.inputs["Strength"].default_value = 0.0
    target = (0.0, 0.0, r)
    cards = [
        card("lamp_card_a", (-0.6, -0.3, 0.75), 160.0, 50.0, emissive("lamp_a", (1.0, 0.95, 0.88), 2.5), target, stretch=3.0),
        card("lamp_card_b", (0.5, 0.5, 0.7), 160.0, 40.0, emissive("lamp_b", (0.85, 0.9, 1.0), 1.0), target, stretch=2.0),
    ]
    lamps = db.render_passes({}, [ball], (32, 32), (16, 16), supersample=ss(8), samples=samples(512), context=cards)
    background.inputs["Strength"].default_value = LIGHT["ambient_strength"]
    db.write_png(kit_path("ball_spec.png"), db.to_display(lamps["glossy"]), lamps["alpha"])
    bpy.data.objects.remove(ball)
    for c in cards:
        bpy.data.objects.remove(c)
    caster = build_ball(white, r)
    db.render_shadow(kit_path("ball_shadow.png"), [caster], (32, 32), (16, 16), floor_material=m["playfield"], supersample=ss(4), samples=samples(256), feather=4, ao=0.5, ao_distance=5.0)
    # Brushed steel with fine scratches as the rolling pattern.
    side = 32
    rng = np.random.default_rng(11)
    grid = np.zeros((side * 2, side * 4, 3))
    for f in range(6):
        fx, fy = (f % 4) * side, (f // 4) * side
        face = np.full((side, side), 0.8) + rng.normal(0.0, 0.015, (side, side))
        for _ in range(7):
            x0, y0 = rng.uniform(0, side, 2)
            ang = rng.uniform(0, math.pi)
            length = rng.uniform(6, 22)
            for t in np.linspace(0, length, int(length * 2)):
                x, y = int(x0 + t * math.cos(ang)) % side, int(y0 + t * math.sin(ang)) % side
                face[y, x] += rng.choice([-0.12, 0.1])
        grid[fy:fy + side, fx:fx + side] = np.clip(face, 0, 1)[..., None] * np.array([0.98, 0.99, 1.0])
    db.write_png(kit_path("ball_albedo.png"), grid)
    return {
        "ball_normal": piece("ball_normal.png", (32, 32), (16, 16), "lut", encoding="normal: rgb = n * 0.5 + 0.5, x right, y down, z toward the viewer; a = coverage"),
        "ball_diffuse": piece("ball_diffuse.png", (32, 32), (16, 16), "lut", encoding="diffuse irradiance for white albedo, linear, rgb = E / 2; a = coverage"),
        "ball_spec": piece("ball_spec.png", (32, 32), (16, 16), "lut", encoding="mirror highlights of the lamps, sRGB display values, add; a = coverage"),
        "ball_albedo": piece("ball_albedo.png", (128, 64), (0, 0), "lut", encoding="brushed steel cube map, six 32 px faces in a 4 x 2 grid (DIORAMA_CUBE_FACE)"),
        "ball_shadow": piece("ball_shadow.png", (32, 32), (16, 16), "shadow"),
    }


def glow(size, centre, radius, colour, strength):
    w, h = size
    yy, xx = np.mgrid[0:h, 0:w] + 0.5
    d = np.hypot(xx - centre[0], yy - centre[1])
    a = strength * np.exp(-((d / radius) ** 2))
    return np.ones((h, w, 3)) * np.array(colour), a


def lamp_sprite(path, objects, size, at, colour, halo, floor):
    """A lit part over a soft halo of its light."""
    body = db.render_piece(None, objects, size, (size[0] / 2.0, size[1] / 2.0), at=at, supersample=ss(6), samples=samples(192), context=[floor])
    hrgb, ha = glow(size, (size[0] / 2.0, size[1] / 2.0), halo, colour, 0.55)
    rgb, a = over(body["rgb"], body["alpha"], hrgb, ha)
    db.write_png(path, rgb, a)


def bake_lamps(m):
    floor = db.mesh_object("floor_ctx", [(-50, -50, 0), (560, -50, 0), (560, 560, 0), (-50, 560, 0)], [(0, 1, 2, 3)], m["playfield"], smooth=False)
    out = {}
    lit = inserts(m, lit=True)
    by = {ob.name.split(".")[0]: ob for ob in lit}

    def obs(*names):
        return [by[n] for n in names]

    mult = pairs(L["MULT_LAMPS"])
    for (x, y), label in zip(mult, ("2x", "3x", "5x")):
        lamp_sprite(kit_path("lamp_x%s.png" % label[0]), obs("ins_mult_" + label, "lbl_" + label), (32, 32), (x, y), (0.85, 0.75, 1.0), 13.0, floor)
        out["lamp_x" + label[0]] = piece("lamp_x%s.png" % label[0], (32, 32), (16, 16), "over")
    lamp_sprite(kit_path("lamp_again.png"), obs("ins_again", "lbl_again"), (32, 32), (L["SHOOT_AGAIN_X"], L["SHOOT_AGAIN_Y"]), (1.0, 0.7, 0.6), 12.0, floor)
    out["lamp_again"] = piece("lamp_again.png", (32, 32), (16, 16), "over")
    lamp_sprite(kit_path("lamp_ramp.png"), obs("ins_ramp"), (32, 32), (L["RAMP_LAMP_X"], L["RAMP_LAMP_Y"]), (0.6, 1.0, 0.85), 12.0, floor)
    out["lamp_ramp"] = piece("lamp_ramp.png", (32, 32), (16, 16), "over")
    lamp_sprite(kit_path("lamp_target.png"), obs("ins_target_0"), (32, 32), (L["TARGET_LAMP_X"], L["TARGET_YS"][0]), (1.0, 0.92, 0.6), 9.0, floor)
    out["lamp_target"] = piece("lamp_target.png", (32, 32), (16, 16), "over")
    lamp_sprite(kit_path("lamp_saucer.png"), obs("ins_saucer"), (64, 64), (L["SAUCER_X"], L["SAUCER_Y"]), (0.7, 0.85, 1.0), 20.0, floor)
    out["lamp_saucer"] = piece("lamp_saucer.png", (64, 64), (32, 32), "over")
    for ob in lit:
        bpy.data.objects.remove(ob)
    # The bumper cap lit from inside.
    x, y = pairs(L["BUMPERS"])[0]
    cap_lit = db.principled("cap_lit", PINK, roughness=0.2, specular=0.5, coat=1.0, coat_roughness=0.05, emission=(1.0, 0.55, 0.72), emission_strength=1.5)
    body = db.lathe("bumper_body_lit", [(L["BUMPER_R"] - 2.0, 2.0), (L["BUMPER_R"] - 2.0, 11.0), (L["BUMPER_R"] - 1.0, 12.0)], 48, m["white"], location=(x, y, 0))
    cap = bumper_cap(cap_lit, x, y, "bumper_cap_lit")
    lamp_sprite(kit_path("lamp_bumper.png"), [cap], (64, 64), (x, y), (1.0, 0.7, 0.85), 26.0, floor)
    out["lamp_bumper"] = piece("lamp_bumper.png", (64, 64), (32, 32), "over")
    bpy.data.objects.remove(body)
    # The slingshot plastics lit from below.
    sling_lit = db.principled("sling_lit", LILAC, roughness=0.2, specular=0.5, coat=1.0, emission=(0.85, 0.78, 1.0), emission_strength=2.2)
    for side, pts in (("l", pairs(L["SLING"])), ("r", mirror(pairs(L["SLING"])))):
        cx = sum(p[0] for p in pts) / 3.0
        cy = sum(p[1] for p in pts) / 3.0
        shrink = [(cx + (px - cx) * 0.78, cy + (py - cy) * 0.78) for px, py in pts]
        plastic = db.prism("sling_plastic_lit_" + side, shrink, 12.0, 14.0, material=sling_lit, bevel=1.0)
        lx = L["SLING_LAMP_X"] if side == "l" else MX - L["SLING_LAMP_X"]
        lamp_sprite(kit_path("lamp_sling_%s.png" % side), [plastic], (64, 64), (lx, L["SLING_LAMP_Y"]), (0.85, 0.75, 1.0), 22.0, floor)
        out["lamp_sling_" + side] = piece("lamp_sling_%s.png" % side, (64, 64), (32, 32), "over")
    return out


# Dot-matrix digits: 5 × 7 dots at DOT_PITCH on a 16 × 32 canvas, centred.
FONT = {
    "0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
    "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
    "2": ["01110", "10001", "00001", "00010", "00100", "01000", "11111"],
    "3": ["11111", "00010", "00100", "00010", "00001", "10001", "01110"],
    "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
    "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
    "6": ["00110", "01000", "10000", "11110", "10001", "10001", "01110"],
    "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
    "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
    "9": ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
}


def bake_digits(m):
    out = {}
    w, h = 16, 32
    yy, xx = np.mgrid[0:h, 0:w] + 0.5
    frames = []
    for d in "0123456789":
        alpha = np.zeros((h, w))
        core = np.zeros((h, w))
        for r, row in enumerate(FONT[d]):
            for c, bit in enumerate(row):
                if bit != "1":
                    continue
                px, py = w / 2.0 + (c - 2) * DOT_PITCH, h / 2.0 + (r - 3) * DOT_PITCH
                dist = np.hypot(xx - px, yy - py)
                core = np.maximum(core, 1.0 - smoothstep(0.55, 1.15, dist))
                alpha = np.maximum(alpha, 0.35 * np.exp(-(dist / 1.9) ** 2))
        a = np.clip(np.maximum(alpha, core), 0.0, 1.0)
        amber = np.array([1.0, 0.62, 0.22])
        hot = np.array([1.0, 0.93, 0.72])
        rgb = amber * (1 - core[..., None]) + hot * core[..., None] * 0.9 + amber * core[..., None] * 0.1
        name = "digit_%s.png" % d
        db.write_png(kit_path(name), rgb, a)
        frames.append("kit/" + name)
    out["digit"] = piece("digit_0.png", (w, h), (8, 16), "frames", frames=frames)
    return out


def sparkle(size, tint, arm=6.6, width=0.9, glow_r=1.8):
    w = h = size
    yy, xx = np.mgrid[0:h, 0:w]
    x = xx + 0.5 - w / 2.0
    y = yy + 0.5 - h / 2.0
    ax, ay = np.abs(x), np.abs(y)
    star = np.maximum(np.exp(-ax / (arm * 0.32)) * np.exp(-((y / width) ** 2)), np.exp(-ay / (arm * 0.32)) * np.exp(-((x / width) ** 2)))
    star *= np.clip(1.0 - np.maximum(ax, ay) / arm, 0.0, 1.0) ** 0.6
    g = np.exp(-(x * x + y * y) / (2 * glow_r * glow_r))
    alpha = np.clip(star + 0.85 * g, 0.0, 1.0)
    whiteness = np.clip(g * 1.2, 0.0, 1.0)[..., None]
    rgb = np.array(tint) * (1 - whiteness) + whiteness
    return rgb, alpha


def bake_sparks(m):
    out = {}
    for name, tint in (("pink", (1.0, 0.62, 0.78)), ("lemon", (1.0, 0.88, 0.45)), ("mint", (0.45, 0.95, 0.8))):
        rgb, alpha = sparkle(16, tint)
        db.write_png(kit_path("spark_%s.png" % name), rgb, alpha)
        out["spark_" + name] = piece("spark_%s.png" % name, (16, 16), (8, 8), "particle")
    return out


def glass_band():
    """The cover glass: a soft reflection of a window band across the
    playfield, white at up to 34/255."""
    n = 512
    yy, xx = np.mgrid[0:n, 0:n] + 0.5
    d = xx + yy
    band = np.exp(-((d - 300.0) / 60.0) ** 2) + 0.4 * np.exp(-((d - 420.0) / 16.0) ** 2)
    t = (xx - L["ARCH_CX"]) / L["ARCH_RX"]
    arch_y = L["ARCH_CY"] - L["ARCH_RY"] * np.sqrt(np.clip(1 - t * t, 0, 1))
    inside = (xx > L["LEFT_X"]) * (xx < L["LANE_OUTER_X"]) * (yy > arch_y)
    alpha = np.clip(band * 26.0 / 255.0, 0.0, 34.0 / 255.0) * inside
    return np.ones((n, n, 3)) * np.array([0.94, 0.97, 1.0]), alpha


STEPS = [
    ("table", bake_table),
    ("ramp", bake_ramp),
    ("apron", bake_apron),
    ("flippers", bake_flippers),
    ("plunger", bake_plunger),
    ("ball", bake_ball),
    ("lamps", bake_lamps),
    ("digits", bake_digits),
    ("sparks", bake_sparks),
]


def main():
    global FAST
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser(prog="pinball_kit.py")
    ap.add_argument("--only", default="", help="comma-separated steps: " + ",".join(n for n, _ in STEPS))
    ap.add_argument("--fast", action="store_true", help="fewer samples and less supersampling, for previews")
    args = ap.parse_args(argv)
    FAST = args.fast
    only = [s for s in args.only.split(",") if s]
    os.makedirs(KIT, exist_ok=True)
    t0 = time.time()
    db.reset_scene()
    db.setup_cycles(samples=SAMPLES)
    rig = db.light_rig(**LIGHT)
    art = os.path.join(db._STATE["tmp"], "playfield_art.png")
    playfield_art(art)
    mats = materials(art)
    manifest_path = kit_path("kit.json")
    pieces = {}
    if os.path.exists(manifest_path):
        pieces = json.load(open(manifest_path)).get("pieces", {})
    for name, step in STEPS:
        if only and name not in only:
            continue
        t = time.time()
        pieces.update(step(mats))
        print("pinball kit: %s %.1f s" % (name, time.time() - t))
        for ob in list(bpy.context.scene.objects):
            if ob.type not in ("CAMERA", "LIGHT"):
                bpy.data.objects.remove(ob)
    db.export_camera(kit_path("camera.json"), db.ortho_camera((SCREEN, SCREEN)), (SCREEN, SCREEN))
    order = [n for n, _ in STEPS]
    known = sorted(pieces, key=lambda n: (next((i for i, s in enumerate(order) if n.startswith(s.rstrip("s"))), 99), n))
    manifest = {
        "format": "pocket-diorama-kit/1",
        "unit": "px",
        "light": rig,
        "camera": "kit/camera.json",
        "pieces": {n: pieces[n] for n in known},
    }
    with open(manifest_path, "w") as f:
        json.dump(manifest, f, indent=2)
        f.write("\n")
    db.cleanup()
    print("pinball kit: %.1f s total, %.1f s in Cycles" % (time.time() - t0, db.render_seconds()))


main()
