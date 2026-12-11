"""Alignment previews of the tennis kit (no rendering).

    Blender -b --factory-startup --python apps/stopwatch-tennis/bake/preview.py

Reads apps/stopwatch-tennis/kit/kit.json, camera.json and the PNGs (after
pack.ts, so the psm 5 images are the quantised ones) and writes to
.pocket-build/validation/tennis/kit-preview/:

- composite.png: the court, the net drawn at its pin over the projection of
  (0, 0, 0), balls with their shadows (level chosen by depth, scaled by
  depth(level) / w about the pin), the player shadows, the near racket in
  its forehand contact frame at (1.5, 12.6) and the far racket at
  (-1, -12.6), each with a ball on its contact point; layers are drawn far
  to near by the camera depth of their ground point. composite_x2.png is the
  same at twice the size (nearest neighbour).
- racket_sheet.png: every racket frame (near at 2x, far at 4x) on clay.
- ball_sheet.png: every ball frame at 4x on clay.
"""

import json
import math
import os
import sys

APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REPO = os.path.dirname(os.path.dirname(APP))
sys.path.insert(0, os.path.join(REPO, "third_party", "pocketjs", "tools", "diorama", "blender"))

import numpy as np  # noqa: E402

import diorama_bake as db  # noqa: E402

OUT = os.path.join(REPO, ".pocket-build", "validation", "tennis", "kit-preview")
KIT = json.load(open(os.path.join(APP, "kit", "kit.json")))
CAM = json.load(open(os.path.join(APP, KIT["camera"])))
M = np.array(CAM["screenFromWorld"], dtype=np.float64).reshape(4, 4)
P = KIT["pieces"]
_cache = {}


def img(name):
    if name not in _cache:
        _cache[name] = db.read_png(os.path.join(APP, name))
    return _cache[name]


def project(p):
    v = M @ np.array([p[0], p[1], p[2], 1.0])
    return v[0] / v[3], v[1] / v[3], v[3]


def level_of(depths, w):
    k = int(np.argmin([abs(math.log(d / w)) for d in depths]))
    return k, depths[k] / w


def draw(canvas, sprite, pin, at, scale=1.0):
    """Alpha-over `sprite` (straight RGBA) scaled about `pin` so that the pin
    lands on screen point `at`; bilinear on premultiplied values."""
    h, w = sprite.shape[:2]
    H, W = canvas.shape[:2]
    x0 = int(math.floor(at[0] - pin[0] * scale)) - 1
    y0 = int(math.floor(at[1] - pin[1] * scale)) - 1
    x1 = int(math.ceil(at[0] + (w - pin[0]) * scale)) + 1
    y1 = int(math.ceil(at[1] + (h - pin[1]) * scale)) + 1
    x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, W), min(y1, H)
    if x0 >= x1 or y0 >= y1:
        return
    pre = np.concatenate([sprite[..., :3] * sprite[..., 3:], sprite[..., 3:]], axis=-1)
    pad = np.pad(pre, ((1, 1), (1, 1), (0, 0)))
    ys, xs = np.mgrid[y0:y1, x0:x1] + 0.5
    u = (xs - at[0]) / scale + pin[0] - 0.5 + 1.0
    v = (ys - at[1]) / scale + pin[1] - 0.5 + 1.0
    iu, iv = np.floor(u).astype(int), np.floor(v).astype(int)
    fu, fv = (u - iu)[..., None], (v - iv)[..., None]
    ok = (iu >= 0) & (iv >= 0) & (iu < w + 1) & (iv < h + 1)
    iu, iv = np.clip(iu, 0, w), np.clip(iv, 0, h)
    iu1, iv1 = np.clip(iu + 1, 0, w + 1), np.clip(iv + 1, 0, h + 1)
    s = (pad[iv, iu] * (1 - fu) * (1 - fv) + pad[iv, iu1] * fu * (1 - fv) + pad[iv1, iu] * (1 - fu) * fv + pad[iv1, iu1] * fu * fv) * ok[..., None]
    a = s[..., 3:]
    canvas[y0:y1, x0:x1] = canvas[y0:y1, x0:x1] * (1 - a) + s[..., :3]


def frame_of(name, level, index):
    p = P[name]
    per = len(p["frames"]) // len(p["depth"])
    return img(p["frames"][level * per + index])


def ball_layers(pos, spin=0):
    x, y, z = pos
    layers = []
    gw = project((x, y, 0.0))[2]
    sp = P["ball_shadow"]
    sx, sy, w = project((x, y, 0.0))
    layers.append((gw, 0, lambda c, sx=sx, sy=sy, w=w: draw(c, img(sp["image"]), sp["anchor"], (sx, sy), sp["depth"][0] / w)))
    bx, by, bw = project(pos)
    k, s = level_of(P["ball"]["depth"], bw)
    layers.append((gw, 1, lambda c, bx=bx, by=by, k=k, s=s: draw(c, frame_of("ball", k, spin), P["ball"]["anchor"], (bx, by), s)))
    return layers


def racket_layers(name, ground, frame):
    layers = []
    ps = P["player_shadow"]
    sx, sy, w = project(ground)
    layers.append((w, 0, lambda c: draw(c, img(ps["image"]), ps["anchor"], (sx, sy), ps["depth"][0] / w)))
    k, s = level_of(P[name]["depth"], w)
    layers.append((w, 2, lambda c: draw(c, frame_of(name, k, frame), P[name]["anchor"], (sx, sy), s)))
    return layers


def contact_point(ground, right, forward, head=(0.8, 0.2, 1.0)):
    return (ground[0] + head[0] * right[0] + head[1] * forward[0], ground[1] + head[0] * right[1] + head[1] * forward[1], head[2])


def composite():
    court = img(P["court"]["image"])[:466, :466, :3].copy()
    layers = []
    net = P["net"]
    nx, ny, nw = project((0.0, 0.0, 0.0))
    layers.append((nw, 1, lambda c: draw(c, img(net["image"]), net["anchor"], (nx, ny), net["depth"][0] / nw)))
    balls = [(-2.2, -6.0, 1.3), (2.8, -9.5, 0.35), (-0.6, -1.0, 1.15), (0.4, 0.6, 1.4), (-1.2, 3.5, 2.2), (3.0, 8.5, 0.18), (-3.2, 11.0, 0.6)]
    for i, b in enumerate(balls):
        layers += ball_layers(b, spin=i % 4)
    near_ground, far_ground = (1.5, 12.6, 0.0), (-1.0, -12.6, 0.0)
    layers += racket_layers("racket_near", near_ground, 4)
    layers += racket_layers("racket_far", far_ground, 4)
    # Balls on the contact points: near player's right = +x, forward = -y;
    # far player's right = -x, forward = +y.
    layers += ball_layers(contact_point(near_ground, (1, 0), (0, -1)), spin=0)
    layers += ball_layers(contact_point(far_ground, (-1, 0), (0, 1)), spin=1)
    # Far to near; at equal depth shadow, then net/ball, then racket.
    layers.sort(key=lambda t: (-t[0], t[1]))
    for _, _, fn in layers:
        fn(court)
    db.write_png(os.path.join(OUT, "composite.png"), court)
    db.write_png(os.path.join(OUT, "composite_x2.png"), court.repeat(2, 0).repeat(2, 1))
    print("preview: composite.png")


def sheet(groups, path, bg=(0.69, 0.41, 0.28), gap=4):
    """groups: list of (list of image names, zoom, columns)."""
    blocks = []
    for names, zoom, cols in groups:
        ims = [img(n) for n in names]
        h, w = ims[0].shape[:2]
        rows = (len(ims) + cols - 1) // cols
        H, W = rows * (h * zoom + gap) + gap, cols * (w * zoom + gap) + gap
        canvas = np.ones((H, W, 3)) * np.array(bg)
        # Checker under the sprites so alpha is readable.
        for i, im in enumerate(ims):
            r, c = divmod(i, cols)
            y, x = gap + r * (h * zoom + gap), gap + c * (w * zoom + gap)
            big = im.repeat(zoom, 0).repeat(zoom, 1)
            yy, xx = np.mgrid[0:h * zoom, 0:w * zoom]
            chk = (((yy // 8) + (xx // 8)) % 2)[..., None] * 0.06 - 0.03
            under = canvas[y:y + h * zoom, x:x + w * zoom] + chk
            a = big[..., 3:]
            canvas[y:y + h * zoom, x:x + w * zoom] = under * (1 - a) + big[..., :3] * a
        blocks.append(canvas)
    W = max(b.shape[1] for b in blocks)
    out = np.concatenate([np.pad(b, ((0, 0), (0, W - b.shape[1]), (0, 0)), constant_values=0.2) for b in blocks], axis=0)
    db.write_png(path, out)
    print("preview: %s" % os.path.basename(path))


def main():
    os.makedirs(OUT, exist_ok=True)
    only = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    if not only or "composite" in only:
        composite()
    if not only or "sheets" in only:
        groups = []
        for name, zoom in (("racket_near", 2), ("racket_far", 4)):
            if name in P:
                per = len(P[name]["frames"]) // len(P[name]["depth"])
                groups.append((P[name]["frames"], zoom, per))
        if groups:
            sheet(groups, os.path.join(OUT, "racket_sheet.png"))
        if "ball" in P:
            sheet([(P["ball"]["frames"], 4, 4), ([P["ball_shadow"]["image"]], 4, 1), ([P["player_shadow"]["image"]], 4, 1), ([P[n]["image"] for n in ("dust_a", "dust_b", "spark")], 4, 3)], os.path.join(OUT, "ball_sheet.png"))


main()
