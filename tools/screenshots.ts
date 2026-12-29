// Renders the README screenshots (docs/images/) in PocketJS's deterministic
// simulator: each application's JS-mode bundle runs in the wasm core at its
// board's logical viewport and raster density, a scripted tour drives it,
// and the tool writes one PNG per stop. The images show layout and artwork as
// the simulator draws them; they are not photographs of a device.
//
//   bun tools/screenshots.ts [tab5|stopwatch|sticks3|atoms3|corep4x|papermono]...
//
// Needs the wasm core third_party/pocketjs/platforms/web/pocketjs.wasm
// (`bun tools/wasm.ts` inside the submodule). Bundles are compiled with
// tools/pocket into .pocket-build/screenshots/<app>/.
//
// Without a board the applications simulate their device values (clock,
// battery, scan results). A stand-in for the C host's `globalThis.pocketDevice`
// (@pocketjs/targets/bridge) delivers the key levels
// and sensor values a tour sets, by the device.ts field names; it never
// publishes `uptimeMs`, so each app keeps its own clock.
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { encodePng, type Picture } from "../apps/tab5-factory/tools/png.ts";
import type { BundleWorld, SimContact } from "../third_party/pocketjs/programs/sim/sim.ts";

const root = resolve(import.meta.dir, "..");
const wasm = join(root, "third_party/pocketjs/platforms/web/pocketjs.wasm");
const images = join(root, "docs/images");

// Every bundle is stepped 30 core ticks per second. That is the tickHz of
// three applications; the StopWatch application (tickHz 60) advances its
// clock by 33.333 ms per frame without a board, so its tour counts 30 Hz
// frames as well. The CoreP4X application (tickHz 60) counts its durations
// in frames, so its tour waits in 60 Hz frames. sim.ts reads the tick rate
// when it is first imported.
(globalThis as { __POCKET_TICK_HZ__?: number }).__POCKET_TICK_HZ__ = 30;
const { bootBundle } = await import("../third_party/pocketjs/programs/sim/sim.ts");

// contracts/spec/spec.ts BTN.
const BTN = { LTRIGGER: 0x0100, RTRIGGER: 0x0200, CIRCLE: 0x2000, CROSS: 0x4000 } as const;

/** Board → app values waiting for the next frame's pocketDevice.sync. */
const numbers = new Map<string, number>();
const arrays = new Map<string, number[]>();
const texts = new Map<string, string>();
(globalThis as Record<string, unknown>).pocketDevice = {
  mode: "js",
  sync(
    number: (name: string, value: number) => void,
    text: (name: string, value: string) => void,
    array: (name: string, values: number[]) => void,
  ): number {
    const calls = numbers.size + arrays.size + texts.size;
    for (const [name, value] of numbers) number(name, value);
    for (const [name, values] of arrays) array(name, values);
    for (const [name, value] of texts) text(name, value);
    numbers.clear();
    arrays.clear();
    texts.clear();
    return calls;
  },
  request: () => true,
  textures: () => 0,
};

interface Tour {
  app: string;
  viewport: { width: number; height: number; rasterDensity: number };
  /** Nearest-neighbour enlargement of the written pictures. */
  scale: number;
  /** Transparent outside the inscribed circle (round panel). */
  round: boolean;
  run(t: Driver): void;
}

interface Driver {
  /** Steps frames with the given buttons held and contacts down. */
  run(frames: number, buttons?: number, touches?: SimContact[]): void;
  /** A one-frame contact at a logical position, then two frames at rest. */
  tap(x: number, y: number): void;
  /** Holds a button mask for `frames` frames, then one frame at rest. */
  press(buttons: number, frames?: number): void;
  /** Sets a device.ts field for the next frame. */
  set(name: string, value: number | number[] | string): void;
  /** Writes docs/images/<board>-<name>.png. */
  shot(name: string): void;
}

function compile(app: string): string {
  const out = join(root, ".pocket-build/screenshots", app);
  mkdirSync(out, { recursive: true });
  const config = join(root, "apps", app, "pocket.host.config.ts");
  const result = Bun.spawnSync([join(root, "tools/pocket"), "compile", "--config", config, "--outdir", out, "--output", join(out, "app.pkb")], {
    stdout: "ignore",
    stderr: "inherit",
  });
  if (!result.success) throw new Error(`pocket compile failed for ${app}`);
  return out;
}

function enlarge(picture: Picture, scale: number, round: boolean): Picture {
  const width = picture.width * scale;
  const height = picture.height * scale;
  const rgba = new Uint8Array(width * height * 4);
  const cx = width / 2;
  const cy = height / 2;
  const radius = Math.min(width, height) / 2;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const from = ((Math.floor(y / scale) * picture.width) + Math.floor(x / scale)) * 4;
      const to = (y * width + x) * 4;
      rgba.set(picture.rgba.subarray(from, from + 4), to);
      if (round) {
        // Anti-aliased edge: coverage of the pixel centre within one pixel of the rim.
        const distance = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
        rgba[to + 3] = Math.round(255 * Math.min(1, Math.max(0, radius - distance + 0.5)));
      } else {
        rgba[to + 3] = 255;
      }
    }
  }
  return { width, height, rgba };
}

async function render(board: string, tour: Tour): Promise<void> {
  const out = compile(tour.app);
  const world: BundleWorld = await bootBundle({
    js: join(out, `${tour.app}.js`),
    pak: join(out, `${tour.app}.pak`),
    hz: 30,
    wasm,
    viewport: tour.viewport,
  });
  const step = (buttons: number, touches?: SimContact[]): void => {
    if (!world.step({ buttons, touches })) throw new Error(world.failure?.stack ?? `${tour.app}: guest failed`);
  };
  const driver: Driver = {
    run(frames, buttons = 0, touches) {
      for (let i = 0; i < frames; i++) step(buttons, touches);
    },
    tap(x, y) {
      step(0, [{ x, y }]);
      driver.run(2);
    },
    press(buttons, frames = 1) {
      driver.run(frames, buttons);
      driver.run(1);
    },
    set(name, value) {
      if (Array.isArray(value)) arrays.set(name, value);
      else if (typeof value === "string") texts.set(name, value);
      else numbers.set(name, value);
    },
    shot(name) {
      const file = join(images, `${board}-${name}.png`);
      writeFileSync(file, encodePng(enlarge(world.pixels(), tour.scale, tour.round)));
      console.log(`docs/images/${board}-${name}.png`);
    },
  };
  tour.run(driver);
  numbers.clear();
  arrays.clear();
  texts.clear();
}

const tours: Record<string, Tour> = {
  tab5: {
    app: "tab5-factory",
    viewport: { width: 640, height: 360, rasterDensity: 2 },
    scale: 1,
    round: false,
    run(t) {
      // Factory coordinates are the 1280x720 raster; the viewport is half that.
      const tap = (x: number, y: number) => t.tap(x / 2, y / 2);
      const panel = (name: string, x: number, y: number) => {
        tap(x, y);
        t.run(30);
        t.shot(name);
        tap(20, 700);
        t.run(30);
      };
      t.run(106);
      t.shot("launcher");
      panel("rtc", 1062, 132);
      panel("i2c-scan", 135, 589);
      tap(1053, 245);
      t.run(30);
      t.shot("gpio");
    },
  },
  stopwatch: {
    app: "stopwatch-factory",
    viewport: { width: 466, height: 466, rasterDensity: 1 },
    scale: 1,
    round: true,
    run(t) {
      // Launcher order: FluidBox, AlarmClock, WatchFace, Stopwatch, Badge,
      // IMU, Audio.FFT, LuckyWheel, Settings.
      const next = () => {
        t.tap(433, 233);
        t.run(20);
      };
      const open = () => {
        t.tap(233, 218);
        t.run(30);
      };
      const home = () => {
        t.set("keyA", 1);
        t.set("keyB", 1);
        t.run(20);
        t.set("keyA", 0);
        t.set("keyB", 0);
        t.run(30);
      };
      t.run(40);
      next();
      next();
      t.shot("launcher");
      open();
      t.run(30);
      t.shot("watch-classic");
      t.press(BTN.RTRIGGER);
      t.run(60);
      t.shot("watch-flow");
      t.press(BTN.RTRIGGER);
      t.run(60);
      t.shot("watch-big");
      home();
      next();
      open();
      // KEYB starts the stopwatch, KEYA records a lap.
      t.press(BTN.RTRIGGER);
      t.run(95);
      t.press(BTN.LTRIGGER);
      t.run(110);
      t.press(BTN.LTRIGGER);
      t.run(40);
      t.shot("stopwatch");
      home();
      for (let i = 0; i < 4; i++) next();
      open();
      // Drag the option roller up by four rows, then OK. The rollers read
      // the pointer fields the C host publishes from the touch contact.
      for (let i = 0; i <= 12; i++) {
        t.set("pointerDown", 1);
        t.set("pointerX", 233);
        t.set("pointerY", 300 - i * 12);
        t.run(1);
      }
      t.set("pointerDown", 0);
      t.run(30);
      t.tap(233, 420);
      t.run(30);
      t.tap(233, 233);
      t.run(45);
      t.shot("wheel");
    },
  },
  sticks3: {
    app: "sticks3-demos",
    viewport: { width: 135, height: 240, rasterDensity: 1 },
    scale: 2,
    round: false,
    run(t) {
      // Home cards: Marble Maze, Dice, Reaction, Snake, Spirit Level, Sound
      // Meter, Metronome. Side key: next card; front key: open; front held
      // 700 ms: home.
      const key = (name: "keyFront" | "keySide", frames = 2) => {
        t.set(name, 1);
        t.run(frames);
        t.set(name, 0);
        t.run(2);
      };
      const home = () => {
        key("keyFront", 26);
        t.run(20);
      };
      const card = () => {
        key("keySide");
        t.run(20);
      };
      t.set("accelZ", 1);
      t.run(30);
      t.shot("home");
      key("keyFront");
      t.set("accelX", -0.25);
      t.set("accelY", -0.2);
      t.run(70);
      t.shot("maze");
      t.set("accelX", 0);
      t.set("accelY", 0);
      home();
      card();
      key("keyFront");
      t.run(80);
      key("keyFront");
      t.run(80);
      t.shot("dice");
      home();
      card();
      card();
      key("keyFront");
      t.run(70);
      key("keyFront");
      t.run(40);
      t.shot("snake");
      home();
      card();
      key("keyFront");
      t.set("accelX", 0.06);
      t.set("accelY", -0.04);
      t.set("accelZ", 0.99);
      t.run(70);
      t.shot("level");
      home();
      card();
      key("keyFront");
      for (let i = 0; i < 120; i++) {
        const level = -46 + 10 * Math.sin(i / 4);
        t.set("micOn", 1);
        t.set("micDb", level);
        t.set("micPeakDb", level + 6);
        t.run(1);
      }
      t.shot("sound");
      home();
      card();
      key("keyFront");
      t.run(70);
      key("keyFront");
      t.run(20);
      t.shot("metronome");
    },
  },
  atoms3: {
    app: "atoms3-factory",
    viewport: { width: 128, height: 128, rasterDensity: 1 },
    scale: 2,
    round: false,
    run(t) {
      // One button: a click (BTN.CIRCLE) shows the next function, a hold
      // (BTN.CROSS) enters or leaves it. Menu order: Wi-Fi, I2C, UART, PWM,
      // ADC, IR, IMU.
      const click = () => {
        t.press(BTN.CIRCLE);
        t.run(10);
      };
      const hold = () => {
        t.press(BTN.CROSS);
        t.run(10);
      };
      const visit = (name: string, frames: number) => {
        hold();
        t.run(frames);
        t.shot(name);
        hold();
        click();
      };
      t.run(90);
      t.shot("menu");
      visit("wifi", 150);
      visit("i2c", 60);
      visit("uart", 30);
      visit("pwm", 30);
      click();
      click();
      visit("imu", 60);
    },
  },
  corep4x: {
    app: "corep4x-factory",
    viewport: { width: 480, height: 480, rasterDensity: 1 },
    scale: 1,
    round: false,
    run(t) {
      // The screens follow the board's pointerX/pointerY/pointerDown
      // values (the swipes); the hotspots and buttons take the contacts.
      const touch = (x: number, y: number) => {
        t.set("pointerX", Math.round(x));
        t.set("pointerY", Math.round(y));
        t.set("pointerDown", 1);
        t.run(1, 0, [{ x, y }]);
      };
      const release = () => {
        t.set("pointerDown", 0);
        t.run(1);
      };
      const tap = (x: number, y: number) => {
        touch(x, y);
        touch(x, y);
        release();
      };
      const swipe = (x0: number, x1: number) => {
        for (let i = 0; i <= 6; i++) touch(x0 + ((x1 - x0) * i) / 6, 240);
        release();
        t.run(40);
      };
      // A function window from its hotspot; Exit closes it.
      const visit = (name: string, x: number, y: number) => {
        tap(x, y);
        t.run(30);
        t.shot(name);
        tap(426, 28);
        t.run(30);
      };
      t.run(10);
      t.shot("startup");
      swipe(240, 400);
      t.shot("info");
      swipe(400, 240);
      swipe(400, 100);
      t.shot("function");
      visit("power", 65, 110);
      visit("timer", 410, 245);
      visit("music", 410, 380);
      visit("ir", 295, 380);
    },
  },
  papermono: {
    app: "papermono-factory",
    viewport: { width: 480, height: 800, rasterDensity: 1 },
    scale: 1,
    round: false,
    run(t) {
      // The pages in order; KEY2 turns to the next one. Every page reads the
      // board's pointer fields.
      const touch = (x: number, y: number, frames = 1) => {
        t.set("pointerX", Math.round(x));
        t.set("pointerY", Math.round(y));
        t.set("pointerDown", 1);
        t.run(frames);
      };
      const release = (frames = 2) => {
        t.set("pointerDown", 0);
        t.run(frames);
      };
      const tap = (x: number, y: number) => {
        touch(x, y, 2);
        release();
      };
      const next = () => {
        t.set("key2", 1);
        t.run(2);
        t.set("key2", 0);
        t.run(14);
      };
      const time = (hour: number, minute: number) => {
        t.set("hour", hour);
        t.set("minute", minute);
        t.run(2);
      };
      const board = { rtcOk: 1, imuOk: 1, accelX: 0.02, accelY: 0.98, accelZ: 0.12, variant: 1, sdCard: 1 };
      for (const [name, value] of Object.entries(board)) t.set(name, value);
      t.run(4);
      // The cat looks at the finger; a touch this long opens no page.
      touch(150, 690, 20);
      t.shot("cover");
      release();
      time(22, 48);
      t.shot("cover-night");
      time(10, 9);

      next();
      t.run(40);
      for (let i = 0; i < 44; i++) touch(270 + 40 * Math.cos(i / 16), 520 + 30 * Math.sin(i / 16));
      t.shot("pond");
      release();

      next();
      tap(390, 720);
      tap(390, 720);
      // Follow the maze by hand is not possible here: tilt it a little.
      t.set("accelX", -0.2);
      t.set("accelY", 0.3);
      t.run(60);
      t.set("accelX", 0.3);
      t.run(60);
      t.shot("labyrinth");
      t.set("accelX", 0.02);
      t.set("accelY", 0.98);

      next();
      tap(64, 716);
      t.run(700);
      t.shot("hourglass");

      next();
      tap(218, 724);
      t.run(330);
      t.shot("music-box");

      next();
      for (let i = 0; i < 260; i++) {
        t.set("micOn", 1);
        t.set("micDb", -58 + 40 * Math.max(0, Math.sin(i / 17)) * Math.max(0, Math.sin(i / 61)));
        t.run(1);
      }
      t.set("micDb", -20);
      t.run(24);
      t.shot("echo");
      t.set("micDb", -96);

      next();
      tap(424, 218);
      t.run(20);
      t.shot("anthology");
      tap(300, 400);
      tap(300, 400);
      t.shot("anthology-moon");

      next();
      t.set("wifiNames", ["Harbour", "tea-house", "Observatory", "Lantern 5G", "moss", "north-window", "Kiln", "Paper Lab", "reading-room"].join("\n"));
      t.set("wifiRssi", [-41, -48, -55, -58, -63, -69, -74, -80, -88]);
      t.set("wifiScans", 1);
      t.run(4);
      t.shot("night-sky");

      next();
      t.run(40);
      t.shot("colophon");
      tap(352, 588);
      t.shot("set-clock");
      tap(120, 720);
      tap(352, 720);
      t.run(4);
      t.shot("good-night");
    },
  },
};

mkdirSync(images, { recursive: true });
const selected = Bun.argv.slice(2);
for (const board of selected.length > 0 ? selected : Object.keys(tours)) {
  const tour = tours[board];
  if (!tour) throw new Error(`unknown board ${board}; one of ${Object.keys(tours).join(", ")}`);
  await render(board, tour);
}
