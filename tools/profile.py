#!/usr/bin/env python3
"""Host side of the frame profiler (CONFIG_M5_POCKET_APP_PROFILE).

Run with the ESP-IDF Python environment (pyserial, the target's addr2line):

  profile.py run PORT LOG [--reset] STEP...
      Capture the device log into LOG and run console steps:
        "5s"      wait 5 seconds
        "@name"   start a section (a marker line "### name" in the log)
        "shot"    screenshot into LOG's directory as <section>.png
                  (<section>-2.png on a repeat); "shot NAME" or "shot"
                  followed by a step ending in .png names the file
        other     one console line, see platforms/esp-idf/m5_pocket_app/
                  src/profile_tools.c (t, u, p, w, k, r, i, s, c)
  profile.py shot PORT OUT.png
      Send "s", check the framed dump (byte count, CRC-32) and write a PNG.
  profile.py table LOG [--slow]
      Average and peak stage times per section, in milliseconds.
  profile.py symbols LOG ELF [--capture K] [--top N] [--stage NAME]...
      Resolve a program counter capture ("c <ms>") against the firmware ELF.
  profile.py selftest
      Decode synthetic screenshot dumps; needs only the standard library.
"""
import base64
import binascii
import os
import queue
import re
import struct
import subprocess
import sys
import tempfile
import threading
import time
import zlib
from collections import Counter, OrderedDict, defaultdict, namedtuple

STAGES = ["pre", "input", "bridge", "translate", "appin", "model", "view", "reqs",
          "draw", "damage", "raster", "flush", "wait", "post"]


# ------------------------------- screenshot --------------------------------
#
# The firmware answers "s" with
#   m5_prof: S begin <width> <height> <format> <bytes>
#   <base64 of the bytes, 76 characters per line>
#   m5_prof: S end <CRC-32 of the bytes, 8 hex digits>
# or "m5_prof: S error <reason>". rgb565le: RGB565 (red in bits 15-11, blue
# in bits 4-0) with the low byte first, rows without padding.

SHOT_BEGIN = re.compile(r"m5_prof: S begin (\d+) (\d+) (\S+) (\d+)\s*$")
SHOT_END = re.compile(r"m5_prof: S end ([0-9a-fA-F]{8})\s*$")
SHOT_ERROR = re.compile(r"m5_prof: S error (.*?)\s*$")
BASE64_LINE = re.compile(r"[A-Za-z0-9+/]+={0,2}")
PIXEL_ORDERS = {"rgb565le": "<", "rgb565be": ">"}
SHOT_TIMEOUT = 30.0

Frame = namedtuple("Frame", "width height format data")


class ShotError(Exception):
    pass


class ShotReader:
    """Collects screenshot blocks from device lines.

    feed() takes one line without its line ending and returns (consumed,
    result). consumed is True for a base64 line of a block. result is a Frame
    when a block ends and checks out, a ShotError when it does not or when the
    device reports an error, else None. A line from another task inside a
    block (anything that is not a base64 line) is skipped; the byte count and
    the CRC-32 catch a line it damaged."""

    def __init__(self):
        self.header = None
        self.parts = []

    def feed(self, line):
        line = line.rstrip("\r\n")
        begin = SHOT_BEGIN.search(line)
        if begin:
            # A new block replaces an unfinished one (a reset mid-dump).
            self.header = (int(begin[1]), int(begin[2]), begin[3], int(begin[4]))
            self.parts = []
            return False, None
        if self.header is None:
            error = SHOT_ERROR.search(line)
            return False, (ShotError(error[1]) if error else None)
        end = SHOT_END.search(line)
        if end:
            header, parts = self.header, self.parts
            self.header, self.parts = None, []
            try:
                return False, decode_block(header, parts, int(end[1], 16))
            except ShotError as error:
                return False, error
        if len(line) <= 76 and len(line) % 4 == 0 and BASE64_LINE.fullmatch(line):
            self.parts.append(line)
            return True, None
        return False, None


def decode_block(header, parts, crc):
    width, height, pixel_format, count = header
    if pixel_format not in PIXEL_ORDERS:
        raise ShotError(f"unknown pixel format {pixel_format}")
    if count != width * height * 2:
        raise ShotError(f"{count} bytes for {width}x{height} {pixel_format}")
    try:
        data = base64.b64decode("".join(parts), validate=True)
    except binascii.Error as error:
        raise ShotError(f"base64: {error}") from None
    if len(data) != count:
        raise ShotError(f"{len(data)} bytes received, {count} announced")
    if zlib.crc32(data) != crc:
        raise ShotError(f"CRC-32 {zlib.crc32(data):08x}, device sent {crc:08x}")
    return Frame(width, height, pixel_format, data)


_RGB888 = []


def rgb888_rows(frame):
    """The frame as rows of 8-bit R, G, B; each channel's top bits repeat
    into its low bits (31 -> 255, 63 -> 255)."""
    if not _RGB888:
        for value in range(65536):
            r, g, b = value >> 11, (value >> 5) & 63, value & 31
            _RGB888.append(bytes(((r << 3) | (r >> 2), (g << 2) | (g >> 4), (b << 3) | (b >> 2))))
    width = frame.width
    values = struct.unpack(f"{PIXEL_ORDERS[frame.format]}{width * frame.height}H", frame.data)
    return [b"".join(map(_RGB888.__getitem__, values[y * width:(y + 1) * width]))
            for y in range(frame.height)]


def png_chunk(tag, data):
    return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data))


def write_png(path, frame):
    rows = rgb888_rows(frame)
    raw = b"".join(b"\0" + row for row in rows)  # filter 0 on every row
    with open(path, "wb") as png:
        png.write(b"\x89PNG\r\n\x1a\n")
        png.write(png_chunk(b"IHDR", struct.pack(">IIBBBBB", frame.width, frame.height, 8, 2, 0, 0, 0)))
        png.write(png_chunk(b"IDAT", zlib.compress(raw, 6)))
        png.write(png_chunk(b"IEND", b""))


def read_png(path):
    """(width, height, rows) of an 8-bit RGB PNG as write_png writes it."""
    data = open(path, "rb").read()
    assert data[:8] == b"\x89PNG\r\n\x1a\n", "PNG signature"
    at, idat, header = 8, b"", None
    while at < len(data):
        length, tag = struct.unpack(">I4s", data[at:at + 8])
        body = data[at + 8:at + 8 + length]
        assert struct.unpack(">I", data[at + 8 + length:at + 12 + length])[0] == zlib.crc32(tag + body), tag
        if tag == b"IHDR":
            header = struct.unpack(">IIBBBBB", body)
        elif tag == b"IDAT":
            idat += body
        at += 12 + length
    width, height, depth, color = header[:4]
    assert (depth, color) == (8, 2), "8-bit RGB"
    raw = zlib.decompress(idat)
    stride = 1 + width * 3
    rows = []
    for y in range(height):
        assert raw[y * stride] == 0, "filter 0"
        rows.append(raw[y * stride + 1:(y + 1) * stride])
    return width, height, rows


def shot_path(directory, name, section, used):
    """The PNG of a run step: NAME, or the section name made a file name;
    a repeated section name gets -2, -3, ..."""
    if not name:
        base = re.sub(r"[^\w.-]+", "_", section).strip("_.") or "shot"
        used[base] += 1
        name = base if used[base] == 1 else f"{base}-{used[base]}"
    if not name.endswith(".png"):
        name += ".png"
    return os.path.join(directory, name)


def describe(frame, path):
    return f"{path} {frame.width}x{frame.height} {frame.format} {len(frame.data)} bytes, CRC-32 ok"


# ---------------------------------- run ------------------------------------

def open_port(port, reset):
    import serial

    # USB Serial/JTAG resets the chip while RTS is set and DTR is clear. The
    # OS sets both when the port opens and pyserial then applies DTR before
    # RTS: keep DTR set until RTS is clear.
    ser = serial.Serial()
    ser.port = port
    ser.baudrate = 115200
    ser.timeout = 0.05
    ser.dtr = True
    ser.rts = False
    ser.open()
    ser.dtr = False
    if reset:
        ser.rts = True
        time.sleep(0.2)
        ser.rts = False
    return ser


def run(port, out, steps):
    reset = "--reset" in steps
    steps = [s for s in steps if s != "--reset"]
    ser = open_port(port, reset)

    lock = threading.Lock()
    log = open(out, "w", buffering=1)
    start = time.time()
    stop = threading.Event()
    shots = queue.Queue()

    def stamp():
        return f"{time.time() - start:8.3f} "

    def reader():
        pending = b""
        blocks = ShotReader()
        while not stop.is_set():
            try:
                data = ser.read(65536)
            except Exception as error:  # the port went away: reset or crash
                with lock:
                    log.write(stamp() + f"### serial error {error}\n")
                time.sleep(0.5)
                continue
            if not data:
                continue
            pending += data
            *lines, pending = pending.split(b"\n")
            with lock:
                for line in lines:
                    text = line.decode("utf-8", "replace").rstrip("\r")
                    # The base64 lines of a screenshot stay out of the log.
                    consumed, result = blocks.feed(text)
                    if result is not None:
                        shots.put(result)
                    if not consumed:
                        log.write(stamp() + text + "\n")

    def shot(path):
        while not shots.empty():  # a block nobody asked for
            shots.get_nowait()
        with lock:
            log.write(stamp() + "### > s\n")
        ser.write(b"s\n")
        ser.flush()
        try:
            result = shots.get(timeout=SHOT_TIMEOUT)
        except queue.Empty:
            result = ShotError(f"no screenshot within {SHOT_TIMEOUT:.0f} s")
        if isinstance(result, Frame):
            write_png(path, result)
            text = "shot: " + describe(result, path)
        else:
            text = f"shot: {path} failed: {result}"
        with lock:
            log.write(stamp() + text + "\n")
        print(text, file=sys.stderr)

    thread = threading.Thread(target=reader, daemon=True)
    thread.start()
    directory = os.path.dirname(os.path.abspath(out))
    section, used = "start", Counter()
    i = 0
    while i < len(steps):
        step = steps[i]
        i += 1
        if re.fullmatch(r"\d+(\.\d+)?s", step):
            time.sleep(float(step[:-1]))
        elif step.startswith("@"):
            section = step[1:]
            with lock:
                log.write(stamp() + "### " + section + "\n")
        elif step == "shot" or step.startswith("shot "):
            name = step[5:].strip()
            if not name and i < len(steps) and steps[i].endswith(".png"):
                name = steps[i]
                i += 1
            shot(shot_path(directory, name, section, used))
        else:
            with lock:
                log.write(stamp() + "### > " + step + "\n")
            ser.write((step + "\n").encode())
            ser.flush()
    stop.set()
    thread.join(1)
    # Leave the lines as they are: clearing them in the other order resets.
    ser.close()
    log.close()


def shot_command(port, out):
    ser = open_port(port, False)
    blocks = ShotReader()
    try:
        ser.write(b"s\n")
        ser.flush()
        deadline = time.time() + SHOT_TIMEOUT
        pending = b""
        while time.time() < deadline:
            data = ser.read(65536)
            if not data:
                continue
            pending += data
            *lines, pending = pending.split(b"\n")
            for line in lines:
                _, result = blocks.feed(line.decode("utf-8", "replace"))
                if isinstance(result, ShotError):
                    sys.exit(f"shot: {result}")
                if result is not None:
                    write_png(out, result)
                    print("shot: " + describe(result, out))
                    return
        sys.exit(f"shot: no screenshot within {SHOT_TIMEOUT:.0f} s")
    finally:
        # Leave the lines as they are: clearing them in the other order resets.
        ser.close()


# --------------------------------- table -----------------------------------

def fields(text):
    return dict(re.findall(r"(\w+)=([\d./]+)", text))


def sections_of(path):
    sections, slow, notes = OrderedDict(), [], defaultdict(list)
    name = "start"
    need = ["fps", "frames", "skipped", "slow", "tick", "hook", "rows", "strips",
            "allocs", "largeB"] + STAGES
    for line in open(path, errors="replace"):
        marker = re.match(r"\s*[\d.]+ ### (?!>)(.*)", line)
        if marker:
            name = marker.group(1).strip()
        elif "m5_prof: P " in line:
            row = fields(line.split("m5_prof: P ", 1)[1])
            # A line cut by a reset or mixed with a dump is dropped.
            if all(k in row for k in need) and all("/" in row[k] for k in ["tick", "hook"] + STAGES):
                sections.setdefault(name, []).append(row)
        elif "m5_prof: S frame=" in line:
            # "S begin/end/error" frame a screenshot, not a slow frame.
            slow.append((name, line.split("m5_prof: S ", 1)[1].strip()))
        elif "m5_prof: N " in line:
            notes[name].append(line.split("m5_prof: N ", 1)[1].strip())
    return sections, slow, notes


def table(path, show_slow):
    sections, slow, notes = sections_of(path)

    def average(rows, key):
        total = frames = peak = 0
        for row in rows:
            n = int(row["frames"])
            mean, _, top = row[key].partition("/")
            total += float(mean) * n
            frames += n
            peak = max(peak, int(top or 0))
        return (total / frames if frames else 0), peak

    columns = ["fps", "tick", "hook"] + STAGES + ["rows/f", "allocs/f", "largeB/f"]
    print(f"{'section':26s} " + " ".join(f"{c:>8s}" for c in columns))
    for name, rows in sections.items():
        frames = sum(int(r["frames"]) for r in rows)
        if not frames:
            continue
        span = sum(int(r["frames"]) / float(r["fps"]) for r in rows if float(r["fps"]) > 0)
        cells = [f"{frames / span:8.1f}" if span else f"{'-':>8s}"]
        peaks = [f"{'':>8s}"]
        for key in ["tick", "hook"] + STAGES:
            mean, peak = average(rows, key)
            cells.append(f"{mean / 1000:8.2f}")
            peaks.append(f"{peak / 1000:8.2f}")
        for key in ["rows", "allocs", "largeB"]:
            cells.append(f"{sum(int(r[key]) for r in rows) / frames:8.1f}")
        skipped = sum(int(r["skipped"]) for r in rows)
        slow_frames = sum(int(r["slow"]) for r in rows)
        failed = sum(1 for n in notes.get(name, []) if n.startswith("flush "))
        print(f"{name[:26]:26s} " + " ".join(cells))
        print(f"{'  peak':26s} " + " ".join(peaks)
              + f"  frames={frames} skipped={skipped} slow={slow_frames} flush_failed={failed}")
    if show_slow:
        print()
        for name, text in slow:
            print(f"[{name}] {text}")


# -------------------------------- symbols ----------------------------------

def symbols(path, elf, which, top, only):
    names = STAGES + ["outside"]
    captures, current, header = [], None, None
    for line in open(path, errors="replace"):
        if "m5_prof: C begin" in line:
            current, header = [], line.split("m5_prof: C begin", 1)[1].strip()
        elif "m5_prof: C end" in line and current is not None:
            captures.append((header, current))
            current = None
        elif current is not None:
            m = re.search(r"Z (\d+) ([0-9a-f]{8}) ([0-9a-f]{8}) (\d+)\s*$", line)
            if m:
                current.append((int(m.group(1)), m.group(2), m.group(3), int(m.group(4))))
    if not captures:
        sys.exit("no capture in the log")
    header, rows = captures[which]
    index = which if which >= 0 else len(captures) + which
    print(f"capture {index} of {len(captures)}: {header}")

    tool = "riscv32-esp-elf-addr2line"
    machine = subprocess.run(["file", "-b", elf], capture_output=True, text=True).stdout
    if "Tensilica" in machine or "Xtensa" in machine:
        tool = "xtensa-esp32s3-elf-addr2line"
    addresses = sorted({pc for _, pc, _, _ in rows} | {ra for _, _, ra, _ in rows})
    out = subprocess.run([tool, "-f", "-C", "-e", elf] + ["0x" + a for a in addresses],
                         capture_output=True, text=True, check=True).stdout.splitlines()
    function = {a: out[2 * i] for i, a in enumerate(addresses)}

    def short(name):
        name = re.sub(r"::h[0-9a-f]{16}$", "", name)
        return name if len(name) <= 110 else name[:50] + " ... " + name[-55:]

    total = sum(n for _, _, _, n in rows)
    by_stage = Counter()
    functions = defaultdict(Counter)
    callers = defaultdict(Counter)
    for stage, pc, ra, n in rows:
        by_stage[stage] += n
        functions[stage][function[pc]] += n
        callers[(stage, function[pc])][function[ra]] += n
    print(f"samples on the app task: {total}")
    for stage, n in by_stage.most_common():
        print(f"\n== {names[stage]}: {n} samples, {100 * n / total:.1f}% ==")
        if only and names[stage] not in only:
            continue
        for name, count in functions[stage].most_common(top):
            if count * 200 < n:
                break
            via = "; ".join(f"{short(c)} {k}" for c, k in callers[(stage, name)].most_common(2))
            print(f"  {100 * count / n:5.1f}% {count:6d}  {short(name)}\n{'':18s}<- {via}")


# -------------------------------- selftest ---------------------------------

def device_lines(width, height, pixel_format, data, crc=None):
    """A screenshot block as profile_tools.c writes it: 57 bytes (76 base64
    characters) per line, CRLF line endings of the USB Serial/JTAG VFS."""
    lines = [f"m5_prof: S begin {width} {height} {pixel_format} {len(data)}"]
    lines += [base64.b64encode(data[at:at + 57]).decode() for at in range(0, len(data), 57)]
    lines.append(f"m5_prof: S end {zlib.crc32(data) if crc is None else crc:08x}")
    return [line + "\r" for line in lines]


def gradient(width, height):
    """RGB565 values: red rises to the right, green downwards, blue along the
    diagonal; the first four pixels of row 0 are red, green, blue, 0x1234."""
    values = []
    for y in range(height):
        for x in range(width):
            r = x * 31 // (width - 1)
            g = y * 63 // (height - 1)
            b = (x + y) * 31 // (width + height - 2)
            values.append(r << 11 | g << 5 | b)
    values[:4] = [0xF800, 0x07E0, 0x001F, 0x1234]
    return values


def read_block(lines):
    reader, results, consumed = ShotReader(), [], 0
    for line in lines:
        taken, result = reader.feed(line)
        consumed += taken
        if result is not None:
            results.append(result)
    return results, consumed


def selftest():
    failures = []

    def check(name, condition, detail=""):
        print(f"{'ok  ' if condition else 'FAIL'} {name}" + (f": {detail}" if detail and not condition else ""))
        if not condition:
            failures.append(name)

    def pixel(rows, x, y):
        return tuple(rows[y][x * 3:x * 3 + 3])

    width, height = 466, 466
    values = gradient(width, height)
    directory = tempfile.mkdtemp(prefix="profile-selftest-")
    for pixel_format, order in PIXEL_ORDERS.items():
        data = struct.pack(f"{order}{len(values)}H", *values)
        lines = device_lines(width, height, pixel_format, data)
        # A log line of another task in the middle of the block.
        lines.insert(len(lines) // 2, "I (12345) m5_prof: P fps=60.0 frames=60\r")
        results, consumed = read_block(lines)
        check(f"{pixel_format}: one frame", len(results) == 1 and isinstance(results[0], Frame), results)
        if not results or not isinstance(results[0], Frame):
            continue
        frame = results[0]
        check(f"{pixel_format}: {len(data)} bytes in {consumed} lines of at most 76 characters",
              frame.data == data and consumed == (len(data) + 56) // 57
              and all(len(line.rstrip("\r")) <= 76 for line in lines))
        check(f"{pixel_format}: first byte", data[0] == (0x00 if order == "<" else 0xF8), hex(data[0]))
        rows = rgb888_rows(frame)
        expected = {
            (0, 0): (255, 0, 0), (1, 0): (0, 255, 0), (2, 0): (0, 0, 255),
            (3, 0): (16, 69, 165),  # 0x1234: r 2, g 17, b 20
            (width - 1, 1): (255, 0, 123), (0, height - 1): (0, 255, 123),  # b 15
            (width - 1, height - 1): (255, 255, 255),
        }
        for (x, y), rgb in expected.items():
            check(f"{pixel_format}: pixel ({x}, {y}) = {rgb}", pixel(rows, x, y) == rgb, pixel(rows, x, y))
        path = os.path.join(directory, f"{pixel_format}.png")
        write_png(path, frame)
        check(f"{pixel_format}: PNG reads back", read_png(path) == (width, height, rows))
        # The same bytes under the other byte order are other colours.
        other = "rgb565be" if pixel_format == "rgb565le" else "rgb565le"
        swapped = rgb888_rows(Frame(width, height, other, data))
        check(f"{pixel_format}: byte order matters", pixel(swapped, 0, 0) != (255, 0, 0), pixel(swapped, 0, 0))

    data = struct.pack(f"<{len(values)}H", *values)
    good = device_lines(width, height, "rgb565le", data)
    flipped = list(good)
    flipped[100] = ("B" if flipped[100][0] != "B" else "C") + flipped[100][1:]
    dropped = good[:100] + good[101:]
    cases = {
        "a changed character fails the CRC-32": flipped,
        "a lost line fails the byte count": dropped,
        "a wrong CRC-32 fails": device_lines(width, height, "rgb565le", data, crc=zlib.crc32(data) ^ 1),
        "an unknown pixel format fails": device_lines(width, height, "rgb888", data),
        "a device error is reported": ["I (1) x: y\r", "m5_prof: S error no whole frame presented\r"],
    }
    for name, lines in cases.items():
        results, _ = read_block(lines)
        check(name, len(results) == 1 and isinstance(results[0], ShotError), results)

    used = Counter()
    names = [shot_path("/logs", "", "idle spin", used), shot_path("/logs", "", "idle spin", used),
             shot_path("/logs", "tilt.png", "x", used), shot_path("/logs", "tilt", "x", used)]
    check("shot file names", names == ["/logs/idle_spin.png", "/logs/idle_spin-2.png",
                                       "/logs/tilt.png", "/logs/tilt.png"], names)

    log = os.path.join(directory, "run.log")
    with open(log, "w") as out:
        out.write("   1.000 ### idle\n")
        out.write("   2.000 m5_prof: S begin 466 466 rgb565le 434312\n")
        out.write("   3.000 m5_prof: S end 01234567\n")
        out.write("   3.100 I (3100) m5_prof: S frame=12 tick=120000\n")
    _, slow, _ = sections_of(log)
    check("table counts slow frames, not screenshot lines", slow == [("idle", "frame=12 tick=120000")], slow)

    print(f"selftest: {'FAILED ' + str(len(failures)) if failures else 'all checks passed'} ({directory})")
    return not failures


def option(args, name, default):
    if name in args:
        i = args.index(name)
        value = args[i + 1]
        del args[i:i + 2]
        return value
    return default


def main():
    args = sys.argv[1:]
    if len(args) >= 3 and args[0] == "run":
        run(args[1], args[2], args[3:])
    elif len(args) == 3 and args[0] == "shot":
        shot_command(args[1], args[2])
    elif args == ["selftest"]:
        sys.exit(0 if selftest() else 1)
    elif len(args) >= 2 and args[0] == "table":
        table(args[1], "--slow" in args)
    elif len(args) >= 3 and args[0] == "symbols":
        rest = args[3:]
        only = []
        while "--stage" in rest:
            only.append(option(rest, "--stage", ""))
        symbols(args[1], args[2], int(option(rest, "--capture", "-1")),
                int(option(rest, "--top", "12")), only)
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main()
