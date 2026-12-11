"""Bakes the maze art kit (apps/stopwatch-maze/kit/) with Blender Cycles.

    Blender -b --factory-startup --python apps/stopwatch-maze/bake/maze_kit.py -- [--only tray,walls,...] [--fast]

Writes the kit PNGs, kit/kit.json and kit/camera.json; kit/ball_albedo.png
comes from bake/albedo.ts and is only listed in the manifest. Then
tools/diorama/pack.ts in PocketJS checks the images and writes images.json
and kit/kit.ts. bake/README.md has the full command. Procedural geometry and
materials only; the script never deletes files.

Style: a walnut and maple puzzle tray. Kit space is screen space: 1 unit =
1 px, x right, y down, z up toward the viewer; the floor is z = 0.
"""

import argparse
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

# Board geometry: the runtime uses the same numbers.
GRID_X, GRID_Y, CELL, CELLS = 49, 63, 46, 8
WALL_T, WALL_H = 10, 12
POST_R, POST_H = 7, 14
BALL_R, HOLE_R, GOAL_R = 13, 17, 18
FRAME_IN = (41, 55, 425, 439)  # the frame's inner edge: the grid rect expanded by 8 px
FRAME_H = 16
SCREEN, SCREEN_R = 466, 100

LIGHT = dict(
    key_direction=(-0.5, -0.5, 0.71),
    key_strength=0.78,
    key_color=(1.0, 0.9, 0.76),
    key_angle=5.0,
    fill_direction=(0.55, 0.45, 0.70),
    fill_strength=0.10,
    fill_color=(0.70, 0.83, 1.0),
    fill_angle=30.0,
    fill_shadow=False,
    ambient_strength=0.42,
    ambient_color=(1.0, 0.97, 0.92),
    ambient_horizon=0.5,
    ambient_ground=0.2,
)

SAMPLES = 256
AO, AO_DISTANCE = 0.35, 7.0  # contact occlusion added to wall and post shadows
GLASS_PEAK, GLASS_MAX = 28.0 / 255.0, 44.0 / 255.0
RUN_BLEND = 8.0  # px: half-width of the fade between neighbouring wall-shadow segments
SPEC_COAT_ROUGHNESS = 0.2  # ball_spec: key highlight about 3 px across
SPEC_ENV, SPEC_ENV_CAP = 0.18, 0.026  # ball_spec: sky and floor reflection scale, soft cap (linear; sRGB 45)
FAST = False


def samples(n):
    return max(16, n // 8) if FAST else n


def ss(k):
    return max(2, k // 2) if FAST else k


# --------------------------------------------------------------- materials


def _node(nt, kind, **inputs):
    n = nt.nodes.new(kind)
    for k, v in inputs.items():
        n.inputs[k].default_value = v
    return n


def _math(nt, op, a, b=None, clamp=False):
    n = nt.nodes.new("ShaderNodeMath")
    n.operation = op
    n.use_clamp = clamp
    for i, v in enumerate((a, b)):
        if v is None:
            continue
        if isinstance(v, (int, float)):
            n.inputs[i].default_value = v
        else:
            nt.links.new(v, n.inputs[i])
    return n.outputs[0]


def _mix(nt, fac, a, b):
    """RGBA mix of two colours (sockets or tuples) by `fac` (socket or float)."""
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


def wood_texture(nt, vector, light, dark, line, ring_period, fine_along, fine_across, figure=0.25, line_amount=0.55):
    """Grain along x of `vector`: elongated noise streaks (fine grain), wavy
    growth-ring bands of period `ring_period` px and a broad figure."""
    mp = _node(nt, "ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (fine_along, fine_across, fine_across)
    nt.links.new(vector, mp.inputs["Vector"])
    fine = _node(nt, "ShaderNodeTexNoise", Scale=1.0, Detail=8.0, Roughness=0.62, Distortion=0.0)
    nt.links.new(mp.outputs["Vector"], fine.inputs["Vector"])
    wave = _node(nt, "ShaderNodeTexWave", Scale=0.314 / ring_period, Distortion=5.0, Detail=3.0)
    wave.inputs["Detail Scale"].default_value = 1.2
    wave.wave_type = "BANDS"
    wave.bands_direction = "Y"
    wave.wave_profile = "SIN"
    nt.links.new(vector, wave.inputs["Vector"])
    big = _node(nt, "ShaderNodeTexNoise", Scale=0.012, Detail=2.0, Roughness=0.5)
    mp2 = _node(nt, "ShaderNodeMapping")
    mp2.inputs["Scale"].default_value = (0.3, 1.0, 1.0)
    nt.links.new(vector, mp2.inputs["Vector"])
    nt.links.new(mp2.outputs["Vector"], big.inputs["Vector"])
    streak = _smooth(nt, fine.outputs["Factor"], 0.36, 0.66)
    ring = _smooth(nt, wave.outputs["Factor"], 0.72, 0.98)
    c = _mix(nt, streak, dark, light)
    c = _mix(nt, _math(nt, "MULTIPLY", ring, line_amount), c, line)
    c = _mix(nt, _math(nt, "MULTIPLY", _smooth(nt, big.outputs["Factor"], 0.3, 0.7), figure), c, dark)
    return c, streak


def maple(name="maple"):
    mat = db.principled(name, (0.84, 0.6, 0.34), roughness=0.42, specular=0.35)
    nt = mat.node_tree
    tc = nt.nodes.new("ShaderNodeTexCoord")
    col, _ = wood_texture(nt, tc.outputs["Object"], (0.85, 0.61, 0.345), (0.74, 0.50, 0.26), (0.67, 0.44, 0.22), ring_period=9.0, fine_along=0.03, fine_across=0.75, figure=0.22, line_amount=0.45)
    nt.links.new(col, nt.nodes["Principled BSDF"].inputs["Base Color"])
    return mat


def walnut(name="walnut", mitre=None):
    """Dark walnut under a satin coat. With `mitre` = (x0, y0, x1, y1) (the
    frame's inner rect) the grain runs along each band of a mitred frame and
    a hairline marks the joints."""
    mat = db.principled(name, (0.09, 0.05, 0.028), roughness=0.45, specular=0.3, coat=0.3, coat_roughness=0.22)
    nt = mat.node_tree
    b = nt.nodes["Principled BSDF"]
    tc = nt.nodes.new("ShaderNodeTexCoord")
    vec = tc.outputs["Object"]
    joint = None
    if mitre:
        x0, y0, x1, y1 = mitre
        sep = nt.nodes.new("ShaderNodeSeparateXYZ")
        nt.links.new(vec, sep.inputs[0])
        x = sep.outputs["X"]
        y = _math(nt, "MULTIPLY", sep.outputs["Y"], -1.0)  # kit y
        dx = _math(nt, "MAXIMUM", _math(nt, "SUBTRACT", x0, x), _math(nt, "SUBTRACT", x, x1))
        dy = _math(nt, "MAXIMUM", _math(nt, "SUBTRACT", y0, y), _math(nt, "SUBTRACT", y, y1))
        side = _math(nt, "GREATER_THAN", dx, dy)
        comb = nt.nodes.new("ShaderNodeCombineXYZ")
        nt.links.new(sep.outputs["Y"], comb.inputs["X"])
        nt.links.new(sep.outputs["X"], comb.inputs["Y"])
        nt.links.new(sep.outputs["Z"], comb.inputs["Z"])
        mv = nt.nodes.new("ShaderNodeMix")
        mv.data_type = "VECTOR"
        nt.links.new(side, db.socket(mv.inputs, "Factor_Float"))
        nt.links.new(vec, db.socket(mv.inputs, "A_Vector"))
        nt.links.new(comb.outputs[0], db.socket(mv.inputs, "B_Vector"))
        vec = db.socket(mv.outputs, "Result_Vector")
        joint = _math(nt, "LESS_THAN", _math(nt, "ABSOLUTE", _math(nt, "SUBTRACT", dx, dy)), 0.45)
    col, _ = wood_texture(nt, vec, (0.105, 0.058, 0.032), (0.052, 0.027, 0.015), (0.04, 0.02, 0.011), ring_period=11.0, fine_along=0.025, fine_across=0.55, figure=0.3, line_amount=0.6)
    if joint is not None:
        col = _mix(nt, _math(nt, "MULTIPLY", joint, 0.8), col, (0.02, 0.011, 0.006))
    nt.links.new(col, b.inputs["Base Color"])
    return mat


def brass(name="brass", roughness=0.28):
    return db.principled(name, (0.95, 0.68, 0.30), roughness=roughness, metallic=1.0)


def jade():
    mat = db.principled("jade", (0.08, 0.42, 0.22), roughness=0.2, specular=0.5, coat=0.6, coat_roughness=0.06)
    b = mat.node_tree.nodes["Principled BSDF"]
    b.inputs["Subsurface Weight"].default_value = 0.12
    b.inputs["Subsurface Radius"].default_value = (0.4, 1.0, 0.6)
    b.inputs["Subsurface Scale"].default_value = 1.5
    nt = mat.node_tree
    tc = nt.nodes.new("ShaderNodeTexCoord")
    n = _node(nt, "ShaderNodeTexNoise", Scale=0.18, Detail=6.0, Roughness=0.6)
    nt.links.new(tc.outputs["Object"], n.inputs["Vector"])
    col = _mix(nt, _smooth(nt, n.outputs["Factor"], 0.35, 0.7), (0.05, 0.30, 0.14), (0.14, 0.54, 0.30))
    nt.links.new(col, b.inputs["Base Color"])
    return mat


def emerald(name="emerald"):
    mat = db.principled(name, (0.0, 0.46, 0.13), roughness=0.02, specular=0.5, transmission=1.0, ior=1.58)
    return mat


def matte(name, colour, roughness=0.75):
    return db.principled(name, colour, roughness=roughness, specular=0.25)


# ---------------------------------------------------------------- geometry


def floor_plane(material, extent=2000.0):
    e = extent
    return db.mesh_object("floor", [(-e, -e, 0), (e, -e, 0), (e, e, 0), (-e, e, 0)], [(0, 1, 2, 3)], material, smooth=False)


def mirror_points(pts, mx, my):
    out = []
    for x, y in pts:
        out.append((SCREEN - x if mx else x, (FRAME_IN[1] + FRAME_IN[3]) - y if my else y))
    if mx != my:
        out.reverse()
    return out


def build_frame(mat_frame, mat_brass):
    x0, y0, x1, y1 = FRAME_IN
    outer = db.rounded_rect(-2, -2, SCREEN + 2, SCREEN + 2, SCREEN_R + 2, 24)
    inner = db.rounded_rect(x0, y0, x1, y1, 5.0, 8)
    frame = db.prism("frame", outer, -1, FRAME_H, holes=[inner], material=mat_frame, bevel=4.0, bevel_segments=6)
    # Brass corner guards over the inner lip, an L of 26 px arms, 6 px wide.
    arc = [(46 + 5 * math.cos(math.radians(a)), 60 + 5 * math.sin(math.radians(a))) for a in range(270, 179, -15)]
    guard = [(35, 49), (61, 49), (61, 55)] + arc + [(41, 75), (35, 75)]
    guards = []
    for mx in (False, True):
        for my in (False, True):
            pts = mirror_points(guard, mx, my)
            guards.append(db.prism("guard", pts, -1, FRAME_H + 0.6, material=mat_brass, bevel=1.6, bevel_segments=4))
    return frame, guards


def build_wall(mat, length=CELL, name="wall"):
    h = length / 2.0
    return db.prism(name, db.rounded_rect(-h, -WALL_T / 2.0, h, WALL_T / 2.0, 0.0), 0, WALL_H, material=mat, bevel=3.6, bevel_segments=6)


def build_post(mat):
    # A turned brass pin: cylinder, a rounded edge of radius 3.2 and a low
    # crowned top.
    edge = 3.2
    prof = [(POST_R, 0.0)] + arc_profile(POST_R - edge, POST_H - 0.4 - edge, edge, 0, 90, 10)
    prof += [(2.5, POST_H - 0.1), (0.0, POST_H)]
    return db.lathe("post", prof, 64, mat, sharp_angle=60)


def arc_profile(cr, cz, rad, a0, a1, n):
    return [(cr + rad * math.cos(math.radians(a0 + (a1 - a0) * i / n)), cz + rad * math.sin(math.radians(a0 + (a1 - a0) * i / n))) for i in range(n + 1)]


def build_hole(mats):
    lip = 2.6
    top = [(30.0, 0.0), (HOLE_R + lip, 0.0)] + arc_profile(HOLE_R + lip, -lip, lip, 90, 180, 8)[1:]
    a = db.lathe("hole_lip", top, 96, mats["maple"])
    cone = db.lathe("hole_cone", [(HOLE_R, -lip), (14.2, -9.0), (11.0, -17.0)], 96, mats["bore"])
    shaft = db.lathe("hole_shaft", [(11.0, -17.0), (11.0, -40.0), (0.0, -40.0)], 96, mats["pit"])
    return [a, cone, shaft]


def build_goal(mats):
    floor = db.lathe("goal_floor", [(30.0, 0.0), (21.8, 0.0)], 96, mats["maple"])
    bezel = db.lathe("goal_bezel", [(21.8, 0.0), (21.5, 0.5), (21.0, 1.05), (20.3, 1.4), (19.5, 1.5), (18.8, 1.35), (18.3, 0.9), (18.05, 0.3), (17.9, -0.5)], 96, mats["brass"], sharp_angle=60)
    bowl = [(17.9 * (1 - i / 16.0) + 7.0 * (i / 16.0), 0.0) for i in range(17)]
    bowl = [(r, -0.5 - 7.5 * (1.0 - (r / 17.9) ** 2)) for r, _ in bowl]
    cup = db.lathe("goal_bowl", bowl, 96, mats["jade"])
    zr = bowl[-1][1]
    ring = db.lathe("goal_ring", [(7.0, zr), (7.0, zr + 0.5), (6.4, zr + 0.9), (5.6, zr + 0.6), (5.2, zr + 0.2)], 96, mats["brass"], sharp_angle=60)
    gem = [(5.2 * math.cos(math.radians(a)), zr + 0.2 + 2.8 * math.sin(math.radians(a))) for a in range(0, 91, 10)]
    gem[-1] = (0.0, gem[-1][1])
    cab = db.lathe("goal_gem", gem, 96, mats["cabochon"])
    return [floor, bezel, cup, ring, cab]


def build_start(mat, groove=True):
    if groove:
        prof = [(30.0, 0.0), (16.8, 0.0), (16.2, -0.55), (15.4, -0.95), (14.6, -0.55), (14.0, 0.0), (2.4, 0.0), (1.8, -0.3), (1.0, -0.5), (0.0, -0.55)]
    else:
        prof = [(30.0, 0.0), (0.0, 0.0)]
    return db.lathe("start", prof, 128, mat, sharp_angle=80)


def build_gem(mat, angle):
    # Octagonal step cut: girdle radius 10.5, crown in two steps, pavilion
    # in three tiers of 48, 41 and 27 degrees, so rays through the table
    # leave at different angles and the facets show different light.
    z = 12.0
    prof = [(0.0, z + 2.6), (6.0, z + 2.6), (8.3, z + 1.5), (10.5, z + 0.3), (10.5, z - 0.3), (7.5, z - 3.6), (4.0, z - 6.6), (0.0, z - 8.6)]
    return db.lathe("gem", prof, 8, mat, smooth=False, phase=math.radians(22.5 + angle))


def build_ball(mat):
    prof = [(0.0, 2 * BALL_R)]
    for i in range(1, 64):
        t = math.pi * i / 64
        prof.append((BALL_R * math.sin(t), BALL_R + BALL_R * math.cos(t)))
    prof.append((0.0, 0.0))
    return db.lathe("ball", prof, 96, mat, sharp_angle=89)


# ------------------------------------------------------------------ pieces


def radial(size, centre=None):
    w, h = size
    cx, cy = centre or (w / 2.0, h / 2.0)
    yy, xx = np.mgrid[0:h, 0:w]
    return np.hypot(xx + 0.5 - cx, yy + 0.5 - cy)


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def kit_path(name):
    return os.path.join(KIT, name)


def piece(image, size, anchor, role, psm=3, **extra):
    entry = {"image": "kit/" + image, "size": list(size), "anchor": list(anchor), "role": role, "psm": psm}
    entry.update(extra)
    return entry


def bake_tray(m):
    frame, guards = build_frame(m["frame"], m["brass"])
    # The floor ends under the frame's outer edge: outside the tray the
    # opaque image is black.
    floor = db.prism("floor", db.rounded_rect(0, 0, SCREEN, SCREEN, SCREEN_R, 24), -2, 0, material=m["maple"])
    db.render_piece(kit_path("tray.png"), [floor, frame] + guards, (512, 512), (0, 0), supersample=ss(4), samples=samples(192), opaque=True)
    return {"tray": piece("tray.png", (512, 512), (0, 0), "base", psm=0)}


def bake_walls(m):
    floor = floor_plane(m["maple"])
    out = {}
    long_len = CELL * 7
    for axis in ("h", "v"):
        wall = build_wall(m["walnut"])
        run = build_wall(m["walnut"], long_len, "wall_run")
        if axis == "v":
            for ob in (wall, run):
                ob.rotation_euler = (0.0, 0.0, math.radians(90.0))
        top_size = (64, 16) if axis == "h" else (16, 64)
        top_anchor = (32, 8) if axis == "h" else (8, 32)
        db.render_piece(kit_path("wall_%s_top.png" % axis), [wall], top_size, top_anchor, supersample=ss(8), samples=samples(SAMPLES), context=[floor])
        # The shadow of a wall inside a straight run: a 7-cell run casts it,
        # and the weight w(t) = S(t + 23) - S(t - 23) along the wall (S a
        # smoothstep over +-RUN_BLEND px) splits it between segments. The
        # weights of neighbouring segments sum to 1, so a run's shadows
        # multiply back to the run's shadow; at a run's end the shadow fades
        # over 2 * RUN_BLEND px around the end post.
        sh_size = (64, 64)
        sh_anchor = (32, 24) if axis == "h" else (24, 32)
        yy, xx = np.mgrid[0:sh_size[1], 0:sh_size[0]]
        t = (xx if axis == "h" else yy) + 0.5 - 32.0
        step = lambda u: smoothstep(-RUN_BLEND, RUN_BLEND, u)
        weight = step(t + CELL / 2.0) - step(t - CELL / 2.0)
        db.render_shadow(kit_path("wall_%s_shadow.png" % axis), [run], sh_size, sh_anchor, floor_material=m["maple"], supersample=ss(4), samples=samples(SAMPLES), weight=weight, ao=AO, ao_distance=AO_DISTANCE, feather=4)
        out["wall_%s_top" % axis] = piece("wall_%s_top.png" % axis, top_size, top_anchor, "over")
        out["wall_%s_shadow" % axis] = piece("wall_%s_shadow.png" % axis, sh_size, sh_anchor, "shadow")
        for ob in (wall, run):
            bpy.data.objects.remove(ob)
    post = build_post(m["brass"])
    db.render_piece(kit_path("post_top.png"), [post], (16, 16), (8, 8), supersample=ss(8), samples=samples(SAMPLES), context=[floor])
    db.render_shadow(kit_path("post_shadow.png"), [post], (64, 64), (24, 24), floor_material=m["maple"], supersample=ss(4), samples=samples(SAMPLES), ao=AO, ao_distance=AO_DISTANCE, feather=6)
    out["post_top"] = piece("post_top.png", (16, 16), (8, 8), "over")
    out["post_shadow"] = piece("post_shadow.png", (64, 64), (24, 24), "shadow")
    return out


def bake_hole(m):
    parts = build_hole(m)
    r = radial((64, 64))
    fade = 1.0 - smoothstep(19.2, 22.0, r)
    res = db.render_piece(kit_path("hole.png"), parts, (64, 64), (32, 32), supersample=ss(8), samples=samples(384), mask=fade)
    rim = res["alpha"] * smoothstep(15.6, 17.0, r)
    db.write_png(kit_path("hole_rim.png"), res["rgb"], rim)
    return {
        "hole": piece("hole.png", (64, 64), (32, 32), "over"),
        "hole_rim": piece("hole_rim.png", (64, 64), (32, 32), "over"),
    }


def bake_goal(m):
    parts = build_goal(m)
    r = radial((64, 64))
    fade = 1.0 - smoothstep(22.0, 24.5, r)
    db.render_piece(kit_path("goal.png"), parts, (64, 64), (32, 32), supersample=ss(8), samples=samples(384), mask=fade)
    return {"goal": piece("goal.png", (64, 64), (32, 32), "over")}


def bake_start(m):
    """The engraving as a light/dark overlay: the ratio of the engraved floor
    to the flat floor (same grain), black with alpha where it darkens and
    white with alpha where it brightens, so it keeps the tray's grain."""
    grooved = build_start(m["maple"], True)
    flat = build_start(m["maple"], False)
    a = db.render_piece(None, [grooved], (64, 64), (32, 32), supersample=ss(8), samples=samples(384))
    b = db.render_piece(None, [flat], (64, 64), (32, 32), supersample=ss(8), samples=samples(384))
    lum = lambda x: x[..., 0] * 0.2126 + x[..., 1] * 0.7152 + x[..., 2] * 0.0722
    ratio = lum(a["linear"]) / np.maximum(lum(b["linear"]), 1e-4)
    ratio_display = np.power(np.clip(ratio, 0.0, 4.0), 1.0 / 2.2)
    floor_display = 0.78
    dark = np.clip(1.0 - ratio_display, 0.0, 1.0)
    light = np.clip((ratio_display - 1.0) * floor_display / (1.0 - floor_display), 0.0, 1.0)
    alpha = np.where(ratio_display < 1.0, dark, light)
    r = radial((64, 64))
    # Only the engraved parts differ; elsewhere the two renders differ by noise.
    alpha *= smoothstep(12.6, 13.6, r) * (1.0 - smoothstep(17.8, 18.8, r)) + (1.0 - smoothstep(2.6, 3.4, r))
    alpha[alpha < 2.0 / 255.0] = 0.0
    rgb = np.where((ratio_display < 1.0)[..., None], 0.0, 1.0) * np.ones((64, 64, 3))
    rgb[..., 2] *= 0.94  # warm white
    db.write_png(kit_path("start.png"), rgb, alpha)
    return {"start": piece("start.png", (64, 64), (32, 32), "over")}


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


def card(name, direction, distance, size, mat, target):
    """A square emitter `distance` px from `target` toward `direction` (kit
    space), facing the target."""
    d = np.array(db.unit(direction))
    u = np.cross(d, [0.0, 0.0, 1.0])
    u = u / np.linalg.norm(u) if np.linalg.norm(u) > 1e-6 else np.array([1.0, 0.0, 0.0])
    v = np.cross(d, u)
    c = np.array(target) + d * distance
    h = size / 2.0
    verts = [tuple(c + su * h * u + sv * h * v) for su, sv in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    return db.mesh_object(name, verts, [(0, 1, 2, 3)], mat, smooth=False)


def bake_gems(m):
    """The emerald turns about the vertical axis; its facets repeat every
    45 degrees, so 16 frames cover 0..45. Camera-invisible emitter cards (a
    warm one on the key-light direction, a cool one on the fill direction,
    two dim ones at the sides) give the facets something to reflect and
    refract; they light nothing else in the kit."""
    floor = floor_plane(m["maple"])
    target = (0.0, 0.0, 12.0)
    cards = [
        card("card_key", LIGHT["key_direction"], 80.0, 34.0, emissive("card_key", (1.0, 0.92, 0.8), 8.0), target),
        card("card_fill", LIGHT["fill_direction"], 80.0, 30.0, emissive("card_fill", (0.75, 0.88, 1.0), 1.6), target),
        card("card_a", (0.7, -0.5, 0.5), 80.0, 18.0, emissive("card_a", (1.0, 1.0, 1.0), 2.5), target),
        card("card_b", (-0.6, 0.6, 0.4), 80.0, 18.0, emissive("card_b", (1.0, 1.0, 1.0), 1.5), target),
    ]
    frames = []
    for i in range(16):
        gem = build_gem(m["emerald"], 45.0 * i / 16)
        name = "gem_%02d.png" % i
        db.render_piece(kit_path(name), [gem], (32, 32), (16, 16), supersample=ss(8), samples=samples(512), context=[floor] + cards)
        bpy.data.objects.remove(gem)
        frames.append("kit/" + name)
    return {"gem": piece("gem_00.png", (32, 32), (16, 16), "frames", frames=frames)}


def ball_material(coat_roughness):
    # White base without its own specular layer, under a clear coat (IOR 1.5).
    return db.principled("ball", (1.0, 1.0, 1.0), roughness=0.5, specular=0.0, coat=1.0, coat_roughness=coat_roughness)


def bake_ball(m):
    floor = floor_plane(m["maple"])
    ball = build_ball(ball_material(0.06))
    db.render_passes(
        {"normal": kit_path("ball_normal.png"), "diffuse": kit_path("ball_diffuse.png")},
        [ball], (32, 32), (16, 16), supersample=ss(8), samples=samples(1024), context=[floor], diffuse_scale=2.0,
    )
    db.render_shadow(kit_path("ball_shadow.png"), [ball], (64, 64), (32, 32), floor_material=m["maple"], supersample=ss(4), samples=samples(512), feather=6)
    return {
        "ball_normal": piece("ball_normal.png", (32, 32), (16, 16), "lut", encoding="normal: rgb = n * 0.5 + 0.5, camera space x right, y down, z toward the viewer; a = coverage"),
        "ball_diffuse": piece("ball_diffuse.png", (32, 32), (16, 16), "lut", encoding="diffuse irradiance for white albedo, linear, rgb = E / 2; a = coverage"),
        "ball_shadow": piece("ball_shadow.png", (64, 64), (32, 32), "shadow"),
    }


def bake_ball_spec(m):
    """The clear coat's specular light in two parts. The lamps alone (world
    strength 0, no floor) give the key highlight, about 3 px across at
    (12, 12), and the fill's weaker one on the opposite side; the remainder of
    the full render is the reflected sky and floor, which grows toward the
    rim (Fresnel). That remainder is scaled by SPEC_ENV and soft-capped at
    SPEC_ENV_CAP (linear): env' = cap * tanh(SPEC_ENV * env / cap).
    RGB = sRGB(lamps + env'), A = coverage."""
    floor = floor_plane(m["maple"])
    ball = build_ball(ball_material(SPEC_COAT_ROUGHNESS))
    background = next(n for n in bpy.context.scene.world.node_tree.nodes if n.type == "BACKGROUND")
    background.inputs["Strength"].default_value = 0.0
    lamps = db.render_passes({}, [ball], (32, 32), (16, 16), supersample=ss(8), samples=samples(1024))
    background.inputs["Strength"].default_value = LIGHT["ambient_strength"]
    full = db.render_passes({}, [ball], (32, 32), (16, 16), supersample=ss(8), samples=samples(1024), context=[floor])
    env = np.clip(full["glossy"] - lamps["glossy"], 0.0, None)
    env = SPEC_ENV_CAP * np.tanh(SPEC_ENV * env / SPEC_ENV_CAP)
    db.write_png(kit_path("ball_spec.png"), db.to_display(lamps["glossy"] + env), full["alpha"])
    return {
        "ball_spec": piece("ball_spec.png", (32, 32), (16, 16), "lut", encoding="clear-coat specular light, sRGB display values, add to the shaded ball; a = coverage"),
    }


def bake_glass(m):
    x0, y0, x1, y1 = FRAME_IN
    mat = db.principled("glass", (0.0, 0.0, 0.0), roughness=0.07, specular=1.0, ior=1.52)
    glass = db.prism("glass", db.rounded_rect(x0, y0, x1, y1, 5.0, 8), FRAME_H + 5, FRAME_H + 8, material=mat, bevel=2.6, bevel_segments=8)
    # A soft window above the glass whose reflection is a diagonal band.
    emit = bpy.data.materials.new("window")
    emit.use_nodes = True
    nt = emit.node_tree
    nt.nodes.clear()
    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Object"], sep.inputs[0])
    # kit x + y = X - Y (Blender); bands centred on x + y = 330 and 420
    d = _math(nt, "SUBTRACT", sep.outputs["X"], sep.outputs["Y"])

    def band(centre, width, gain):
        t = _math(nt, "DIVIDE", _math(nt, "SUBTRACT", d, centre), width)
        return _math(nt, "MULTIPLY", _math(nt, "EXPONENT", _math(nt, "MULTIPLY", _math(nt, "MULTIPLY", t, t), -1.0)), gain)

    strength = _math(nt, "ADD", band(330.0, 70.0, 1.0), band(452.0, 22.0, 0.45))
    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Color"].default_value = (0.9, 0.95, 1.0, 1.0)
    nt.links.new(strength, em.inputs["Strength"])
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    nt.links.new(em.outputs[0], out.inputs["Surface"])
    window = db.mesh_object("window", [(-1500, -1500, 260), (2000, -1500, 260), (2000, 2000, 260), (-1500, 2000, 260)], [(0, 1, 2, 3)], emit, smooth=False)
    res = db.render_piece(None, [glass], (512, 512), (0, 0), supersample=ss(2), samples=samples(256), context=[window])
    lum = res["linear"] @ np.array([0.2126, 0.7152, 0.0722])
    inside = res["alpha"] > 0.99
    # The flat glass's darkest 20 % maps to alpha 0, the band's crest to
    # GLASS_PEAK; the edge glints may exceed it up to GLASS_MAX.
    base = float(np.percentile(lum[inside], 20))
    crest = float(np.percentile(lum[inside], 99.0))
    alpha = np.clip((lum - base) / (crest - base) * GLASS_PEAK, 0.0, GLASS_MAX) * res["alpha"]
    rgb = np.ones((512, 512, 3)) * np.array([0.93, 0.97, 1.0])
    db.write_png(kit_path("glass.png"), rgb, alpha)
    return {"glass": piece("glass.png", (512, 512), (0, 0), "overlay", psm=5)}


def sparkle(size, tint, core=(1.0, 1.0, 1.0), arm=6.6, width=0.9, glow=1.8):
    w = h = size
    yy, xx = np.mgrid[0:h, 0:w]
    x = xx + 0.5 - w / 2.0
    y = yy + 0.5 - h / 2.0
    ax, ay = np.abs(x), np.abs(y)
    star = np.maximum(np.exp(-ax / (arm * 0.32)) * np.exp(-((y / width) ** 2)), np.exp(-ay / (arm * 0.32)) * np.exp(-((x / width) ** 2)))
    star *= np.clip(1.0 - np.maximum(ax, ay) / arm, 0.0, 1.0) ** 0.6
    g = np.exp(-(x * x + y * y) / (2 * glow * glow))
    alpha = np.clip(star + 0.85 * g, 0.0, 1.0)
    whiteness = np.clip(g * 1.2, 0.0, 1.0)[..., None]
    rgb = np.array(tint) * (1 - whiteness) + np.array(core) * whiteness
    return rgb, alpha


def bake_sparks(m):
    out = {}
    for name, tint in (("gold", (1.0, 0.80, 0.36)), ("white", (0.92, 0.95, 1.0)), ("teal", (0.30, 0.95, 0.85))):
        rgb, alpha = sparkle(16, tint)
        db.write_png(kit_path("spark_%s.png" % name), rgb, alpha)
        out["spark_%s" % name] = piece("spark_%s.png" % name, (16, 16), (8, 8), "particle")
    return out


STEPS = [
    ("tray", bake_tray),
    ("walls", bake_walls),
    ("hole", bake_hole),
    ("goal", bake_goal),
    ("start", bake_start),
    ("gems", bake_gems),
    ("ball", bake_ball),
    ("ballspec", bake_ball_spec),
    ("glass", bake_glass),
    ("sparks", bake_sparks),
]

# Kit images another script writes; the manifest lists them, the bake does
# not touch the files.
EXTERNAL = {
    "ball_albedo": piece("ball_albedo.png", (128, 64), (0, 0), "lut", encoding="ball surface albedo cube map, six 32 px faces in a 4 x 2 grid (contracts/spec/diorama.ts DIORAMA_CUBE_FACE); written by bake/albedo.ts"),
}


def materials():
    return {
        "maple": maple(),
        "frame": walnut("walnut_frame", mitre=FRAME_IN),
        "walnut": walnut(),
        "brass": brass(),
        "jade": jade(),
        "emerald": emerald(),
        "cabochon": emerald("cabochon"),
        "bore": matte("bore", (0.46, 0.29, 0.15), 0.6),
        "pit": matte("pit", (0.012, 0.008, 0.006), 0.9),
    }


def main():
    global FAST
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser(prog="maze_kit.py")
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
    mats = materials()
    manifest_path = kit_path("kit.json")
    pieces = {}
    if os.path.exists(manifest_path):
        import json

        pieces = json.load(open(manifest_path)).get("pieces", {})
    for name, step in STEPS:
        if only and name not in only:
            continue
        pieces.update(step(mats))
        for ob in list(bpy.context.scene.objects):
            if ob.type not in ("CAMERA", "LIGHT"):
                bpy.data.objects.remove(ob)
    db.export_camera(kit_path("camera.json"), db.ortho_camera((SCREEN, SCREEN)), (SCREEN, SCREEN))
    import json

    pieces.update(EXTERNAL)
    known = ["tray", "wall_h_top", "wall_h_shadow", "wall_v_top", "wall_v_shadow", "post_top", "post_shadow", "hole", "hole_rim", "goal", "start", "gem", "ball_normal", "ball_diffuse", "ball_spec", "ball_shadow", "ball_albedo", "glass", "spark_gold", "spark_white", "spark_teal"]
    # Pieces this script does not know stay in the manifest, after its own.
    order = [n for n in known if n in pieces] + [n for n in pieces if n not in known]
    manifest = {
        "format": "pocket-diorama-kit/1",
        "unit": "px",
        "light": rig,
        "camera": "kit/camera.json",
        "pieces": {n: pieces[n] for n in order},
    }
    with open(manifest_path, "w") as f:
        json.dump(manifest, f, indent=2)
        f.write("\n")
    db.cleanup()
    print("maze kit: %.1f s total, %.1f s in Cycles" % (time.time() - t0, db.render_seconds()))


main()
