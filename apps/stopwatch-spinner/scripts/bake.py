# Bakes the spinner's frames from model/spinner.glb with Blender (Cycles).
#
#   blender -b --factory-startup -P apps/stopwatch-spinner/scripts/bake.py -- import <meshy.glb>
#   blender -b --factory-startup -P apps/stopwatch-spinner/scripts/bake.py -- render <renders dir>
#   blender -b --factory-startup -P apps/stopwatch-spinner/scripts/bake.py -- compose <renders dir>
#
# import   re-exports a Meshy GLB as model/spinner.glb with 1024 px JPEG
#          textures (scripts/meshy.ts downloads the GLB).
# render   renders the body every `fine_step` degrees over the 120 degrees its
#          three lobes repeat, `render_size` px square, scene-linear EXR, and
#          the hub alone (hub.exr). About 3 s a render on an M-series GPU.
# compose  averages the renders into the blur levels of scripts/bake.json,
#          quantizes every frame to one 256-colour palette on the RGB565 grid
#          and writes images/spin_<level>_<frame>.png, images/hub.png,
#          images.json, frames.ts and SpinnerFrame.tsx.
#
# Scene: the model lies flat under an orthographic camera on the spin axis.
# The generated mesh is mirror-symmetric but its lobes differ, so the body is
# rebuilt from the top lobe's 120 degree wedge and two rotated copies; the
# frames then repeat exactly every 120 degrees. The centre bearing (`hub`,
# faces nearer the axis than hub_cut[1]) stays still while the body (faces
# farther than hub_cut[0]) turns, as the bearing of the toy does under a
# finger. The lights stay fixed, so each frame carries the highlights of its
# angle. Python standard library and Blender's numpy only.
import json
import math
import os
import struct
import sys
import zlib

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CFG = json.load(open(os.path.join(APP, "scripts", "bake.json")))
PERIOD = 120.0


def import_model(source):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=source)
    for image in bpy.data.images:
        if image.size[0] > 1024:
            image.scale(1024, 1024)
    out = os.path.join(APP, CFG["model"])
    bpy.ops.export_scene.gltf(filepath=out, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=92)
    print("wrote", out)


# ---------------------------------------------------------------- render


def build_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(APP, CFG["model"]))
    src = [o for o in bpy.context.scene.objects if o.type == "MESH"][0]
    src.rotation_mode = "XYZ"
    src.rotation_euler = (math.radians(-90), 0, 0)  # the face with the balls up
    bpy.context.view_layer.update()
    center = Vector((*CFG["center"], 0))
    src.data.transform(Matrix.Translation(-center) @ src.matrix_world)
    src.matrix_world = Matrix.Identity(4)

    def radius(face):
        c = face.calc_center_median()
        return math.hypot(c.x, c.y)

    def split(name, keep):
        ob = src.copy()
        ob.data = src.data.copy()
        ob.name = name
        bpy.context.scene.collection.objects.link(ob)
        bm = bmesh.new()
        bm.from_mesh(ob.data)
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if not keep(f)], context="FACES")
        return ob, bm

    body_min, hub_max = CFG["hub_cut"]
    hub, bm = split("hub", lambda f: radius(f) < hub_max)
    bm.to_mesh(hub.data)
    bm.free()
    body, bm = split("body", lambda f: radius(f) > body_min)
    # The top lobe's wedge, 30..150 degrees from +X, then two copies.
    for normal in ((-0.5, math.sqrt(3) / 2, 0), (0.5, math.sqrt(3) / 2, 0)):
        geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
        bmesh.ops.bisect_plane(bm, geom=geom, dist=1e-6, plane_co=(0, 0, 0), plane_no=normal, clear_inner=True)
    wedge = bm.verts[:] + bm.edges[:] + bm.faces[:]
    for k in (1, 2):
        copy = bmesh.ops.duplicate(bm, geom=wedge)
        verts = [e for e in copy["geom"] if isinstance(e, bmesh.types.BMVert)]
        bmesh.ops.rotate(bm, verts=verts, cent=(0, 0, 0), matrix=Matrix.Rotation(math.radians(120 * k), 3, "Z"))
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=2e-4)
    bm.to_mesh(body.data)
    bm.free()
    bpy.data.objects.remove(src)
    for ob in (hub, body):
        if ob.data.has_custom_normals:
            bpy.context.view_layer.objects.active = ob
            ob.select_set(True)
            bpy.ops.mesh.customdata_custom_splitnormals_clear()
        for p in ob.data.polygons:
            p.use_smooth = True

    # A clear coat over the darkened base colour for moving highlights, and a
    # weaker normal map (the generated one dents the chrome).
    for mat in {m for ob in (hub, body) for m in ob.data.materials}:
        nt = mat.node_tree
        bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
        bsdf.inputs["Coat Weight"].default_value = CFG["coat"]
        bsdf.inputs["Coat Roughness"].default_value = CFG["coat_roughness"]
        if bsdf.inputs["Base Color"].links:
            link = bsdf.inputs["Base Color"].links[0]
            tint = nt.nodes.new("ShaderNodeMix")
            tint.data_type = "RGBA"
            tint.blend_type = "MULTIPLY"
            tint.inputs["Factor"].default_value = 1.0
            tint.inputs["B"].default_value = (*CFG["base_tint"], 1.0)
            nt.links.new(link.from_socket, tint.inputs["A"])
            nt.links.new(tint.outputs["Result"], bsdf.inputs["Base Color"])
        for n in nt.nodes:
            if n.type == "NORMAL_MAP":
                n.inputs["Strength"].default_value = CFG["normal_strength"]

    sc = bpy.context.scene
    cam_data = bpy.data.cameras.new("camera")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = CFG["ortho"]
    cam = bpy.data.objects.new("camera", cam_data)
    sc.collection.objects.link(cam)
    cam.location = (0, 0, 6)
    sc.camera = cam
    world = bpy.data.worlds.new("world")
    sc.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (*CFG["world"], 1.0)
    for light in CFG["lights"]:
        data = bpy.data.lights.new(light["name"], "AREA")
        data.energy = light["watts"]
        data.color = light["color"]
        data.shape = "RECTANGLE"
        data.size, data.size_y = light["size"]
        ob = bpy.data.objects.new(light["name"], data)
        sc.collection.objects.link(ob)
        ob.location = light["at"]
        ob.rotation_euler = (-Vector(light["at"]).normalized()).to_track_quat("-Z", "Y").to_euler()

    sc.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    try:
        prefs.compute_device_type = "METAL"
        prefs.get_devices()
        for device in prefs.devices:
            device.use = True
        sc.cycles.device = "GPU"
    except TypeError:
        print("no Metal device: rendering on the CPU")
    sc.cycles.samples = CFG["samples"]
    sc.cycles.use_denoising = True
    sc.render.resolution_x = sc.render.resolution_y = CFG["render_size"]
    sc.render.film_transparent = True
    sc.view_settings.view_transform = "Standard"
    sc.render.image_settings.file_format = "OPEN_EXR"
    sc.render.image_settings.color_depth = "16"
    sc.render.image_settings.color_mode = "RGBA"
    return sc, body


def render(out):
    sc, body = build_scene()
    os.makedirs(out, exist_ok=True)
    body.visible_camera = False
    sc.render.filepath = os.path.join(out, "hub.exr")
    bpy.ops.render.render(write_still=True)
    body.visible_camera = True
    count = int(round(PERIOD / CFG["fine_step"]))
    for i in range(count):
        angle = i * CFG["fine_step"]
        body.rotation_euler = (0, 0, math.radians(angle))
        sc.render.filepath = os.path.join(out, "a%06.2f.exr" % angle)
        bpy.ops.render.render(write_still=True)
    print("rendered", count, "angles to", out)


# --------------------------------------------------------------- compose


def load(path):
    image = bpy.data.images.load(path)
    w, h = image.size
    px = np.empty(w * h * 4, dtype=np.float32)
    image.pixels.foreach_get(px)
    bpy.data.images.remove(image)
    return px.reshape(h, w, 4)[::-1]  # top row first, premultiplied linear


def shrink(a, f):
    h, w = a.shape[:2]
    return a.reshape(h // f, f, w // f, f, -1).mean(axis=(1, 3))


def srgb(linear):
    x = np.clip(linear, 0.0, 1.0)
    return np.where(x <= 0.0031308, x * 12.92, 1.055 * np.power(x, 1 / 2.4) - 0.055)


def snap565(c):
    grid = np.array([31.0, 63.0, 31.0])
    return np.round(np.clip(c, 0, 1) * grid) / grid


def kmeans(points, k, rng, iterations=24):
    centres = points[rng.choice(len(points), k, replace=False)].copy()
    for _ in range(iterations):
        nearest = nearest_index(points, centres)
        for j in range(k):
            members = points[nearest == j]
            if len(members):
                centres[j] = members.mean(0)
    return centres


def nearest_index(points, palette):
    out = np.empty(len(points), dtype=np.int32)
    for s in range(0, len(points), 8192):
        out[s:s + 8192] = ((points[s:s + 8192, None, :] - palette[None]) ** 2).sum(-1).argmin(1)
    return out


def write_png(path, image):
    h, w, c = image.shape
    b = (np.clip(image, 0, 1) * 255 + 0.5).astype(np.uint8)
    raw = b"".join(b"\x00" + b[y].tobytes() for y in range(h))

    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data) & 0xFFFFFFFF)

    header = struct.pack(">IIBBBBB", w, h, 8, {3: 2, 4: 6}[c], 0, 0, 0)
    with open(path, "wb") as f:
        f.write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b""))


def compose(renders):
    size, hub_size, step = CFG["frame_size"], CFG["hub_size"], CFG["fine_step"]
    count = int(round(PERIOD / step))
    fine = []
    for i in range(count):
        a = load(os.path.join(renders, "a%06.2f.exr" % (i * step)))
        fine.append(shrink(a, a.shape[0] // size)[..., :3])  # over black
    fine = np.stack(fine)

    # Each frame averages the renders a turn of `blur` degrees centred on
    # its angle covers: a 360 degree shutter at the speed the level serves.
    frames = []
    for level, spec in enumerate(CFG["levels"]):
        for k in range(int(round(PERIOD / spec["step"]))):
            centre = k * spec["step"]
            n = max(1, int(round(spec["blur"] / step)))
            first = centre - spec["blur"] / 2 + step / 2 if spec["blur"] > 0 else centre
            picks = [int(round((first + j * step) / step)) % count for j in range(n)]
            linear = fine[picks].mean(axis=0)
            if spec["size"] != size:
                linear = shrink(linear, size // spec["size"])
            frames.append(("images/spin_%d_%02d.png" % (level, k), srgb(linear)))

    rng = np.random.default_rng(7)
    samples = np.concatenate([img.reshape(-1, 3)[rng.choice(img.shape[0] * img.shape[1], 6000)] for _, img in frames])
    samples = samples[samples.max(axis=1) > 0.02]
    palette = np.unique(snap565(np.vstack([[0, 0, 0], kmeans(samples, 255, rng)])), axis=0)
    print("palette", len(palette))
    os.makedirs(os.path.join(APP, "images"), exist_ok=True)
    for name, img in frames:
        h, w, _ = img.shape
        write_png(os.path.join(APP, name), palette[nearest_index(img.reshape(-1, 3), palette)].reshape(h, w, 3))

    # The hub, cut to a circle just outside the bearing's outer race (its
    # faces end in a jagged ring), with its own palette in premultiplied RGBA
    # so the edge keeps its alpha steps.
    hub = load(os.path.join(renders, "hub.exr"))
    hub = shrink(hub, hub.shape[0] // size)
    o = (size - hub_size) // 2
    hub = hub[o:o + hub_size, o:o + hub_size]
    yy, xx = np.mgrid[0:hub_size, 0:hub_size]
    ring = np.clip(CFG["hub_radius_px"] - np.hypot(xx + 0.5 - hub_size / 2, yy + 0.5 - hub_size / 2) + 0.5, 0, 1)
    hub = hub * ring[..., None]
    alpha = np.clip(hub[..., 3:4], 0, 1)
    colour = srgb(np.where(alpha > 1e-4, hub[..., :3] / np.maximum(alpha, 1e-4), 0))
    premultiplied = np.concatenate([colour * alpha, alpha], -1).reshape(-1, 4)
    seen = premultiplied[premultiplied[:, 3] > 0.004]
    hub_palette = np.vstack([[0, 0, 0, 0], kmeans(seen, 254, rng)])
    straight = np.concatenate(
        [snap565(np.where(hub_palette[:, 3:4] > 1e-4, hub_palette[:, :3] / np.maximum(hub_palette[:, 3:4], 1e-4), 0)), hub_palette[:, 3:4]], 1
    )
    write_png(os.path.join(APP, "images/hub.png"), straight[nearest_index(premultiplied, hub_palette)].reshape(hub_size, hub_size, 4))

    write_sources([name for name, _ in frames])
    print("composed", len(frames), "frames and the hub")


def write_sources(names):
    rows, first = [], 0
    for spec in CFG["levels"]:
        frames = int(round(PERIOD / spec["step"]))
        rows.append((spec["blur"], spec["step"], frames, first))
        first += frames
    join = lambda values: ", ".join(values)
    with open(os.path.join(APP, "frames.ts"), "w") as f:
        f.write("// Generated by scripts/bake.py compose: the baked spinner frames.\n")
        f.write("// Level i holds LEVEL_FRAMES[i] frames, LEVEL_STEP[i] degrees apart, each\n")
        f.write("// averaging LEVEL_BLUR[i] degrees of turn; its first frame is SpinnerFrame\n")
        f.write("// index LEVEL_FIRST[i].\n")
        f.write('import type { f64, i32 } from "@pocketjs/framework/solid/std";\n\n')
        f.write("export const LEVEL_COUNT: i32 = %d;\n" % len(rows))
        f.write("export const LEVEL_BLUR: f64[] = [%s];\n" % join("%.1f" % r[0] for r in rows))
        f.write("export const LEVEL_STEP: f64[] = [%s];\n" % join("%.1f" % r[1] for r in rows))
        f.write("export const LEVEL_FRAMES: i32[] = [%s];\n" % join(str(r[2]) for r in rows))
        f.write("export const LEVEL_FIRST: i32[] = [%s];\n" % join(str(r[3]) for r in rows))

    def pick(lo, hi, depth):
        if hi - lo == 1:
            return '"%s"' % names[lo]
        mid = (lo + hi) // 2
        pad = "  " * (depth + 3)
        return "props.index < %d\n%s? %s\n%s: %s" % (mid, pad, pick(lo, mid, depth + 1), pad, pick(mid, hi, depth + 1))

    with open(os.path.join(APP, "SpinnerFrame.tsx"), "w") as f:
        f.write("// Generated by scripts/bake.py compose. One <Image> whose source is the\n")
        f.write("// baked frame `index` (frames.ts), chosen by a balanced ternary over\n")
        f.write("// string literals: the JS bundle and the AOT build embed every frame.\n")
        f.write('import { Image } from "@pocketjs/framework/solid/components";\n')
        f.write('import type { i32 } from "@pocketjs/framework/solid/std";\n\n')
        f.write("export default function SpinnerFrame(props: { index: i32 }) {\n")
        f.write('  return (\n    <Image\n      class="w-[256] h-[256]"\n      src={\n        %s\n      }\n    />\n  );\n}\n' % pick(0, len(names), 1))
    with open(os.path.join(APP, "images.json"), "w") as f:
        json.dump({name: {"psm": 5} for name in names + ["images/hub.png"]}, f, indent=2)
        f.write("\n")


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    if len(args) != 2 or args[0] not in ("import", "render", "compose"):
        raise SystemExit("usage: blender -b --factory-startup -P bake.py -- import <meshy.glb> | render <dir> | compose <dir>")
    {"import": import_model, "render": render, "compose": compose}[args[0]](os.path.abspath(args[1]))
