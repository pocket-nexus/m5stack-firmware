"""Bakes the tennis image kit (apps/stopwatch-tennis/kit/) with Blender Cycles.

    Blender -b --factory-startup --python apps/stopwatch-tennis/bake/tennis_kit.py -- [--only court,net,...] [--fast]

Writes the kit PNGs, kit/kit.json and kit/camera.json. Then
tools/diorama/pack.ts in PocketJS checks the images and writes images.json
and kit/kit.ts; bake/preview.py composes the alignment previews.
bake/README.md has the full command. Procedural geometry and materials only;
the script never deletes files.

Style: a clay court on a seaside clifftop club at golden hour. Kit space is
metres: x right, y toward the near side (down on a top-down map), z up,
ground at z = 0; the net runs along y = 0. Blender world space is (x, -y, z).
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

import bmesh  # noqa: E402
import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

import diorama_bake as db  # noqa: E402

KIT = os.path.join(APP, "kit")

# ------------------------------------------------------------------ camera

SCREEN = 466
EYE, TARGET, FOV_Y, NEAR, FAR = (0.0, 24.5, 8.6), (0.0, -3.0, 0.0), 40.0, 0.1, 3000.0

# ------------------------------------------------------- court (ITF, metres)

BASELINE_Y = 11.885
SINGLES_X, DOUBLES_X = 4.115, 5.485
SERVICE_Y = 6.40
LINE_W, BASELINE_W = 0.08, 0.12
CENTRE_MARK = 0.10
POST_X, POST_R = 6.40, 0.04
CORD_POST, CORD_CENTRE = 1.07, 0.914
TAPE_H = 0.07
FENCE_Y, FENCE_H, SCREEN_H = -19.5, 3.0, 2.2  # far fence line, height, windscreen top
HEDGE_X, HEDGE_T, HEDGE_H = 11.35, 0.7, 1.15  # side hedges (centre line, thickness, height)
TERRACE_Y0, TERRACE_Y1, TERRACE_Z = -24.0, -37.0, 1.4
BALUSTRADE_Y = -36.6
SEA_DEPTH = 48.6  # m from the camera down to the sea (court 40 m above the sea)
HORIZON_DIP = 0.0039  # tan of the sea horizon's dip below the vanishing line (2.5 px)

# ------------------------------------------------------------------- light

# Sun 22 degrees high from the left (-x), 20 degrees toward the far end.
SUN_ELEVATION, SUN_AZIMUTH = 22.0, 20.0
_e, _a = math.radians(SUN_ELEVATION), math.radians(SUN_AZIMUTH)
LIGHT = dict(
    key_direction=(round(-math.cos(_e) * math.cos(_a), 4), round(-math.cos(_e) * math.sin(_a), 4), round(math.sin(_e), 4)),
    key_strength=2.0,
    key_color=(1.0, 0.77, 0.52),
    key_angle=2.0,
    fill_direction=(0.55, 0.6, 0.58),
    fill_strength=0.06,
    fill_color=(0.65, 0.75, 1.0),
    fill_angle=30.0,
    fill_shadow=False,
    ambient_strength=0.38,
    ambient_color=(0.6, 0.72, 1.0),
    ambient_horizon=0.85,
    ambient_ground=0.25,
)
KNEE = 0.8  # display: linear values above KNEE roll off toward 1 (see display())

# ------------------------------------------------------------------ pieces

BALL_R = 0.13  # visual radius (0.26 m diameter, exaggerated)
BALL_Z = 1.0
BALL_DEPTHS = [10.0, 14.0, 19.5, 27.0, 38.0]
BALL_SPIN = [0.0, 45.0, 90.0, 135.0]
SHADOW_GROUND = (0.0, 12.6, 0.0)
BALL_SHADOW_R, BALL_SHADOW_PEAK = 0.15, 0.55
PLAYER_SHADOW_AXES, PLAYER_SHADOW_PEAK = (0.45, 0.33), 0.45
NEAR_LEVELS = [14.2, 12.6, 10.6]  # player ground y
FAR_LEVELS = [-13.4, -11.4]

SAMPLES = 256
FAST = False


def samples(n):
    return max(16, n // 8) if FAST else n


def ss(k):
    return max(2, k // 2) if FAST else k


# ------------------------------------------------------------ projection


class Cam:
    """The game camera: kit/camera.json's screenFromWorld as numpy."""

    M = None
    ob = None


def project(p):
    """Kit point -> (screen x, screen y, clip w) of the 466 x 466 game view."""
    v = Cam.M @ np.array([p[0], p[1], p[2], 1.0])
    return v[0] / v[3], v[1] / v[3], v[3]


def project_many(pts):
    pts = np.asarray(pts, dtype=np.float64)
    h = np.concatenate([pts, np.ones((len(pts), 1))], axis=1) @ Cam.M.T
    return h[:, 0] / h[:, 3], h[:, 1] / h[:, 3], h[:, 3]


def ground_y_at_depth(w, z=0.0, x=0.0):
    """Kit y of the point (x, y, z) whose clip w is `w` (w is affine in y)."""
    w0 = project((x, 0.0, z))[2]
    w1 = project((x, 1.0, z))[2]
    return (w - w0) / (w1 - w0)


def window_camera(x0, y0, size):
    """A camera that renders the window [x0, x0 + w) x [y0, y0 + h) of the
    466 x 466 game view (screen px, y down, fractional origin allowed) with
    the game camera's exact perspective: same pose, vertical field of view
    scaled to h / 466, lens shift to the window centre (sensor fit vertical,
    so shift is in units of the window height)."""
    w, h = size
    ob = bpy.data.objects.get("window_camera")
    if ob is None:
        ob = bpy.data.objects.new("window_camera", bpy.data.cameras.new("window_camera"))
        bpy.context.scene.collection.objects.link(ob)
    ob.matrix_world = Cam.ob.matrix_world.copy()
    cam = ob.data
    cam.type = "PERSP"
    cam.sensor_fit = "VERTICAL"
    cam.angle_y = 2.0 * math.atan(h / SCREEN * math.tan(math.radians(FOV_Y) / 2.0))
    cam.shift_x = (x0 + w / 2.0 - SCREEN / 2.0) / h
    cam.shift_y = -(y0 + h / 2.0 - SCREEN / 2.0) / h
    cam.clip_start, cam.clip_end = NEAR, FAR
    bpy.context.scene.camera = ob  # render_piece(camera=) does not make it the scene camera
    return ob


def shoulder(x):
    """Identity up to KNEE, then an exponential roll-off to 1 (C1 at KNEE)."""
    x = np.maximum(x, 0.0)
    k = KNEE
    return np.where(x <= k, x, k + (1.0 - k) * (1.0 - np.exp(-(x - k) / (1.0 - k))))


def display(linear):
    return db.srgb_encode(shoulder(linear))


def render_window(path, objects, size, pin, point, context=(), supersample=8, n=SAMPLES, opaque=False):
    """Render `objects` through the game camera into a `size` canvas whose
    pixel `pin` sees the kit point `point`. Returns (display rgb, alpha)."""
    sx, sy, _ = project(point)
    cam = window_camera(sx - pin[0], sy - pin[1], size)
    res = db.render_piece(None, objects, size, camera=cam, supersample=ss(supersample), samples=samples(n), context=context, opaque=opaque)
    rgb = display(res["linear"])
    if path:
        db.write_png(path, rgb, None if opaque else res["alpha"])
    return rgb, res["alpha"]


# --------------------------------------------------------------- materials


def node(nt, kind, **inputs):
    n = nt.nodes.new(kind)
    for k, v in inputs.items():
        n.inputs[k].default_value = v
    return n


def _in(nt, sock, v):
    if isinstance(v, (int, float)):
        sock.default_value = v
    elif isinstance(v, tuple):
        sock.default_value = v + (1.0,) if len(v) == 3 else v
    else:
        nt.links.new(v, sock)


def op(nt, kind, a, b=None, c=None, clamp=False):
    n = nt.nodes.new("ShaderNodeMath")
    n.operation = kind
    n.use_clamp = clamp
    for i, v in enumerate((a, b, c)):
        if v is not None:
            _in(nt, n.inputs[i], v)
    return n.outputs[0]


def mix(nt, fac, a, b):
    """RGBA mix of two colours (sockets or tuples) by `fac` (socket or float)."""
    n = nt.nodes.new("ShaderNodeMix")
    n.data_type = "RGBA"
    n.clamp_factor = True
    for ident, v in (("Factor_Float", fac), ("A_Color", a), ("B_Color", b)):
        _in(nt, db.socket(n.inputs, ident), v)
    return db.socket(n.outputs, "Result_Color")


def scale_col(nt, col, k):
    n = nt.nodes.new("ShaderNodeMix")
    n.data_type = "RGBA"
    n.blend_type = "MULTIPLY"
    n.clamp_factor = True
    _in(nt, db.socket(n.inputs, "Factor_Float"), 1.0)
    _in(nt, db.socket(n.inputs, "A_Color"), col)
    _in(nt, db.socket(n.inputs, "B_Color"), (k, k, k) if isinstance(k, (int, float)) else k)
    return db.socket(n.outputs, "Result_Color")


def smooth(nt, v, lo, hi):
    n = nt.nodes.new("ShaderNodeMapRange")
    n.interpolation_type = "SMOOTHSTEP"
    n.inputs["From Min"].default_value = lo
    n.inputs["From Max"].default_value = hi
    _in(nt, n.inputs["Value"], v)
    return n.outputs["Result"]


def remap(nt, v, lo, hi, to_lo=0.0, to_hi=1.0, clamp=True):
    n = nt.nodes.new("ShaderNodeMapRange")
    n.clamp = clamp
    n.inputs["From Min"].default_value = lo
    n.inputs["From Max"].default_value = hi
    n.inputs["To Min"].default_value = to_lo
    n.inputs["To Max"].default_value = to_hi
    _in(nt, n.inputs["Value"], v)
    return n.outputs["Result"]


def sep(nt, vec):
    n = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(vec, n.inputs[0])
    return n.outputs["X"], n.outputs["Y"], n.outputs["Z"]


def comb(nt, x, y, z=0.0):
    n = nt.nodes.new("ShaderNodeCombineXYZ")
    for i, v in enumerate((x, y, z)):
        _in(nt, n.inputs[i], v)
    return n.outputs[0]


def noise(nt, vec, scale, detail=2.0, rough=0.5, distortion=0.0):
    n = node(nt, "ShaderNodeTexNoise", Scale=scale, Detail=detail, Roughness=rough, Distortion=distortion)
    nt.links.new(vec, n.inputs["Vector"])
    return n.outputs["Factor"]


def gauss(nt, v, centre, width):
    """exp(-((v - centre) / width)^2)"""
    t = op(nt, "DIVIDE", op(nt, "SUBTRACT", v, centre), width)
    return op(nt, "EXPONENT", op(nt, "MULTIPLY", op(nt, "MULTIPLY", t, t), -1.0))


def new_material(name):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    return mat, nt, out


def principled_node(nt, colour, roughness=0.5, specular=0.5, **extra):
    b = nt.nodes.new("ShaderNodeBsdfPrincipled")
    _in(nt, b.inputs["Base Color"], colour)
    b.inputs["Roughness"].default_value = roughness
    b.inputs["Specular IOR Level"].default_value = specular
    for k, v in extra.items():
        _in(nt, b.inputs[k], v)
    return b


def obj_coords(nt):
    return nt.nodes.new("ShaderNodeTexCoord").outputs["Object"]


CLAY_DARK = (0.40, 0.115, 0.048)
CLAY_LIGHT = (0.52, 0.165, 0.072)
CLAY_DEEP = (0.34, 0.095, 0.040)
CLAY_WARM = (0.54, 0.19, 0.080)
CLAY_DUST = (0.60, 0.31, 0.175)
LINE_CREAM = (0.80, 0.76, 0.63)


def court_wear(nt, X, ky):
    """Wear near the baselines: 1 behind the centre of a baseline, fading
    over 1.4 m in y and 3 m in x."""
    a = gauss(nt, op(nt, "ABSOLUTE", ky), 11.4, 1.5)
    b = gauss(nt, X, 0.0, 3.2)
    return op(nt, "MULTIPLY", a, b)


def clay_colour(nt, pos, X, ky):
    fine = noise(nt, pos, 24.0, 4.0, 0.6)
    mid = noise(nt, pos, 2.2, 3.0, 0.55)
    big = noise(nt, pos, 0.22, 2.0, 0.5)
    c = mix(nt, smooth(nt, fine, 0.3, 0.72), CLAY_DARK, CLAY_LIGHT)
    c = mix(nt, op(nt, "MULTIPLY", smooth(nt, mid, 0.42, 0.72), 0.35), c, CLAY_DEEP)
    c = mix(nt, op(nt, "MULTIPLY", smooth(nt, big, 0.35, 0.7), 0.4), c, CLAY_WARM)
    # Sweep marks: arcs around random centres (Voronoi distance), period 0.5 m.
    vor = node(nt, "ShaderNodeTexVoronoi", Scale=0.16)
    vor.feature = "F1"
    nt.links.new(pos, vor.inputs["Vector"])
    arcs = op(nt, "SINE", op(nt, "MULTIPLY", vor.outputs["Distance"], 2.0 * math.pi / 0.5))
    gate = smooth(nt, noise(nt, pos, 0.5, 1.0, 0.5), 0.45, 0.62)
    sweep = op(nt, "ADD", 1.0, op(nt, "MULTIPLY", op(nt, "MULTIPLY", arcs, gate), 0.07))
    c = scale_col(nt, c, comb(nt, sweep, sweep, sweep))
    wear = court_wear(nt, X, ky)
    scuff = smooth(nt, noise(nt, pos, 3.5, 3.0, 0.6), 0.42, 0.68)
    c = mix(nt, op(nt, "MULTIPLY", op(nt, "MULTIPLY", wear, scuff), 0.75), c, CLAY_DUST)
    return c, fine, wear


def clay_material():
    mat, nt, out = new_material("clay")
    pos = obj_coords(nt)
    X, Y, _ = sep(nt, pos)
    ky = op(nt, "MULTIPLY", Y, -1.0)
    col, fine, _ = clay_colour(nt, pos, X, ky)
    b = principled_node(nt, col, roughness=0.95, specular=0.25)
    bump = node(nt, "ShaderNodeBump", Strength=0.22, Distance=0.004)
    nt.links.new(fine, bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], b.inputs["Normal"])
    nt.links.new(b.outputs[0], out.inputs["Surface"])
    return mat


def line_material():
    mat, nt, out = new_material("lines")
    pos = obj_coords(nt)
    X, Y, _ = sep(nt, pos)
    ky = op(nt, "MULTIPLY", Y, -1.0)
    clay, fine, wear = clay_colour(nt, pos, X, ky)
    dust = op(nt, "ADD", op(nt, "MULTIPLY", fine, 0.16), op(nt, "MULTIPLY", wear, op(nt, "MULTIPLY", smooth(nt, noise(nt, pos, 6.0, 3.0, 0.6), 0.3, 0.7), 0.55)))
    col = mix(nt, op(nt, "ADD", dust, 0.04), LINE_CREAM, clay)
    b = principled_node(nt, col, roughness=0.75, specular=0.35)
    nt.links.new(b.outputs[0], out.inputs["Surface"])
    return mat


def matte(name, colour, roughness=0.8, specular=0.3, var=0.0, var_scale=1.0):
    """Principled material; `var` > 0 adds a noise brightness variation."""
    mat, nt, out = new_material(name)
    col = colour
    if var > 0:
        pos = obj_coords(nt)
        nz = noise(nt, pos, var_scale, 3.0, 0.6)
        col = mix(nt, smooth(nt, nz, 0.3, 0.7), tuple(c * (1 - var) for c in colour), tuple(min(1.0, c * (1 + var)) for c in colour))
    b = principled_node(nt, col, roughness=roughness, specular=specular)
    nt.links.new(b.outputs[0], out.inputs["Surface"])
    return mat


def foliage(name, colour, lit, clump=6.0, translucency=0.18):
    """Leafy material: clumps from a Voronoi distance bump, colour varying
    between `colour` and `lit`, a little translucency for backlight."""
    mat, nt, out = new_material(name)
    pos = obj_coords(nt)
    vor = node(nt, "ShaderNodeTexVoronoi", Scale=clump)
    nt.links.new(pos, vor.inputs["Vector"])
    nz = noise(nt, pos, clump * 0.35, 4.0, 0.65)
    col = mix(nt, smooth(nt, nz, 0.3, 0.75), colour, lit)
    col = scale_col(nt, col, comb(nt, *(remap(nt, vor.outputs["Distance"], 0.0, 0.9, 1.15, 0.55),) * 3))
    b = principled_node(nt, col, roughness=0.85, specular=0.3)
    bump = node(nt, "ShaderNodeBump", Strength=0.7, Distance=0.08)
    nt.links.new(op(nt, "MULTIPLY", vor.outputs["Distance"], -1.0), bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], b.inputs["Normal"])
    tr = nt.nodes.new("ShaderNodeBsdfTranslucent")
    nt.links.new(col, tr.inputs["Color"])
    nt.links.new(bump.outputs["Normal"], tr.inputs["Normal"])
    ms = node(nt, "ShaderNodeMixShader", Fac=translucency)
    nt.links.new(b.outputs[0], ms.inputs[1])
    nt.links.new(tr.outputs[0], ms.inputs[2])
    nt.links.new(ms.outputs[0], out.inputs["Surface"])
    return mat


def windscreen_material():
    """Dark green mesh fabric with vertical seams every 2.75 m and a cream
    piping along the top hem."""
    mat, nt, out = new_material("windscreen")
    pos = obj_coords(nt)
    X, _, Z = sep(nt, pos)
    seam_d = op(nt, "ABSOLUTE", op(nt, "SUBTRACT", op(nt, "FRACT", op(nt, "ADD", op(nt, "DIVIDE", X, 2.75), 0.5)), 0.5))
    seam = op(nt, "LESS_THAN", seam_d, 0.012)
    base = (0.016, 0.048, 0.03)
    col = mix(nt, smooth(nt, noise(nt, pos, 3.0, 2.0, 0.5), 0.3, 0.7), base, (0.022, 0.06, 0.036))
    col = mix(nt, op(nt, "MULTIPLY", seam, 0.6), col, (0.01, 0.03, 0.02))
    hem = op(nt, "GREATER_THAN", Z, SCREEN_H - 0.05)
    col = mix(nt, hem, col, (0.7, 0.66, 0.55))
    b = principled_node(nt, col, roughness=0.85, specular=0.3)
    nt.links.new(b.outputs[0], out.inputs["Surface"])
    return mat


def tape_material():
    """White net tape: in the shade of a sun behind the net it would read
    grey, so it carries an emission of 0.25 (white binding fabric)."""
    mat, nt, out = new_material("tape")
    b = principled_node(nt, (0.9, 0.89, 0.85), roughness=0.6, specular=0.35, **{"Emission Color": (0.92, 0.92, 0.9), "Emission Strength": 0.25})
    nt.links.new(b.outputs[0], out.inputs["Surface"])
    return mat


def see_through(name, colour, alpha, roughness=0.5):
    """A surface drawn with coverage `alpha` (chain-link fence)."""
    mat, nt, out = new_material(name)
    b = principled_node(nt, colour, roughness=roughness, specular=0.4)
    b.inputs["Alpha"].default_value = alpha
    nt.links.new(b.outputs[0], out.inputs["Surface"])
    return mat


def net_mesh_material():
    """The net: dark braid at coverage 0.40 plus a faint 0.09 m grid that
    lifts it to 0.6 on the strands; the bottom 0.05 m is a dark binding."""
    mat, nt, out = new_material("net_mesh")
    pos = obj_coords(nt)
    X, _, Z = sep(nt, pos)

    def grid(v, period):
        d = op(nt, "ABSOLUTE", op(nt, "SUBTRACT", op(nt, "FRACT", op(nt, "DIVIDE", v, period)), 0.5))
        return smooth(nt, d, 0.36, 0.5)

    strands = op(nt, "MAXIMUM", grid(X, 0.09), grid(Z, 0.09))
    alpha = op(nt, "ADD", 0.40, op(nt, "MULTIPLY", strands, 0.2))
    binding = op(nt, "LESS_THAN", Z, 0.05)
    alpha = op(nt, "MAXIMUM", alpha, op(nt, "MULTIPLY", binding, 0.95))
    b = principled_node(nt, (0.012, 0.016, 0.016), roughness=0.7, specular=0.3)
    nt.links.new(alpha, b.inputs["Alpha"])
    nt.links.new(b.outputs[0], out.inputs["Surface"])
    return mat


def ghost_material(name, tint, glow, alpha_body=0.62, alpha_rim=0.95, emit=0.22, emit_rim=0.7):
    """Translucent acrylic: coverage alpha_body facing the camera rising to
    alpha_rim at grazing angles (a brighter rim), back faces transparent so
    a tube shows one layer, an emission term in `glow` on top of the lit
    surface."""
    mat, nt, out = new_material(name)
    lw = node(nt, "ShaderNodeLayerWeight", Blend=0.35)
    rim = op(nt, "POWER", lw.outputs["Facing"], 1.6)
    geo = nt.nodes.new("ShaderNodeNewGeometry")
    front = op(nt, "SUBTRACT", 1.0, geo.outputs["Backfacing"])
    alpha = op(nt, "MULTIPLY", front, op(nt, "ADD", alpha_body, op(nt, "MULTIPLY", rim, alpha_rim - alpha_body)))
    b = principled_node(nt, tint, roughness=0.22, specular=0.6, **{"Coat Weight": 0.4, "Coat Roughness": 0.08, "Emission Color": glow})
    nt.links.new(op(nt, "ADD", emit, op(nt, "MULTIPLY", rim, emit_rim)), b.inputs["Emission Strength"])
    nt.links.new(alpha, b.inputs["Alpha"])
    nt.links.new(b.outputs[0], out.inputs["Surface"])
    return mat


def strings_material(name, tint, glow, spacing=0.045, width=0.011, base=0.18, line=0.40):
    """String bed: coverage `base` plus `line` on a grid of strings
    (racket-local x and y, `spacing` apart), about 0.35 on average."""
    mat, nt, out = new_material(name)
    pos = obj_coords(nt)
    X, Y, _ = sep(nt, pos)

    def lines(v):
        d = op(nt, "MULTIPLY", op(nt, "ABSOLUTE", op(nt, "SUBTRACT", op(nt, "FRACT", op(nt, "ADD", op(nt, "DIVIDE", v, spacing), 0.5)), 0.5)), spacing)
        return op(nt, "SUBTRACT", 1.0, smooth(nt, d, width * 0.35, width * 0.65))

    s = op(nt, "MAXIMUM", lines(X), lines(Y))
    alpha = op(nt, "ADD", base, op(nt, "MULTIPLY", s, line))
    b = principled_node(nt, tint, roughness=0.35, specular=0.5, **{"Emission Color": glow})
    nt.links.new(op(nt, "ADD", 0.3, op(nt, "MULTIPLY", s, 0.25)), b.inputs["Emission Strength"])
    nt.links.new(alpha, b.inputs["Alpha"])
    nt.links.new(b.outputs[0], out.inputs["Surface"])
    return mat


def ball_felt():
    """Optic-yellow felt: sheen for the fuzz, a little emission (the dye is
    fluorescent) so the shaded side stays yellow."""
    mat, nt, out = new_material("felt")
    pos = obj_coords(nt)
    b = principled_node(nt, (0.60, 0.80, 0.035), roughness=1.0, specular=0.15, **{"Sheen Weight": 0.8, "Sheen Roughness": 0.4, "Sheen Tint": (1.0, 1.0, 0.75), "Emission Color": (0.60, 0.85, 0.05), "Emission Strength": 0.16})
    bump = node(nt, "ShaderNodeBump", Strength=0.25, Distance=0.002)
    nt.links.new(noise(nt, pos, 180.0, 4.0, 0.7), bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], b.inputs["Normal"])
    nt.links.new(b.outputs[0], out.inputs["Surface"])
    return mat


# ------------------------------------------------------------------ sky


def paint_backdrop():
    """Camera rays that leave the scene see a painted sky, sea and headland;
    every other ray (lighting, reflections) sees the light rig's world, so
    the painting lights nothing. The painting is a function of the view
    direction: elevation tangent v = z / |xy| and azimuth a = atan2(x, -y)
    (kit; 0 toward the far end, positive to the right)."""
    world = bpy.context.scene.world
    nt = world.node_tree
    out = next(n for n in nt.nodes if n.type == "OUTPUT_WORLD")
    rig = next(n for n in nt.nodes if n.type == "BACKGROUND")
    X, Y, Z = sep(nt, nt.nodes.new("ShaderNodeTexCoord").outputs["Generated"])
    horiz = op(nt, "SQRT", op(nt, "ADD", op(nt, "MULTIPLY", X, X), op(nt, "MULTIPLY", Y, Y)))
    v = op(nt, "DIVIDE", Z, op(nt, "MAXIMUM", horiz, 1e-4))
    az = op(nt, "ARCTAN2", X, Y)
    vh = -HORIZON_DIP
    sun_az = -math.radians(90.0 - SUN_AZIMUTH)
    glow = gauss(nt, az, sun_az, 0.95)

    # Sky: a ramp over the 0.05 (2.9 degrees) visible above the horizon;
    # peach only in the lowest 0.003, lavender-blue above for the HUD text.
    s = remap(nt, v, vh, vh + 0.05)
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.interpolation = "B_SPLINE"
    stops = [(0.0, (0.64, 0.37, 0.20)), (0.06, (0.50, 0.30, 0.23)), (0.2, (0.31, 0.21, 0.27)), (0.5, (0.16, 0.14, 0.26)), (1.0, (0.07, 0.075, 0.17))]
    els = ramp.color_ramp.elements
    els[0].position, els[0].color = stops[0][0], stops[0][1] + (1.0,)
    els[1].position, els[1].color = stops[-1][0], stops[-1][1] + (1.0,)
    for p, c in stops[1:-1]:
        e = els.new(p)
        e.color = c + (1.0,)
    nt.links.new(s, ramp.inputs["Fac"])
    sky = ramp.outputs["Color"]
    warm = op(nt, "MULTIPLY", glow, op(nt, "SUBTRACT", 1.0, op(nt, "MULTIPLY", s, 0.8)))
    sky = mix(nt, op(nt, "MULTIPLY", warm, 0.35), sky, (0.9, 0.5, 0.25))
    # Clouds: thin streaks low over the sea, lit warm on the sun side.
    cv = comb(nt, op(nt, "MULTIPLY", az, 5.0), op(nt, "MULTIPLY", v, 95.0), 0.0)
    cn = noise(nt, cv, 1.0, 5.0, 0.62, 0.3)
    cover = op(nt, "MULTIPLY", smooth(nt, cn, 0.55, 0.70), op(nt, "MULTIPLY", smooth(nt, s, 0.05, 0.14), op(nt, "SUBTRACT", 1.0, smooth(nt, s, 0.45, 0.7))))
    cloud = mix(nt, glow, (0.30, 0.22, 0.30), (0.95, 0.55, 0.38))
    sky = mix(nt, op(nt, "MULTIPLY", cover, 0.7), sky, cloud)
    horizon_col = mix(nt, op(nt, "MULTIPLY", glow, 0.35), stops[0][1], (0.9, 0.5, 0.25))

    # Sea: an infinite plane SEA_DEPTH below the camera. d = depression
    # below the visible horizon; the sky's reflection fades over
    # d = 0.01 (6 px), leaving deep blue water with wave streaks and warm
    # glints on the sun side.
    dep = op(nt, "MAXIMUM", op(nt, "MULTIPLY", v, -1.0), 1e-4)
    d = op(nt, "MAXIMUM", op(nt, "SUBTRACT", dep, HORIZON_DIP), 0.0)
    dist = op(nt, "DIVIDE", SEA_DEPTH, dep)
    sx = op(nt, "MULTIPLY", dist, op(nt, "SINE", az))
    sy = op(nt, "MULTIPLY", dist, op(nt, "COSINE", az))
    waves = noise(nt, comb(nt, op(nt, "MULTIPLY", sx, 0.03), op(nt, "MULTIPLY", sy, 0.25), 0.0), 1.0, 5.0, 0.6)
    ripple = noise(nt, comb(nt, op(nt, "MULTIPLY", sx, 0.35), op(nt, "MULTIPLY", sy, 2.2), 3.0), 1.0, 3.0, 0.5)
    near_h = op(nt, "EXPONENT", op(nt, "DIVIDE", d, -0.010))
    streak = op(nt, "MULTIPLY", smooth(nt, waves, 0.48, 0.78), op(nt, "MULTIPLY", op(nt, "EXPONENT", op(nt, "DIVIDE", d, -0.04)), 0.3))
    refl_k = op(nt, "ADD", 0.06, op(nt, "ADD", op(nt, "MULTIPLY", near_h, 0.66), streak))
    refl = mix(nt, smooth(nt, d, 0.0, 0.02), scale_col(nt, horizon_col, 0.85), stops[3][1])
    body = mix(nt, smooth(nt, waves, 0.3, 0.75), (0.016, 0.052, 0.088), (0.03, 0.088, 0.13))
    sea = mix(nt, refl_k, body, refl)
    glint_k = op(nt, "MULTIPLY", op(nt, "MULTIPLY", smooth(nt, ripple, 0.66, 0.82), op(nt, "ADD", glow, 0.2)), op(nt, "MULTIPLY", op(nt, "EXPONENT", op(nt, "DIVIDE", d, -0.03)), 0.6))
    sea = mix(nt, glint_k, sea, (1.0, 0.68, 0.40))
    sea = mix(nt, op(nt, "MULTIPLY", op(nt, "EXPONENT", op(nt, "DIVIDE", d, -0.004)), 0.25), sea, scale_col(nt, horizon_col, 0.9))
    # Headland: a hazy ridge on the right, at most 0.0125 (7 px) high.
    hump = op(nt, "MULTIPLY", smooth(nt, az, 0.12, 0.22), op(nt, "SUBTRACT", 1.0, smooth(nt, az, 0.33, 0.48)))
    ridge = noise(nt, comb(nt, op(nt, "MULTIPLY", az, 16.0), 0.5, 0.5), 1.0, 4.0, 0.55)
    top = op(nt, "ADD", vh, op(nt, "MULTIPLY", op(nt, "MULTIPLY", hump, 0.0125), op(nt, "ADD", 0.55, op(nt, "MULTIPLY", ridge, 0.6))))
    land = op(nt, "MULTIPLY", op(nt, "GREATER_THAN", v, vh), op(nt, "LESS_THAN", v, top))
    land_col = mix(nt, 0.55, horizon_col, (0.10, 0.085, 0.14))
    is_sea = op(nt, "LESS_THAN", v, vh)
    col = mix(nt, is_sea, sky, sea)
    col = mix(nt, land, col, land_col)
    bg = node(nt, "ShaderNodeBackground", Strength=1.0)
    nt.links.new(col, bg.inputs["Color"])
    lp = nt.nodes.new("ShaderNodeLightPath")
    ms = nt.nodes.new("ShaderNodeMixShader")
    nt.links.new(lp.outputs["Is Camera Ray"], ms.inputs["Fac"])
    nt.links.new(rig.outputs[0], ms.inputs[1])
    nt.links.new(bg.outputs[0], ms.inputs[2])
    nt.links.new(ms.outputs[0], out.inputs["Surface"])


# ---------------------------------------------------------------- geometry


def bl(p):
    """Kit point -> Blender tuple."""
    return (float(p[0]), -float(p[1]), float(p[2]))


def raw_mesh(name, verts, faces, material=None, smooth_shade=False, mat_index=None, materials=()):
    """Mesh from Blender-space vertices; faces keep their winding."""
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([tuple(v) for v in verts], [], [tuple(f) for f in faces])
    mesh.update()
    ob = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(ob)
    for m in ([material] if material is not None else []) + list(materials):
        mesh.materials.append(m)
    if mat_index is not None:
        mesh.polygons.foreach_set("material_index", mat_index)
    if smooth_shade:
        mesh.shade_smooth()
    return ob


def flat_rects(name, rects, z, material):
    """Kit-space rectangles (x0, y0, x1, y1) as upward-facing quads at z."""
    verts, faces = [], []
    for x0, y0, x1, y1 in rects:
        i = len(verts)
        verts += [bl((x0, y1, z)), bl((x1, y1, z)), bl((x1, y0, z)), bl((x0, y0, z))]
        faces.append((i, i + 1, i + 2, i + 3))
    return raw_mesh(name, verts, faces, material)


def box(name, x0, y0, z0, x1, y1, z1, material, bevel=0.0):
    return db.prism(name, [(x0, y0), (x1, y0), (x1, y1), (x0, y1)], z0, z1, material=material, bevel=bevel, bevel_segments=2, smooth=bevel > 0)


def rod(name, p0, p1, radius, material, segments=12):
    """Cylinder between two kit points."""
    a, b = Vector(bl(p0)), Vector(bl(p1))
    axis = (b - a).normalized()
    ref = Vector((0, 0, 1)) if abs(axis.z) < 0.9 else Vector((1, 0, 0))
    u = axis.cross(ref).normalized()
    w = axis.cross(u)
    verts, faces = [], []
    for c in (a, b):
        for i in range(segments):
            t = 2 * math.pi * i / segments
            verts.append(c + radius * (math.cos(t) * u + math.sin(t) * w))
    for i in range(segments):
        j = (i + 1) % segments
        faces.append((i, j, segments + j, segments + i))
    faces.append(tuple(range(segments))[::-1])
    faces.append(tuple(range(segments, 2 * segments)))
    ob = raw_mesh(name, verts, faces, material)
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(ob.data)
    bm.free()
    db.shade(ob, True, 50.0)
    return ob


def displaced(ob, scale, strength, levels=2):
    sub = ob.modifiers.new("subdivide", "SUBSURF")
    sub.levels = sub.render_levels = levels
    tex = bpy.data.textures.new(ob.name + "_noise", "CLOUDS")
    tex.noise_scale = scale
    tex.noise_depth = 3
    d = ob.modifiers.new("displace", "DISPLACE")
    d.texture = tex
    d.texture_coords = "GLOBAL"
    d.strength = strength
    d.mid_level = 0.5
    return ob


def cypress(name, x, y, z0, height, radius, mat_leaf, mat_bark):
    """Flame-shaped column: radius r(t) = R t^0.45 (1 - t) / 0.407 over the
    foliage height, widest at 31 %, with noise displacement."""
    prof = []
    n = 30
    for i in range(n + 1):
        t = i / n
        r = radius * (t ** 0.45) * (1.0 - t) / 0.407 if 0 < i < n else 0.0
        prof.append((max(r, 0.0), z0 + 0.35 + t * (height - 0.35)))
    ob = db.lathe(name, prof, 20, mat_leaf, location=(x, y, 0.0))
    displaced(ob, scale=0.32 * radius + 0.1, strength=0.42 * radius)
    trunk = db.lathe(name + "_trunk", [(0.1, z0 - 0.5), (0.08, z0 + 0.8), (0.0, z0 + 0.8)], 10, mat_bark, location=(x, y, 0.0))
    return [ob, trunk]


def umbrella_pine(name, x, y, z0, top, radius, mat_leaf, mat_bark, seed=0):
    """Stone pine: a leaning trunk, three limbs and a flat canopy of nine
    flattened, noise-displaced clumps (half-height 0.5..0.75 m) whose tops
    sit within 0.4 m of `top`; the outer ring droops by up to 0.5 m."""
    rng = np.random.default_rng(seed)
    obs = []
    lean = (rng.uniform(-0.8, 0.8), rng.uniform(-0.5, 0.5))
    cx, cy = x + lean[0], y + lean[1]
    fork = (cx, cy, top - 2.6)
    obs.append(rod(name + "_trunk", (x, y, z0), fork, 0.24, mat_bark, 10))
    for k in range(3):
        ang = 2 * math.pi * (k / 3 + rng.uniform(0, 0.2))
        tip = (cx + 0.5 * radius * math.cos(ang), cy + 0.5 * radius * math.sin(ang), top - 1.1)
        obs.append(rod(name + "_limb%d" % k, fork, tip, 0.12, mat_bark, 8))
    for k in range(9):
        ang = 2 * math.pi * (k / 8 + rng.uniform(-0.05, 0.05))
        d = 0.0 if k == 8 else radius * rng.uniform(0.5, 0.68)
        r = radius * (0.55 if k == 8 else rng.uniform(0.36, 0.48))
        hz = rng.uniform(0.5, 0.75)
        droop = 0.0 if k == 8 else rng.uniform(0.15, 0.5)
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=3, radius=1.0)
        ob = bpy.data.objects.new(name + "_crown%d" % k, bpy.data.meshes.new(name + "_crown%d" % k))
        bm.to_mesh(ob.data)
        bm.free()
        bpy.context.scene.collection.objects.link(ob)
        ob.data.materials.append(mat_leaf)
        ob.data.shade_smooth()
        ob.location = bl((cx + d * math.cos(ang), cy + d * math.sin(ang), top - hz - droop - rng.uniform(0.0, 0.2)))
        ob.scale = (r, r * rng.uniform(0.8, 1.0), hz)
        displaced(ob, scale=0.8, strength=0.28, levels=1)
        obs.append(ob)
    return obs


def baluster(name, x, z0, material):
    prof = [(0.07, z0), (0.07, z0 + 0.05), (0.04, z0 + 0.08), (0.065, z0 + 0.2), (0.07, z0 + 0.26), (0.035, z0 + 0.44), (0.03, z0 + 0.52), (0.06, z0 + 0.56), (0.06, z0 + 0.6), (0.0, z0 + 0.6)]
    return db.lathe(name, prof, 10, material, location=(x, BALUSTRADE_Y, 0.0))


# --------------------------------------------------------- court and scene


def line_rects():
    s, b = LINE_W, BASELINE_W
    by, sx, dx = BASELINE_Y, SINGLES_X, DOUBLES_X
    rects = [
        (-dx, -by, dx, -by + b),  # far baseline, outer edge on the coordinate
        (-dx, by - b, dx, by),  # near baseline
        (-dx, -by + b, -dx + s, by - b),  # doubles sidelines
        (dx - s, -by + b, dx, by - b),
        (-sx, -by + b, -sx + s, by - b),  # singles sidelines
        (sx - s, -by + b, sx, by - b),
        (-sx + s, -SERVICE_Y - s / 2, sx - s, -SERVICE_Y + s / 2),  # service lines, centred
        (-sx + s, SERVICE_Y - s / 2, sx - s, SERVICE_Y + s / 2),
        (-s / 2, -SERVICE_Y + s / 2, s / 2, SERVICE_Y - s / 2),  # centre service line
        (-s / 2, -by + b, s / 2, -by + b + CENTRE_MARK),  # centre marks
        (-s / 2, by - b - CENTRE_MARK, s / 2, by - b),
    ]
    return rects


def cord_height(x):
    t = min(abs(x) / POST_X, 1.0)
    return CORD_CENTRE + (CORD_POST - CORD_CENTRE) * t * t


def build_net(m):
    """Posts, tape over the cord, mesh, centre strap. Returns the objects."""
    obs = []
    for sgn in (-1, 1):
        prof = [(POST_R, 0.0), (POST_R, CORD_POST + 0.01), (POST_R * 0.85, CORD_POST + 0.03), (0.0, CORD_POST + 0.035)]
        obs.append(db.lathe("net_post_%d" % sgn, prof, 20, m["green_paint"], location=(sgn * POST_X, 0.0, 0.0)))
    # Winder on the right post: a small drum and handle.
    obs.append(rod("net_winder", (POST_X + 0.03, 0.0, 0.88), (POST_X + 0.10, 0.0, 0.88), 0.03, m["green_paint"]))
    obs.append(rod("net_handle", (POST_X + 0.10, 0.0, 0.88), (POST_X + 0.10, 0.06, 0.80), 0.008, m["steel"]))
    # Tape: a band TAPE_H high and 0.014 thick hanging from the cord curve.
    xs = np.linspace(-POST_X + POST_R * 0.5, POST_X - POST_R * 0.5, 161)
    verts, faces = [], []
    t2 = 0.007
    for x in xs:
        h = cord_height(x)
        for yy, zz in ((-t2, h - TAPE_H), (-t2, h), (0.0, h + 0.006), (t2, h), (t2, h - TAPE_H)):
            verts.append(bl((x, yy, zz)))
    k = 5
    for i in range(len(xs) - 1):
        for j in range(k - 1):
            a, b = i * k + j, (i + 1) * k + j
            faces.append((a, b, b + 1, a + 1))
        faces.append((i * k + k - 1, (i + 1) * k + k - 1, (i + 1) * k, i * k))
    tape = raw_mesh("net_tape", verts, faces, m["tape"])
    bm = bmesh.new()
    bm.from_mesh(tape.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(tape.data)
    bm.free()
    obs.append(tape)
    # Mesh: a sheet from the ground to the tape's lower edge.
    verts, faces = [], []
    xs = np.linspace(-POST_X + POST_R, POST_X - POST_R, 81)
    for x in xs:
        verts += [bl((x, 0.0, 0.0)), bl((x, 0.0, cord_height(x) - TAPE_H + 0.004))]
    for i in range(len(xs) - 1):
        faces.append((2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1))
    obs.append(raw_mesh("net_mesh", verts, faces, m["net_mesh"]))
    # Side bindings (dark) and the centre strap (white).
    for sgn in (-1, 1):
        x = sgn * (POST_X - POST_R - 0.03)
        obs.append(box("net_binding_%d" % sgn, x - 0.03, -0.006, 0.0, x + 0.03, 0.006, cord_height(x) - TAPE_H + 0.01, m["net_dark"]))
    obs.append(box("net_strap", -0.025, -0.009, 0.0, 0.025, 0.009, CORD_CENTRE - 0.01, m["tape"]))
    obs.append(box("net_anchor", -0.05, -0.05, 0.0, 0.05, 0.05, 0.012, m["steel"]))
    return obs


def build_umpire_chair(m, x0=7.3, y0=0.0):
    g = m["green_paint"]
    obs = []
    seat = 1.75
    for sx in (-1, 1):
        for sy in (-1, 1):
            obs.append(rod("chair_leg", (x0 + sx * 0.42, y0 + sy * 0.42, 0.0), (x0 + sx * 0.25, y0 + sy * 0.25, seat), 0.025, g, 10))
    for z in (0.45, 1.1):
        k = 0.42 - (0.17 * z / seat)
        for a, b in (((-k, -k), (k, -k)), ((k, -k), (k, k)), ((k, k), (-k, k)), ((-k, k), (-k, -k))):
            obs.append(rod("chair_rail", (x0 + a[0], y0 + a[1], z), (x0 + b[0], y0 + b[1], z), 0.015, g, 8))
    obs.append(box("chair_seat", x0 - 0.3, y0 - 0.3, seat, x0 + 0.3, y0 + 0.3, seat + 0.06, m["teak"], bevel=0.01))
    obs.append(box("chair_back", x0 + 0.24, y0 - 0.3, seat + 0.06, x0 + 0.3, y0 + 0.3, seat + 0.62, m["teak"], bevel=0.01))
    for sy in (-1, 1):
        obs.append(rod("chair_arm", (x0 + 0.27, y0 + sy * 0.3, seat + 0.3), (x0 - 0.22, y0 + sy * 0.3, seat + 0.3), 0.018, g, 8))
        obs.append(rod("chair_armpost", (x0 - 0.22, y0 + sy * 0.3, seat), (x0 - 0.22, y0 + sy * 0.3, seat + 0.3), 0.015, g, 8))
    obs.append(box("chair_foot", x0 - 0.48, y0 - 0.25, 1.05, x0 - 0.3, y0 + 0.25, 1.09, m["teak"]))
    # Ladder on the far side from the court (+x).
    for sy in (-1, 1):
        obs.append(rod("chair_ladder", (x0 + 0.75, y0 + sy * 0.2, 0.0), (x0 + 0.3, y0 + sy * 0.2, seat - 0.05), 0.018, g, 8))
    for i in range(1, 5):
        t = i / 5
        xx = x0 + 0.75 - 0.45 * t
        obs.append(rod("chair_rung", (xx, y0 - 0.2, t * (seat - 0.05)), (xx, y0 + 0.2, t * (seat - 0.05)), 0.012, g, 6))
    return obs


def build_bench(m, x0=8.2, y0=-18.85):
    obs = []
    for i in range(4):
        y = y0 - 0.16 + i * 0.1
        obs.append(box("bench_slat", x0 - 0.9, y - 0.04, 0.42, x0 + 0.9, y + 0.04, 0.46, m["teak"], bevel=0.008))
    for i in range(3):
        z = 0.55 + i * 0.12
        obs.append(box("bench_back", x0 - 0.9, y0 - 0.26, z, x0 + 0.9, y0 - 0.22, z + 0.08, m["teak"], bevel=0.008))
    for sx in (-0.8, 0.8):
        obs.append(box("bench_leg", x0 + sx - 0.03, y0 - 0.24, 0.0, x0 + sx + 0.03, y0 + 0.16, 0.42, m["green_paint"]))
        obs.append(box("bench_legb", x0 + sx - 0.03, y0 - 0.26, 0.42, x0 + sx + 0.03, y0 - 0.2, 0.85, m["green_paint"]))
    obs.append(box("towel_box", 6.15, y0 - 0.25, 0.0, 6.75, y0 + 0.15, 0.62, m["cream"], bevel=0.02))
    obs.append(box("towel_lid", 6.12, y0 - 0.28, 0.62, 6.78, y0 + 0.18, 0.68, m["green_paint"], bevel=0.015))
    obs.append(box("towel", 6.2, y0 + 0.13, 0.25, 6.45, y0 + 0.17, 0.66, m["white_cloth"], bevel=0.01))
    return obs


CYPRESSES = [
    # x, y, base z, height, radius
    (-13.3, -20.8, 0.0, 9.6, 0.78), (-15.0, -21.7, 0.0, 11.2, 0.85), (-16.9, -20.9, 0.0, 10.2, 0.8), (-19.0, -22.0, 0.0, 11.6, 0.9),
    (-21.4, -21.2, 0.0, 10.4, 0.82), (-23.5, -26.5, TERRACE_Z, 10.5, 0.85),
    (13.4, -20.9, 0.0, 10.0, 0.8), (15.2, -21.6, 0.0, 11.5, 0.86), (17.1, -20.8, 0.0, 9.6, 0.76), (19.1, -22.1, 0.0, 11.0, 0.9),
    (21.5, -21.3, 0.0, 10.2, 0.8), (23.8, -26.8, TERRACE_Z, 11.0, 0.86),
]
PINES = [
    # x, y, base z, canopy top z, canopy radius
    (-14.0, -45.0, -9.0, 4.6, 4.6), (-5.0, -51.0, -10.0, 4.0, 5.2), (4.2, -46.0, -9.0, 5.0, 4.0), (11.8, -53.0, -10.0, 4.3, 5.0),
    (-24.5, -49.0, -8.0, 5.2, 4.4), (21.0, -47.0, -8.0, 4.8, 4.4), (-9.5, -62.0, -12.0, 3.0, 4.0), (8.0, -64.0, -12.0, 2.6, 4.2),
]


def build_scene(m):
    """Everything except the net: returns the list of objects."""
    obs = []
    # Ground: clay inside the hedges, stone paving outside, 5 mm lower.
    obs.append(flat_rects("clay", [(-HEDGE_X + HEDGE_T / 2, FENCE_Y, HEDGE_X - HEDGE_T / 2, 40.0)], 0.0, m["clay"]))
    obs.append(flat_rects("paving", [(-120.0, TERRACE_Y0, 120.0, 60.0)], -0.005, m["paving"]))
    obs.append(flat_rects("lines", line_rects(), 0.0006, m["lines"]))
    # Far fence: posts, rails, windscreen fabric, chain-link above it.
    xs = np.linspace(-HEDGE_X + HEDGE_T / 2, HEDGE_X - HEDGE_T / 2, 9)
    for i, x in enumerate(xs):
        obs.append(db.lathe("fence_post_%d" % i, [(0.035, 0.0), (0.035, FENCE_H + 0.02), (0.0, FENCE_H + 0.04)], 12, m["green_paint"], location=(x, FENCE_Y, 0.0)))
    for z in (FENCE_H, SCREEN_H + 0.02):
        obs.append(rod("fence_rail", (xs[0], FENCE_Y, z), (xs[-1], FENCE_Y, z), 0.022, m["green_paint"]))
    x0, x1 = xs[0], xs[-1]
    obs.append(raw_mesh("windscreen", [bl((x0, FENCE_Y + 0.045, 0.03)), bl((x1, FENCE_Y + 0.045, 0.03)), bl((x1, FENCE_Y + 0.045, SCREEN_H)), bl((x0, FENCE_Y + 0.045, SCREEN_H))], [(0, 1, 2, 3)], m["windscreen"]))
    obs.append(raw_mesh("chainlink", [bl((x0, FENCE_Y, 0.0)), bl((x1, FENCE_Y, 0.0)), bl((x1, FENCE_Y, FENCE_H)), bl((x0, FENCE_Y, FENCE_H))], [(0, 1, 2, 3)], m["chainlink"]))
    # Side hedges on a low whitewashed plinth.
    for sgn in (-1, 1):
        xa, xb = sgn * (HEDGE_X - HEDGE_T / 2), sgn * (HEDGE_X + HEDGE_T / 2)
        xa, xb = min(xa, xb), max(xa, xb)
        obs.append(box("plinth_%d" % sgn, xa - 0.03, FENCE_Y, 0.0, xb + 0.03, 40.0, 0.22, m["stone"], bevel=0.02))
        hedge = box("hedge_%d" % sgn, xa + 0.02, FENCE_Y + 0.02, 0.22, xb - 0.02, 40.0, HEDGE_H, m["hedge"], bevel=0.12)
        obs.append(hedge)
    # Promenade beyond the fence, the raised terrace and its balustrade.
    obs.append(box("terrace", -120.0, TERRACE_Y1 - 3.0, -0.5, 120.0, TERRACE_Y0, TERRACE_Z, m["whitewash"]))
    obs.append(flat_rects("terrace_top", [(-120.0, TERRACE_Y1 - 3.0, 120.0, TERRACE_Y0)], TERRACE_Z + 0.002, m["paving"]))
    zb = TERRACE_Z
    obs.append(box("bal_plinth", -40.0, BALUSTRADE_Y - 0.2, zb, 40.0, BALUSTRADE_Y + 0.2, zb + 0.25, m["whitewash"], bevel=0.02))
    obs.append(box("bal_rail", -40.0, BALUSTRADE_Y - 0.17, zb + 0.85, 40.0, BALUSTRADE_Y + 0.17, zb + 0.97, m["whitewash"], bevel=0.02))
    for i, x in enumerate(np.arange(-30.0, 30.01, 0.28)):
        if abs((x + 30.0) % 4.2) < 0.2:
            obs.append(box("bal_pier", x - 0.2, BALUSTRADE_Y - 0.2, zb + 0.25, x + 0.2, BALUSTRADE_Y + 0.2, zb + 0.85, m["whitewash"]))
        else:
            obs.append(baluster("baluster_%d" % i, x, zb + 0.25, m["whitewash"]))
    for i, (x, y, z0, h, r) in enumerate(CYPRESSES):
        obs += cypress("cypress_%d" % i, x, y, z0, h, r, m["cypress"], m["bark"])
    for i, (x, y, z0, top, r) in enumerate(PINES):
        obs += umbrella_pine("pine_%d" % i, x, y, z0, top, r, m["pine"], m["bark"], seed=i + 3)
    obs += build_umpire_chair(m)
    obs += build_bench(m)
    return obs


def check_backdrop():
    """Warn when a tree top reaches the HUD band (y < 62 for 60 <= x <= 406)."""
    for x, y, z0, h, r in CYPRESSES:
        for k in np.linspace(0.0, 1.0, 21):
            z = z0 + 0.35 + k * (h - 0.35)
            rr = r * (k ** 0.45) * (1 - k) / 0.407 * 1.4 + 0.2
            for dx in (-rr, rr):
                sx, sy, _ = project((x + dx, y, z))
                if 60 <= sx <= 406 and sy < 62:
                    print("tennis kit: warning: cypress at (%.1f, %.1f) reaches the HUD band at (%.0f, %.0f)" % (x, y, sx, sy))
                    break
    for x, y, z0, top, r in PINES:
        for dx in np.linspace(-r * 1.2, r * 1.2, 9):
            sx, sy, _ = project((x + dx, y, top + 0.4))
            if 60 <= sx <= 406 and sy < 62:
                print("tennis kit: warning: pine at (%.1f, %.1f) reaches the HUD band at (%.0f, %.0f)" % (x, y, sx, sy))
                break


# ------------------------------------------------------------------ racket

RACKET_SCALE = 1.8
R_HEAD_A, R_HEAD_B = 0.156 * RACKET_SCALE, 0.116 * RACKET_SCALE  # head centreline semi-axes (along, across)
R_BEAM_W, R_BEAM_D = 0.017 * RACKET_SCALE, 0.024 * RACKET_SCALE  # frame beam: in-plane width, depth
R_HAND_TO_HEAD = 0.441 * RACKET_SCALE  # hand (grip centre) to head centre along the shaft
R_THROAT = 0.18 * RACKET_SCALE  # hand to the throat apex
R_BUTT = -0.08 * RACKET_SCALE  # hand to the butt


def racket_mesh(name, mats):
    """A modern racket at 1.8 x: oval head on an open throat, shaft and
    grip, string bed. Local frame: hand (grip centre) at the origin, shaft
    along +y, string-bed normal +z, head centre at (0, R_HAND_TO_HEAD, 0).
    Materials: 0 frame, 1 strings, 2 grip."""
    verts, faces, mids = [], [], []
    hc = R_HAND_TO_HEAD
    sides = 8

    def tube(points, normals_in, width, depth, closed, mat):
        """Sweep an ellipse (width in the head plane, depth along z) along
        `points` (x, y) in the z = 0 plane; normals_in are in-plane unit
        normals."""
        base = len(verts)
        for (px, py), (nx, ny) in zip(points, normals_in):
            for k in range(sides):
                t = 2 * math.pi * k / sides
                verts.append((px + math.cos(t) * width / 2 * nx, py + math.cos(t) * width / 2 * ny, math.sin(t) * depth / 2))
        n = len(points)
        last = n if closed else n - 1
        for i in range(last):
            j = (i + 1) % n
            for k in range(sides):
                kk = (k + 1) % sides
                faces.append((base + i * sides + k, base + j * sides + k, base + j * sides + kk, base + i * sides + kk))
                mids.append(mat)
        if not closed:
            faces.append(tuple(base + k for k in range(sides)))
            mids.append(mat)
            faces.append(tuple(base + (n - 1) * sides + k for k in range(sides))[::-1])
            mids.append(mat)

    # Head ring.
    n = 112
    pts, nrm = [], []
    for i in range(n):
        p = 2 * math.pi * i / n
        x, y = R_HEAD_B * math.sin(p), hc + R_HEAD_A * math.cos(p)
        gx, gy = math.sin(p) / R_HEAD_B, math.cos(p) / R_HEAD_A
        g = math.hypot(gx, gy)
        pts.append((x, y))
        nrm.append((gx / g, gy / g))
    tube(pts, nrm, R_BEAM_W, R_BEAM_D, True, 0)
    # Throat arms: quadratic curves from the head's lower sides to the apex.
    for sgn in (-1, 1):
        p = math.pi + sgn * 0.62
        a = (R_HEAD_B * math.sin(p), hc + R_HEAD_A * math.cos(p))
        c = (sgn * 0.012, R_THROAT)
        ctrl = (sgn * R_HEAD_B * 0.55, hc - R_HEAD_A * 1.05)
        pts, nrm = [], []
        m = 14
        for i in range(m + 1):
            t = i / m
            x = (1 - t) ** 2 * a[0] + 2 * (1 - t) * t * ctrl[0] + t * t * c[0]
            y = (1 - t) ** 2 * a[1] + 2 * (1 - t) * t * ctrl[1] + t * t * c[1]
            dx = 2 * (1 - t) * (ctrl[0] - a[0]) + 2 * t * (c[0] - ctrl[0])
            dy = 2 * (1 - t) * (ctrl[1] - a[1]) + 2 * t * (c[1] - ctrl[1])
            d = math.hypot(dx, dy)
            pts.append((x, y))
            nrm.append((dy / d, -dx / d))
        tube(pts, nrm, R_BEAM_W * 0.95, R_BEAM_D * 0.95, False, 0)
    # Shaft (frame) and grip.
    tube([(0.0, R_THROAT + 0.02), (0.0, 0.11)], [(1.0, 0.0)] * 2, 0.026 * RACKET_SCALE, 0.022 * RACKET_SCALE, False, 0)
    tube([(0.0, 0.11), (0.0, R_BUTT + 0.01), (0.0, R_BUTT)], [(1.0, 0.0)] * 3, 0.03 * RACKET_SCALE, 0.026 * RACKET_SCALE, False, 2)
    # String bed: an ellipse disc inside the ring.
    base = len(verts)
    ia, ib = R_HEAD_A - R_BEAM_W * 0.45, R_HEAD_B - R_BEAM_W * 0.45
    verts.append((0.0, hc, 0.0))
    for i in range(n):
        p = 2 * math.pi * i / n
        verts.append((ib * math.sin(p), hc + ia * math.cos(p), 0.0))
    for i in range(n):
        faces.append((base, base + 1 + i, base + 1 + (i + 1) % n))
        mids.append(1)
    ob = raw_mesh(name, verts, faces, materials=mats, mat_index=mids)
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.recalc_face_normals(bm, faces=[f for f in bm.faces if f.material_index != 1])
    bm.to_mesh(ob.data)
    bm.free()
    db.shade(ob, True, 60.0)
    return ob


# Poses in the player's frame: r to the player's right, f forward (toward
# the opponent), u up; metres from the ground point between the feet.
# hand = grip centre, or head = head centre (then hand = head - 0.794 axis);
# axis = shaft direction from the hand to the head; face = a hint for the
# string-bed normal (made perpendicular to the axis).
POSES_FOREHAND = [
    dict(hand=(0.50, -0.14, 1.06), axis=(0.50, -0.50, 0.71), face=(0.85, 0.40, -0.2)),  # backswing behind the right hip
    dict(hand=(0.46, 0.0, 1.12), axis=(0.78, -0.60, -0.02), face=(0.50, 0.60, 0.60)),  # forward swing, head lagging
    dict(hand=(0.32, 0.08, 0.96), axis=(0.90, -0.40, 0.16), face=(0.45, 1.0, 0.0)),  # approaching contact
    dict(head=(0.80, 0.20, 1.00), axis=(0.94, 0.0, 0.34), face=(0.0, 1.0, 0.0)),  # contact, face square to the net
    dict(hand=(0.06, 0.42, 1.15), axis=(-0.52, 0.55, 0.66), face=(-0.6, 0.3, -0.5)),  # follow-through across
    dict(hand=(-0.32, 0.18, 1.42), axis=(-0.38, -0.52, 0.76), face=(-0.25, 0.6, -0.3)),  # finish over the left shoulder
]
POSE_READY = dict(hand=(0.10, 0.36, 0.90), axis=(0.30, 0.42, 0.86), face=(-0.25, 1.0, 0.0))
POSES_SERVE = [
    dict(hand=(0.38, -0.12, 1.72), axis=(-0.08, -0.40, 0.91), face=(0.75, 0.6, 0.0)),  # trophy
    dict(hand=(0.32, -0.05, 1.86), axis=(-0.12, -0.32, -0.94), face=(0.7, -0.5, 0.0)),  # racket drop behind the back
    dict(hand=(0.30, 0.10, 2.00), axis=(0.06, -0.22, 0.97), face=(0.4, 1.0, 0.0)),  # upward swing
    dict(head=(0.30, 0.30, 2.60), axis=(0.05, 0.30, 0.95), face=(0.0, 1.0, -0.2)),  # contact high
    dict(hand=(0.05, 0.45, 1.25), axis=(-0.62, 0.40, -0.67), face=(0.2, 0.3, 0.9)),  # follow-through down
    dict(hand=(-0.30, 0.20, 1.05), axis=(-0.80, -0.30, -0.15), face=(-0.1, 0.8, -0.3)),  # finish low on the left
]
FAST_FRAMES = {2, 3, 5, 8, 9, 11, 15, 17}
BLUR_REACH = 0.4  # keys 40 % of the way to the neighbouring poses; a 1-frame shutter spans 20 % each way


def mirror(pose):
    out = {}
    for k, v in pose.items():
        out[k] = (-v[0], v[1], v[2])
    return out


def poses():
    return [POSE_READY] + POSES_FOREHAND + [mirror(p) for p in POSES_FOREHAND] + POSES_SERVE


def pose_transform(pose, player_frame, ground):
    """Blender matrix_world of the racket for a pose. player_frame = (R, F)
    Blender unit vectors of the player's right and forward; up is +z."""
    a = np.array(pose["axis"], dtype=np.float64)
    a /= np.linalg.norm(a)
    f = np.array(pose["face"], dtype=np.float64)
    f = f - a * f.dot(a)
    f /= np.linalg.norm(f)
    x = np.cross(a, f)
    hand = np.array(pose["hand"]) if "hand" in pose else np.array(pose["head"]) - R_HAND_TO_HEAD * a
    R, F = (np.array(v, dtype=np.float64) for v in player_frame)
    U = np.array((0.0, 0.0, 1.0))
    P = np.stack([R, F, U], axis=1)  # player-local -> Blender
    rot = P @ np.stack([x, a, f], axis=1)
    loc = P @ hand + np.array(bl(ground))
    m = Matrix.Identity(4)
    for i in range(3):
        for j in range(3):
            m[i][j] = rot[i, j]
        m[i][3] = loc[i]
    return m


def blend(m0, m1, t):
    l0, r0, _ = m0.decompose()
    l1, r1, _ = m1.decompose()
    if r0.dot(r1) < 0:
        r1 = -r1
    return Matrix.LocRotScale(l0.lerp(l1, t), r0.slerp(r1, t), None)


PLAYERS = {
    # frame: Blender unit vectors of the player's right and forward.
    "near": dict(frame=((1.0, 0.0, 0.0), (0.0, 1.0, 0.0)), levels=NEAR_LEVELS, tint=(0.82, 0.93, 0.95), glow=(0.72, 0.94, 1.0), grip=(0.5, 0.66, 0.74), alpha=0.62, emit=(0.22, 0.7)),
    "far": dict(frame=((-1.0, 0.0, 0.0), (0.0, -1.0, 0.0)), levels=FAR_LEVELS, tint=(1.0, 0.64, 0.56), glow=(1.0, 0.66, 0.58), grip=(0.85, 0.42, 0.36), alpha=0.78, emit=(0.5, 1.0)),
}


def racket_keys(i, mats_of_pose):
    """(matrix at the frame, blur keys or None) for pose i of a clip list."""
    cur = mats_of_pose[i]
    if i not in FAST_FRAMES:
        return cur, None
    return cur, (blend(cur, mats_of_pose[i - 1], BLUR_REACH), cur, blend(cur, mats_of_pose[i + 1], BLUR_REACH))


def racket_layout(ob, player, level_ys):
    """Canvas size and pin holding every pose (and its blur span) at every
    level, the pin on the projected ground point."""
    local = np.array([v.co[:] for v in ob.data.vertices])
    lo, hi = np.array([1e9, 1e9]), np.array([-1e9, -1e9])
    who = {}
    for lv, gy in enumerate(level_ys):
        ground = (0.0, gy, 0.0)
        gx, gyy, _ = project(ground)
        mats = [pose_transform(p, PLAYERS[player]["frame"], ground) for p in poses()]
        for i in range(len(mats)):
            cur, keys = racket_keys(i, mats)
            spans = [cur] if keys is None else [blend(cur, keys[0], 0.5), cur, blend(cur, keys[2], 0.5)]
            for m in spans:
                mm = np.array(m)
                w = local @ mm[:3, :3].T + mm[:3, 3]
                kit = np.stack([w[:, 0], -w[:, 1], w[:, 2]], axis=1)
                sx, sy, _ = project_many(kit)
                for key, val, better in (("left", sx.min() - gx, lambda a, b: a < b), ("top", sy.min() - gyy, lambda a, b: a < b), ("right", sx.max() - gx, lambda a, b: a > b), ("bottom", sy.max() - gyy, lambda a, b: a > b)):
                    if key not in who or better(val, who[key][0]):
                        who[key] = (val, "pose %d L%d" % (i, lv))
                lo = np.minimum(lo, [sx.min() - gx, sy.min() - gyy])
                hi = np.maximum(hi, [sx.max() - gx, sy.max() - gyy])
    print("tennis kit: racket_%s box edges from the pin: %s" % (player, ", ".join("%s %.1f (%s)" % (k, v[0], v[1]) for k, v in who.items())))
    margin = 2.0
    span = hi - lo + 2 * margin
    size = [1 << int(math.ceil(math.log2(s))) for s in span]
    pin = [int(round(-lo[k] + margin + (size[k] - span[k]) / 2.0)) for k in range(2)]
    print("tennis kit: racket_%s pose box %.1f x %.1f px at the nearest level -> canvas %s, pin %s" % (player, span[0], span[1], size, pin))
    return size, pin


# ------------------------------------------------------------------ pieces


def kit_path(name):
    return os.path.join(KIT, name)


def piece(image, size, anchor, role, psm=5, **extra):
    entry = {"image": "kit/" + image, "size": list(size), "anchor": [round(a, 4) for a in anchor], "role": role, "psm": psm}
    entry.update(extra)
    return entry


def bayer(n=8):
    m = np.array([[0]])
    while m.shape[0] < n:
        m = np.block([[4 * m, 4 * m + 2], [4 * m + 3, 4 * m + 1]])
    return (m + 0.5) / m.size


def dither_565(rgb):
    """Ordered (8 x 8 Bayer) dither of display values to RGB565 levels,
    written back as the 8-bit values whose truncation (the build's PSM_5650
    encoding keeps the top 5/6/5 bits) gives those levels."""
    h, w = rgb.shape[:2]
    t = np.tile(bayer(8), (h // 8 + 1, w // 8 + 1))[:h, :w] - 0.5
    out = np.empty_like(rgb)
    for c, bits in ((0, 5), (1, 6), (2, 5)):
        top = (1 << bits) - 1
        q = np.clip(np.floor(rgb[..., c] * top + 0.5 + t), 0, top).astype(np.int64)
        out[..., c] = ((q << (8 - bits)) | (q >> (2 * bits - 8))) / 255.0
    return out


def materials():
    return {
        "clay": clay_material(),
        "lines": line_material(),
        "paving": matte("paving", (0.42, 0.33, 0.24), roughness=0.85, var=0.18, var_scale=2.5),
        "whitewash": matte("whitewash", (0.80, 0.77, 0.70), roughness=0.9, var=0.06, var_scale=1.5),
        "green_paint": db.principled("green_paint", (0.012, 0.06, 0.035), roughness=0.4, specular=0.5),
        "steel": db.principled("steel", (0.5, 0.5, 0.5), roughness=0.35, metallic=1.0),
        "windscreen": windscreen_material(),
        "chainlink": see_through("chainlink", (0.08, 0.1, 0.09), 0.22),
        "hedge": foliage("hedge", (0.022, 0.06, 0.018), (0.06, 0.11, 0.025), clump=7.0),
        "cypress": foliage("cypress", (0.012, 0.035, 0.014), (0.04, 0.075, 0.022), clump=5.0),
        "pine": foliage("pine", (0.03, 0.06, 0.02), (0.08, 0.11, 0.03), clump=2.2),
        "bark": matte("bark", (0.07, 0.045, 0.03), roughness=0.9, var=0.2, var_scale=4.0),
        "teak": matte("teak", (0.24, 0.11, 0.05), roughness=0.6, var=0.15, var_scale=6.0),
        "cream": db.principled("cream", (0.75, 0.70, 0.58), roughness=0.5, specular=0.4),
        "white_cloth": matte("white_cloth", (0.85, 0.84, 0.8), roughness=0.95),
        "tape": tape_material(),
        "stone": matte("stone", (0.36, 0.29, 0.22), roughness=0.85, var=0.12, var_scale=3.0),
        "net_mesh": net_mesh_material(),
        "net_dark": matte("net_dark", (0.015, 0.018, 0.018), roughness=0.7),
    }


def bake_court(m):
    scene = build_scene(m)
    net = build_net(m)
    check_backdrop()
    sc = bpy.context.scene
    sc.render.film_transparent = False
    try:
        res = db.render_piece(None, scene, (SCREEN, SCREEN), camera=window_camera(0.0, 0.0, (SCREEN, SCREEN)), supersample=ss(6), samples=samples(256), context=net, opaque=True)
    finally:
        sc.render.film_transparent = True
    rgb = display(res["linear"])
    full = np.pad(rgb, ((0, 512 - SCREEN), (0, 512 - SCREEN), (0, 0)), mode="edge")
    db.write_png(kit_path("court.png"), dither_565(full))
    db.write_png(os.path.join(PREVIEW, "court_888.png"), full)
    return {"court": piece("court.png", (512, 512), (0, 0), "base", psm=0)}


def bake_net(m):
    scene = build_scene(m)
    net = build_net(m)
    pts = []
    dg = bpy.context.evaluated_depsgraph_get()
    for ob in net:
        mw = ob.matrix_world
        for v in ob.evaluated_get(dg).data.vertices:
            w = mw @ v.co
            pts.append((w.x, -w.y, w.z))
    sx, sy, _ = project_many(pts)
    gx, gy, gw = project((0.0, 0.0, 0.0))
    size = (512, 1 << int(math.ceil(math.log2(sy.max() - sy.min() + 4))))
    pin = (256, int(math.ceil(gy - sy.min() + 2)))
    assert sx.min() - gx + pin[0] > 1 and sx.max() - gx + pin[0] < size[0] - 1, "net wider than its canvas"
    assert sy.max() - gy + pin[1] < size[1] - 1, "net taller than its canvas"
    print("tennis kit: net spans x %.1f..%.1f, y %.1f..%.1f px; canvas %s, pin %s" % (sx.min(), sx.max(), sy.min(), sy.max(), size, pin))
    render_window(kit_path("net.png"), net, size, pin, (0.0, 0.0, 0.0), context=scene, supersample=8, n=256)
    return {"net": piece("net.png", size, pin, "overlay", depth=[round(gw, 4)])}


def build_ball(m):
    """Sphere of radius BALL_R and the seam as a white tube on the classic
    tennis-ball curve x = a cos t + b cos 3t, y = a sin t - b sin 3t,
    z = 2 sqrt(ab) sin 2t (a + b = 1, on the unit sphere)."""
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=64, v_segments=32, radius=BALL_R)
    ball = bpy.data.objects.new("ball", bpy.data.meshes.new("ball"))
    bm.to_mesh(ball.data)
    bm.free()
    bpy.context.scene.collection.objects.link(ball)
    ball.data.materials.append(m["felt"])
    ball.data.materials.append(m["seam"])
    ball.data.shade_smooth()
    a, b = 0.64, 0.36
    n, sides, rad = 240, 8, 0.011
    verts, faces = [], []
    for i in range(n):
        t = 2 * math.pi * i / n
        p = np.array([a * math.cos(t) + b * math.cos(3 * t), a * math.sin(t) - b * math.sin(3 * t), 2 * math.sqrt(a * b) * math.sin(2 * t)])
        dp = np.array([-a * math.sin(t) - 3 * b * math.sin(3 * t), a * math.cos(t) - 3 * b * math.cos(3 * t), 4 * math.sqrt(a * b) * math.cos(2 * t)])
        p /= np.linalg.norm(p)
        tang = dp - p * dp.dot(p)
        tang /= np.linalg.norm(tang)
        side = np.cross(p, tang)
        c = p * (BALL_R - 0.006)
        for k in range(sides):
            ang = 2 * math.pi * k / sides
            verts.append(c + rad * (math.cos(ang) * side + math.sin(ang) * p))
    for i in range(n):
        j = (i + 1) % n
        for k in range(sides):
            kk = (k + 1) % sides
            faces.append((i * sides + k, j * sides + k, j * sides + kk, i * sides + kk))
    seam = raw_mesh("seam", verts, faces, m["seam"], smooth_shade=True)
    # One object: join the seam into the ball.
    bm = bmesh.new()
    bm.from_mesh(ball.data)
    off = len(bm.verts)
    sv = [bm.verts.new(tuple(v.co)) for v in seam.data.vertices]
    for p in seam.data.polygons:
        f = bm.faces.new([sv[i] for i in p.vertices])
        f.material_index = 1
        f.smooth = True
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[off:])
    bm.to_mesh(ball.data)
    bm.free()
    bpy.data.objects.remove(seam)
    return ball


def bake_ball(m):
    clay = flat_rects("ground", [(-60.0, -60.0, 60.0, 60.0)], 0.0, m["clay"])
    m["felt"] = ball_felt()
    m["seam"] = matte("seam", (0.86, 0.86, 0.82), roughness=0.9)
    ball = build_ball(m)
    ball.rotation_mode = "QUATERNION"
    base = Matrix.Rotation(math.radians(25.0), 3, "Z") @ Matrix.Rotation(math.radians(-55.0), 3, "Y")
    frames, depths = [], []
    for lv, w in enumerate(BALL_DEPTHS):
        y = ground_y_at_depth(w, z=BALL_Z)
        centre = (0.0, y, BALL_Z)
        depths.append(round(project(centre)[2], 4))
        ball.location = bl(centre)
        for k, deg in enumerate(BALL_SPIN):
            ball.rotation_quaternion = (Matrix.Rotation(math.radians(deg), 3, "X") @ base).to_quaternion()
            name = "ball_L%d_%d.png" % (lv, k)
            render_window(kit_path(name), [ball], (32, 32), (16, 16), centre, context=[clay], supersample=8, n=256)
            frames.append("kit/" + name)
        print("tennis kit: ball level %d at y = %.4f, w = %.4f" % (lv, y, depths[-1]))
    return {"ball": piece(frames[0][4:], (32, 32), (16, 16), "frames", frames=frames, depth=depths)}


def ground_shadow(path, size, pin, ground, profile, ssk=8):
    """Darkness on the ground plane seen through the game camera: each
    sub-pixel ray is intersected with z = 0 and `profile(dx, dy)` (metres
    from the ground point) gives its darkness; RGB 0, A = mean darkness."""
    sx, sy, w = project(ground)
    x0, y0 = sx - pin[0], sy - pin[1]
    W, H = size
    k = ssk
    xs = x0 + (np.arange(W * k) + 0.5) / k
    ys = y0 + (np.arange(H * k) + 0.5) / k
    X, Y = np.meshgrid(xs, ys)
    M = Cam.M
    # (M0 - X M3) . (x, y, 0, 1) = 0 and (M1 - Y M3) . (x, y, 0, 1) = 0
    a11 = M[0, 0] - X * M[3, 0]
    a12 = M[0, 1] - X * M[3, 1]
    b1 = -(M[0, 3] - X * M[3, 3])
    a21 = M[1, 0] - Y * M[3, 0]
    a22 = M[1, 1] - Y * M[3, 1]
    b2 = -(M[1, 3] - Y * M[3, 3])
    det = a11 * a22 - a12 * a21
    gx = (b1 * a22 - a12 * b2) / det
    gy = (a11 * b2 - b1 * a21) / det
    dark = db.downsample(profile(gx - ground[0], gy - ground[1]), k)
    edge = max(dark[0].max(), dark[-1].max(), dark[:, 0].max(), dark[:, -1].max())
    if edge > 1.0 / 255.0:
        print("tennis kit: warning: %s reaches the canvas edge (%.3f)" % (path, edge))
    db.write_png(path, np.zeros(dark.shape + (3,)), dark)
    return round(w, 4)


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def bake_shadows(m):
    r = BALL_SHADOW_R
    w = ground_shadow(kit_path("ball_shadow.png"), (32, 16), (16, 8), SHADOW_GROUND, lambda dx, dy: BALL_SHADOW_PEAK * (1.0 - smoothstep(r * 0.45, r * 1.45, np.hypot(dx, dy))))
    ax, ay = PLAYER_SHADOW_AXES
    w2 = ground_shadow(kit_path("player_shadow.png"), (64, 32), (32, 16), SHADOW_GROUND, lambda dx, dy: PLAYER_SHADOW_PEAK * (1.0 - smoothstep(0.5, 1.35, np.hypot(dx / ax, dy / ay))))
    return {
        "ball_shadow": piece("ball_shadow.png", (32, 16), (16, 8), "shadow", depth=[w]),
        "player_shadow": piece("player_shadow.png", (64, 32), (32, 16), "shadow", depth=[w2]),
    }


def bake_racket(m, player):
    spec = PLAYERS[player]
    clay = flat_rects("ground", [(-60.0, -60.0, 60.0, 60.0)], 0.0, m["clay"])
    mats = [
        ghost_material("racket_%s_frame" % player, spec["tint"], spec["glow"], alpha_body=spec["alpha"], emit=spec["emit"][0], emit_rim=spec["emit"][1]),
        strings_material("racket_%s_strings" % player, spec["tint"], spec["glow"]),
        ghost_material("racket_%s_grip" % player, spec["grip"], spec["grip"], alpha_body=0.8, alpha_rim=0.95, emit=0.12, emit_rim=0.3),
    ]
    ob = racket_mesh("racket_" + player, mats)
    size, pin = racket_layout(ob, player, spec["levels"])
    sc = bpy.context.scene
    frames, depths = [], []
    ob.rotation_mode = "QUATERNION"
    near = player == "near"
    ssk, n = (6, 128) if near else (8, 128)
    for lv, gy in enumerate(spec["levels"]):
        ground = (0.0, gy, 0.0)
        depths.append(round(project(ground)[2], 4))
        mats_of_pose = [pose_transform(p, spec["frame"], ground) for p in poses()]
        for i in range(len(mats_of_pose)):
            cur, keys = racket_keys(i, mats_of_pose)
            ob.animation_data_clear()
            if keys is None:
                sc.render.use_motion_blur = False
                ob.matrix_world = cur
                sc.frame_set(1)
            else:
                sc.render.use_motion_blur = True
                sc.render.motion_blur_shutter = 1.0
                for f, mk in zip((1, 2, 3), keys):
                    l, r, _ = mk.decompose()
                    ob.location = l
                    ob.rotation_quaternion = r
                    ob.keyframe_insert("location", frame=f)
                    ob.keyframe_insert("rotation_quaternion", frame=f)
                set_linear(ob)
                sc.frame_set(2)
            name = "racket_%s_L%d_%02d.png" % (player, lv, i)
            render_window(kit_path(name), [ob], size, pin, ground, context=[clay], supersample=ssk, n=n)
            frames.append("kit/" + name)
        print("tennis kit: racket_%s level %d at y = %.2f, w = %.4f" % (player, lv, gy, depths[-1]))
    ob.animation_data_clear()
    sc.render.use_motion_blur = False
    sc.frame_set(1)
    return {"racket_" + player: piece(frames[0][4:], size, pin, "frames", frames=frames, depth=depths)}


def set_linear(ob):
    """Linear interpolation on every key of the object's action (Blender 5
    stores F-curves in action layers/channelbags)."""
    ad = ob.animation_data
    if ad is None or ad.action is None:
        return
    act = ad.action
    curves = []
    if hasattr(act, "layers"):
        for layer in act.layers:
            for strip in layer.strips:
                for bag in getattr(strip, "channelbags", []):
                    curves += list(bag.fcurves)
    if not curves and hasattr(act, "fcurves"):
        curves = list(act.fcurves)
    for fc in curves:
        for kp in fc.keyframe_points:
            kp.interpolation = "LINEAR"


def bake_racket_near(m):
    return bake_racket(m, "near")


def bake_racket_far(m):
    return bake_racket(m, "far")


def puff(size, seed, tint_lit, tint_shade):
    """Soft dust puff: 5 gaussian blobs, lit from the upper left."""
    rng = np.random.default_rng(seed)
    w = h = size
    yy, xx = np.mgrid[0:h, 0:w] + 0.5
    dens = np.zeros((h, w))
    for k in range(5):
        cx, cy = w / 2 + rng.normal(0, 1.4), h / 2 + rng.normal(0, 1.0) + 0.5
        r = rng.uniform(2.0, 3.4) if k else 3.6
        dens += rng.uniform(0.5, 1.0) * np.exp(-((xx - cx) ** 2 + (yy - cy) ** 2) / (2 * r * r))
    fine = rng.normal(0, 1, (h, w))
    fine = (fine + np.roll(fine, 1, 0) + np.roll(fine, 1, 1) + np.roll(np.roll(fine, 1, 0), 1, 1)) / 4
    dens = dens * (1.0 + 0.18 * fine)
    r = np.hypot(xx - w / 2, yy - h / 2)
    alpha = np.clip(dens / dens.max() * 0.9, 0, 1) * (1 - smoothstep(5.5, 7.8, r))
    light = np.clip(0.5 + 0.09 * ((w / 2 - xx) + (h / 2 - yy)), 0, 1)[..., None]
    rgb = np.array(tint_shade) * (1 - light) + np.array(tint_lit) * light
    return rgb, alpha


def glint(size, tint, core=(1.0, 1.0, 1.0), arm=7.2, width=0.8, glow=1.6):
    w = h = size
    yy, xx = np.mgrid[0:h, 0:w]
    x = xx + 0.5 - w / 2.0
    y = yy + 0.5 - h / 2.0
    ax, ay = np.abs(x), np.abs(y)
    star = np.maximum(np.exp(-ax / (arm * 0.3)) * np.exp(-((y / width) ** 2)), np.exp(-ay / (arm * 0.3)) * np.exp(-((x / width) ** 2)))
    star *= np.clip(1.0 - np.maximum(ax, ay) / arm, 0.0, 1.0) ** 0.6
    g = np.exp(-(x * x + y * y) / (2 * glow * glow))
    alpha = np.clip(star + 0.85 * g, 0.0, 1.0)
    whiteness = np.clip(g * 1.2, 0.0, 1.0)[..., None]
    rgb = np.array(tint) * (1 - whiteness) + np.array(core) * whiteness
    return rgb, alpha


def bake_particles(m):
    out = {}
    for name, seed in (("dust_a", 11), ("dust_b", 23)):
        rgb, alpha = puff(16, seed, (0.97, 0.80, 0.66), (0.78, 0.55, 0.43))
        db.write_png(kit_path(name + ".png"), rgb, alpha)
        out[name] = piece(name + ".png", (16, 16), (8, 8), "particle")
    rgb, alpha = glint(16, (1.0, 0.9, 0.7))
    db.write_png(kit_path("spark.png"), rgb, alpha)
    out["spark"] = piece("spark.png", (16, 16), (8, 8), "particle")
    return out


STEPS = [
    ("court", bake_court),
    ("net", bake_net),
    ("ball", bake_ball),
    ("shadows", bake_shadows),
    ("racket_near", bake_racket_near),
    ("racket_far", bake_racket_far),
    ("particles", bake_particles),
]
ORDER = ["court", "net", "ball", "ball_shadow", "player_shadow", "racket_near", "racket_far", "dust_a", "dust_b", "spark"]
PREVIEW = os.path.join(REPO, ".pocket-build", "validation", "tennis", "kit-preview")


def export_game_camera():
    cam = db.perspective_camera((SCREEN, SCREEN), eye=EYE, target=TARGET, fov_y=FOV_Y, up=(0, 0, 1), near=NEAR, far=FAR)
    path = kit_path("camera.json")
    doc = db.export_camera(path, cam, (SCREEN, SCREEN))
    # export_camera writes the pixel-unit description; this kit is in metres.
    doc["space"] = "kit: 1 unit = 1 m, x right, y toward the near side (down on a top-down map), z up"
    with open(path, "w") as f:
        json.dump(doc, f, indent=2)
        f.write("\n")
    Cam.ob = cam
    Cam.M = np.array(doc["screenFromWorld"], dtype=np.float64).reshape(4, 4)
    for p in [(0, -11.885, 0), (0, 0, 0), (0, 0, 0.914), (0, 6.4, 0), (-4.115, 11.885, 0)]:
        print("tennis kit: camera check %s -> (%.2f, %.2f) w %.3f" % ((p,) + project(p)))
    print("tennis kit: camera check horizon (vanishing line) y %.2f" % project((0.0, -1e7, 0.0))[1])


def main():
    global FAST
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser(prog="tennis_kit.py")
    ap.add_argument("--only", default="", help="comma-separated steps: " + ",".join(n for n, _ in STEPS))
    ap.add_argument("--fast", action="store_true", help="1/8 of the samples and half the supersampling, for previews")
    args = ap.parse_args(argv)
    FAST = args.fast
    only = [s for s in args.only.split(",") if s]
    unknown = [s for s in only if s not in [n for n, _ in STEPS]]
    if unknown:
        raise SystemExit("unknown steps: %s" % ", ".join(unknown))
    os.makedirs(KIT, exist_ok=True)
    os.makedirs(PREVIEW, exist_ok=True)
    t0 = time.time()
    db.reset_scene()
    db.setup_cycles(samples=SAMPLES, view="Standard")
    rig = db.light_rig(**LIGHT)
    paint_backdrop()
    export_game_camera()
    mats = materials()
    manifest_path = kit_path("kit.json")
    pieces = {}
    if os.path.exists(manifest_path):
        pieces = json.load(open(manifest_path)).get("pieces", {})
    times = {}
    for name, step in STEPS:
        if only and name not in only:
            continue
        ts, cs = time.time(), db.render_seconds()
        pieces.update(step(mats))
        times[name] = (time.time() - ts, db.render_seconds() - cs)
        for ob in list(bpy.context.scene.objects):
            if ob.type not in ("CAMERA", "LIGHT"):
                bpy.data.objects.remove(ob)
    order = [n for n in ORDER if n in pieces] + [n for n in pieces if n not in ORDER]
    manifest = {
        "format": "pocket-diorama-kit/1",
        "unit": "m",
        "light": rig,
        "camera": "kit/camera.json",
        "pieces": {n: pieces[n] for n in order},
    }
    with open(manifest_path, "w") as f:
        json.dump(manifest, f, indent=2)
        f.write("\n")
    db.cleanup()
    for name, (wall, cyc) in times.items():
        print("tennis kit: step %-12s %6.1f s (%.1f s in Cycles)" % (name, wall, cyc))
    print("tennis kit: %.1f s total, %.1f s in Cycles" % (time.time() - t0, db.render_seconds()))


main()
