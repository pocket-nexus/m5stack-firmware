# m5stack-firmware

English | [简体中文](README.zh-CN.md)

[![Firmware](https://github.com/pocket-nexus/m5stack-firmware/actions/workflows/firmware.yml/badge.svg)](https://github.com/pocket-nexus/m5stack-firmware/actions/workflows/firmware.yml)
[![Release](https://img.shields.io/github/v/release/pocket-nexus/m5stack-firmware)](https://github.com/pocket-nexus/m5stack-firmware/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

Firmware applications for six M5Stack boards built with
[PocketJS](https://github.com/pocket-nexus/pocketjs) and
[`@pocketjs/targets`](https://github.com/pocket-nexus/pocket-targets).
The Tab5, StopWatch, CoreP4X and AtomS3 applications recreate each board's
factory demo; the StickS3 application runs seven demos of the board's sensors,
keys and audio; the PaperMono application is a factory firmware of its own
design. Each application is one set of Solid TSX views and TypeScript models
that builds in two modes:

- **JS mode** (default): the application compiles to a bundle (`.pkb`) and runs
  in the QuickJS guest on the device.
- **AOT mode**: [MicroTS](https://github.com/pocket-nexus/pocketjs/tree/main/microts)
  compiles the same sources to Rust, linked into the firmware without a
  JavaScript engine.

![Tab5 factory demo launcher](docs/images/tab5-launcher.png)

## Contents

- [Supported boards](#supported-boards)
- [Screenshots](#screenshots)
- [JS mode and AOT mode](#js-mode-and-aot-mode)
- [Flash a release image](#flash-a-release-image)
- [Build from source](#build-from-source)
- [Preview without a board](#preview-without-a-board)
- [How it works](#how-it-works)
- [Repository layout](#repository-layout)
- [Known limits](#known-limits)
- [Documentation](#documentation)
- [Contributing](#contributing)
- [License](#license)

## Supported boards

| Board | Target package export | SoC and memory | Display | Application | Modes |
| --- | --- | --- | --- | --- | --- |
| Tab5 | `@pocketjs/targets/m5stack-tab5` | ESP32-P4 (+ ESP32-C6 radio), 32 MB PSRAM, 16 MB flash | 5" 720×1280 MIPI-DSI, touch; UI in landscape | [Factory demo](apps/tab5-factory/README.md): startup animation, launcher, 15 panel windows | JS, AOT |
| StopWatch (C152) | `@pocketjs/targets/m5stack-stopwatch` | ESP32-S3, 8 MB PSRAM, 16 MB flash | 1.75" 466×466 round AMOLED, touch | [Factory demo](apps/stopwatch-factory/README.md): launcher and the nine applications it opens | JS, AOT |
| StickS3 (K150) | `@pocketjs/targets/m5stack-sticks3` | ESP32-S3, 8 MB PSRAM, 8 MB flash | 1.14" 135×240 IPS | [Board demos](apps/sticks3-demos/README.md): marble maze, dice, reaction timer, snake, spirit level, sound meter, metronome | JS, AOT |
| CoreP4X (C157) | `@pocketjs/targets/m5stack-corep4x` | ESP32-P4 (chip revision 3), 32 MB PSRAM, 16 MB flash | 2.64" 480×480 MIPI-DSI, touch | [Factory demo](apps/corep4x-factory/README.md): startup, info and function screens, 14 function windows | JS, AOT |
| PaperMono (C153), PaperMono Lite (C153-Lite) | `@pocketjs/targets/m5stack-papermono` | ESP32-S3, 8 MB PSRAM, 16 MB flash | 3.97" 480×800 e-paper, 16 grays, touch | [Pocket magazine](apps/papermono-factory/README.md): cover with clock, koi pond, labyrinth, hourglass, music box, sound scroll, poems, Wi-Fi sky, colophon | JS, AOT |
| AtomS3, AtomS3R | `@pocketjs/targets/m5stack-atoms3` | ESP32-S3, no PSRAM, 8 MB flash (AtomS3R: 8 MB PSRAM, unused) | 0.85" 128×128 IPS | [Factory demo](apps/atoms3-factory/README.md): Wi-Fi, I2C, UART, PWM, ADC, IR and IMU functions | AOT only |

JS mode is the default for every board except the AtomS3. With 512 KB of
SRAM and no PSRAM, the AtomS3 runs out of internal RAM while the QuickJS
guest boots, so `m5stackAtomS3` builds AOT mode only. The same image runs on
the AtomS3R: the board support reads the chip package at boot and uses the
AtomS3R's pins, backlight and IMU. AtomS3R units with an ST7735S panel are not
supported.

The factory demos are recreated from M5Stack's sources:
[M5Tab5-UserDemo](https://github.com/m5stack/M5Tab5-UserDemo),
[M5StopWatch-UserDemo](https://github.com/m5stack/M5StopWatch-UserDemo),
[M5CoreP4X-UserDemo](https://github.com/m5stack/M5CoreP4X-UserDemo) and
[M5AtomS3-UserDemo](https://github.com/m5stack/M5AtomS3-UserDemo). Each
application README lists the factory screens it reproduces and every known
difference from the factory firmware. The PaperMono application does not
reproduce the screens of
[M5PaperMono-UserDemo](https://github.com/m5stack/M5PaperMono-UserDemo); its
README lists what each firmware has. The AOT image is recommended.

## Screenshots

The PocketJS simulator renders these from the JS bundles at each board's
resolution; without a board the applications simulate the sensor values.
`bun tools/screenshots.ts` regenerates them ([Preview without a
board](#preview-without-a-board)).

### Tab5

| RTC setting | I2C scan | Ext.Port1 and MBUS GPIO test |
| :---: | :---: | :---: |
| <img src="docs/images/tab5-rtc.png" alt="Tab5 RTC setting window" width="280"> | <img src="docs/images/tab5-i2c-scan.png" alt="Tab5 I2C scan window" width="280"> | <img src="docs/images/tab5-gpio.png" alt="Tab5 GPIO test windows" width="280"> |

### StopWatch

| Launcher | Classic watch face | Number flow watch face |
| :---: | :---: | :---: |
| <img src="docs/images/stopwatch-launcher.png" alt="StopWatch launcher" width="220"> | <img src="docs/images/stopwatch-watch-classic.png" alt="Classic watch face" width="220"> | <img src="docs/images/stopwatch-watch-flow.png" alt="Number flow watch face" width="220"> |
| **Big number watch face** | **Stopwatch with laps** | **Lucky wheel** |
| <img src="docs/images/stopwatch-watch-big.png" alt="Big number watch face" width="220"> | <img src="docs/images/stopwatch-stopwatch.png" alt="Stopwatch with two laps" width="220"> | <img src="docs/images/stopwatch-wheel.png" alt="Lucky wheel with seven options" width="220"> |

### StickS3

| Home | Marble Maze | Dice | Snake | Spirit Level | Sound Meter | Metronome |
| :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| <img src="docs/images/sticks3-home.png" alt="StickS3 home carousel" width="110"> | <img src="docs/images/sticks3-maze.png" alt="Marble maze" width="110"> | <img src="docs/images/sticks3-dice.png" alt="Dice" width="110"> | <img src="docs/images/sticks3-snake.png" alt="Snake" width="110"> | <img src="docs/images/sticks3-level.png" alt="Spirit level" width="110"> | <img src="docs/images/sticks3-sound.png" alt="Sound meter" width="110"> | <img src="docs/images/sticks3-metronome.png" alt="Metronome" width="110"> |

### CoreP4X

| Function screen | POWER | TIMER | MUSIC | IR TX/RX |
| :---: | :---: | :---: | :---: | :---: |
| <img src="docs/images/corep4x-function.png" alt="CoreP4X function screen" width="200"> | <img src="docs/images/corep4x-power.png" alt="POWER window" width="200"> | <img src="docs/images/corep4x-timer.png" alt="TIMER window" width="200"> | <img src="docs/images/corep4x-music.png" alt="MUSIC window" width="200"> | <img src="docs/images/corep4x-ir.png" alt="IR TX/RX window" width="200"> |

### PaperMono

| Cover | Cover at night | Pond | Labyrinth | Hourglass |
| :---: | :---: | :---: | :---: | :---: |
| <img src="docs/images/papermono-cover.png" alt="PaperMono cover by day" width="160"> | <img src="docs/images/papermono-cover-night.png" alt="PaperMono cover at night" width="160"> | <img src="docs/images/papermono-pond.png" alt="Koi pond" width="160"> | <img src="docs/images/papermono-labyrinth.png" alt="Tilt labyrinth" width="160"> | <img src="docs/images/papermono-hourglass.png" alt="Hourglass timer" width="160"> |
| **Music Box** | **Echo** | **Anthology** | **Night Sky** | **Colophon** |
| <img src="docs/images/papermono-music-box.png" alt="Music box with punched strip" width="160"> | <img src="docs/images/papermono-echo.png" alt="Hand scroll painted by sound" width="160"> | <img src="docs/images/papermono-anthology-moon.png" alt="Poem by Li Bai under a lamp" width="160"> | <img src="docs/images/papermono-night-sky.png" alt="Wi-Fi networks as stars" width="160"> | <img src="docs/images/papermono-colophon.png" alt="Live board values and switches" width="160"> |

### AtomS3

| Menu | Wi-Fi scan | I2C scan | UART monitor | PWM | IMU |
| :---: | :---: | :---: | :---: | :---: | :---: |
| <img src="docs/images/atoms3-menu.png" alt="AtomS3 menu" width="128"> | <img src="docs/images/atoms3-wifi.png" alt="Wi-Fi scan" width="128"> | <img src="docs/images/atoms3-i2c.png" alt="I2C scan" width="128"> | <img src="docs/images/atoms3-uart.png" alt="UART monitor" width="128"> | <img src="docs/images/atoms3-pwm.png" alt="PWM output" width="128"> | <img src="docs/images/atoms3-imu.png" alt="IMU test" width="128"> |

## JS mode and AOT mode

Both modes build from the same `apps/<board>-*/` sources, draw with the same
PocketJS Rust core and use the same `@pocketjs/targets` board BSPs.
`POCKET_MODE=js` (default) or `POCKET_MODE=aot` selects the mode passed to
`board.compose({ mode })` inside `pocket.host.config.ts`.

| | JS mode | AOT mode (MicroTS) |
| --- | --- | --- |
| What the firmware contains | A bundle (`.pkb`: JavaScript and an asset pack) and the QuickJS engine | Rust code that MicroTS generated from the views and models; no JavaScript engine, no bundle |
| How the application runs | QuickJS interprets the bundle; the PocketJS core lays out and draws | The compiled application calls the PocketJS core directly |
| Board values and requests (`device.ts`) | `main.tsx` connects `globalThis.pocketDevice` via `@pocketjs/targets/bridge` | The generated AOT workspace writes the `device.ts` fields through generated accessors |
| Touch | The framework's tap recognizer | The host turns a contact into a press of the focusable view under it; no gesture or scroll events |
| Images | In the bundle's asset pack | Baked into flash; decoded on first draw (`"in-place"`) or copied to the heap at start (`"preload"`) |
| Memory | QuickJS heap, from PSRAM on the boards that have it (StickS3 and PaperMono 4 MiB, StopWatch 6 MiB, CoreP4X 16 MiB, Tab5 24 MiB limits) | No QuickJS heap; runs without PSRAM |
| Build | `pocket build` compiles the bundle and builds ESP-IDF + `pocket_runtime` | `POCKET_MODE=aot pocket build` generates Rust + Cargo workspace and builds ESP-IDF |
| Runs in the PocketJS simulator and browser host | Yes, the same bundle | No; preview the JS build of the same sources |

**Source rules.** The application sources stay inside the MicroTS admission
subset so both modes build: models are TypeScript state modules with typed
top-level fields and synchronous functions, and views are Solid TSX within the
[MicroTS Solid subset](https://github.com/pocket-nexus/pocketjs/blob/397d9577/site/content/docs/microts-solid.md).
Gestures such as drags and swipes are model code that reads the `pointerX`,
`pointerY` and `pointerDown` fields the host publishes, so they behave the
same in both modes. Check a change against the subset without building
firmware:

```sh
(cd third_party/pocketjs && bun tools/wasm.ts)   # once per submodule checkout
bun run pocket compile --config apps/stopwatch-factory/pocket.host.config.ts --aot --out /tmp/stopwatch-aot
```

[docs/APP-HOST.md](docs/APP-HOST.md) describes how `@pocketjs/targets` stages
the ESP-IDF project, autolinks native modules and runs each mode.

## Flash a release image

Each [release](https://github.com/pocket-nexus/m5stack-firmware/releases) has
one merged flash image per board and mode,
`m5stack-firmware-<board>-<js|aot>-<version>.bin`, holding the bootloader, the
partition table and the application. Write it at offset 0x0 with
[esptool](https://github.com/espressif/esptool):

```sh
esptool --chip esp32p4 write-flash 0x0 m5stack-firmware-tab5-js-v0.1.4.bin       # Tab5
esptool --chip esp32s3 write-flash 0x0 m5stack-firmware-stopwatch-aot-v0.1.4.bin # StopWatch
esptool --chip esp32s3 write-flash 0x0 m5stack-firmware-sticks3-js-v0.1.4.bin    # StickS3
esptool --chip esp32s3 write-flash 0x0 m5stack-firmware-atoms3-aot-v0.1.4.bin    # AtomS3, AtomS3R
esptool --chip esp32p4 write-flash 0x0 m5stack-firmware-corep4x-aot-v0.1.4.bin   # CoreP4X
```

[CHANGELOG.md](CHANGELOG.md) lists the images and the changes of each
version.

## Build from source

### Requirements

| Tool | Version | Used for |
| --- | --- | --- |
| [ESP-IDF](https://docs.espressif.com/projects/esp-idf/) | `>=6.0,<6.3` (CI uses 6.2) | Firmware |
| [Bun](https://bun.sh) | the version in `.bun-version` | Pocket CLI, bundles, git hooks |
| Rust through [rustup](https://rustup.rs) | 1.98.1 with `riscv32imafc-unknown-none-elf` and `wasm32-unknown-unknown` | PocketJS runtime and AOT library for ESP32-P4; MicroTS layout oracle (AOT builds, simulator) |
| Espressif Rust toolchain `esp` ([espup](https://github.com/esp-rs/espup)) | Xtensa Rust 1.97.0.0 | PocketJS runtime and AOT library for ESP32-S3 |

Both modes need Rust: the firmware builds the PocketJS runtime from the
submodule's sources. The build looks for the Xtensa toolchain as the rustup
toolchain `esp` (`~/.rustup/toolchains/esp`), where
`espup install --toolchain-version 1.97.0.0` installs it.

```sh
rustup toolchain install 1.98.1 --target riscv32imafc-unknown-none-elf --target wasm32-unknown-unknown
espup install --toolchain-version 1.97.0.0     # ESP32-S3 boards
```

### Clone and install

```sh
git clone --recurse-submodules https://github.com/pocket-nexus/m5stack-firmware.git
cd m5stack-firmware
bun install                 # installs @pocketjs/targets, solid-js and git hooks
. $IDF_PATH/export.sh
```

### Build and flash

| Board | Config | IDF target | Modes |
| --- | --- | --- | --- |
| Tab5 | `apps/tab5-factory/pocket.host.config.ts` | `esp32p4` | JS, AOT |
| StopWatch | `apps/stopwatch-factory/pocket.host.config.ts` | `esp32s3` | JS, AOT |
| StickS3 | `apps/sticks3-demos/pocket.host.config.ts` | `esp32s3` | JS, AOT |
| CoreP4X | `apps/corep4x-factory/pocket.host.config.ts` | `esp32p4` | JS, AOT |
| PaperMono, PaperMono Lite | `apps/papermono-factory/pocket.host.config.ts` | `esp32s3` | JS, AOT |
| AtomS3 / AtomS3R | `apps/atoms3-factory/pocket.host.config.ts` | `esp32s3` | AOT only |

Build a merged flash image (written to `.pocket-build/<run>/<output>.bin`):

```sh
# JS mode (default for Tab5, StopWatch, StickS3, CoreP4X, PaperMono)
bun run pocket build --config apps/tab5-factory/pocket.host.config.ts --out .pocket-build/tab5-js

# AOT mode (first build the wasm layout oracle once per submodule checkout)
(cd third_party/pocketjs && bun tools/wasm.ts)
POCKET_MODE=aot bun run pocket build --config apps/tab5-factory/pocket.host.config.ts --out .pocket-build/tab5-aot

# AtomS3 (AOT only)
bun run pocket build --config apps/atoms3-factory/pocket.host.config.ts --out .pocket-build/atoms3-aot
```

Build and flash directly to a connected board:

```sh
POCKET_MODE=aot bun run pocket build \
  --config apps/tab5-factory/pocket.host.config.ts \
  --out .pocket-build/tab5-aot \
  --deploy -- --port /dev/cu.usbmodem311201
```

Pass `--merged` after `--` to flash the single merged image at offset `0x0`
(erasing NVS), or `--dry-run` to print the `esptool` command without flashing.

## Preview without a board

The JS bundles run in the PocketJS simulator (the wasm core), which renders
the screenshots above:

```sh
(cd third_party/pocketjs && bun tools/wasm.ts)   # once: builds the wasm core
bun tools/screenshots.ts                         # all boards, or: tab5 stopwatch sticks3 atoms3 corep4x papermono
```

The tool compiles each application into `.pocket-build/screenshots/`, drives
a scripted tour and writes `docs/images/<board>-<screen>.png`. Without a
board each application simulates its device values; a stand-in for the
host's `globalThis.pocketDevice` delivers the key and sensor values the tour sets.

## How it works

```text
apps/<app>/                    TSX views, TS models, device.ts, fonts, images
  ├─ pocket.host.config.ts     selects @pocketjs/targets/<board>.compose(...)
  └─ native/<plugin>/          optional product-local ESP-IDF component (Tab5, StopWatch, CoreP4X, PaperMono)
        │
        ▼  bun run pocket build
@pocketjs/targets              stages ESP-IDF project, autolink hooks, AOT workspace
  ├─ kits/esp-idf/             pocket_app (JS/AOT host), pocket_app_aot, esptool flasher
  └─ targets/m5stack-<board>/  board BSP (m5_bsp_<board>), host main, peripherals, sdkconfig, partitions
        │
        ▼
third_party/pocketjs/          compiler, MicroTS, Rust UI core, ESP-IDF display/input/PPA drivers
```

- **Board targets (`@pocketjs/targets`)** package each board's BSP, display and
  input bring-up, `sdkconfig.defaults`, partition table, reusable peripheral
  modules and the shared `pocket_app` / `pocket_app_aot` host.
- **Applications (`apps/`)** own the TSX/TS UI, fonts, artwork and any
  product-specific native service plugin (`apps/<app>/native/`). StickS3 and
  AtomS3 have zero local C or Rust code.
- **The device bridge** carries values by name: native modules publish values
  via `pocket_bridge_set_*` and the application reads matching `device.ts`
  fields; application `device.request("...")` strings dispatch back to composed
  native `onRequest` hooks.

## Repository layout

```text
apps/                     the six applications (TSX/TS, fonts, images, optional native/ plugins)
third_party/pocketjs/     PocketJS (git submodule)
tests/fonts/              per-app font check (check.ts, default-fixture/) and atlas-cost.ts
tools/                    Pocket CLI launcher, formatter, screenshots, frame profiler
docs/                     reference documentation and simulator screenshots
```

`third_party/pocketjs` is pinned to commit `397d9577` of
[pocket-nexus/pocketjs](https://github.com/pocket-nexus/pocketjs). Board BSPs
and host runtime packages are installed from
[pocket-nexus/pocket-targets](https://github.com/pocket-nexus/pocket-targets)
via `package.json`.

## Known limits

- Tab5: no camera preview (the camera window stays black), Wi-Fi access
  point (the window shows the factory text) or USB-A host.
- StopWatch: no Wi-Fi station or Wi-Fi setup access point (the badge
  editor runs its own access point); FluidBox simulates 48 particles instead
  of the factory's 450. The AOT image performs better than the JS image and is
  recommended.
- CoreP4X: no Wi-Fi (the optional ESP32-C6 module is not driven; the window
  says so) and no USB host (the USB window reports it).
- PaperMono: no NFC scan, LoRa, TF card files or NTP. The JS image draws moving
  pages at a few frames a second; the AOT image is recommended.
- PocketJS bakes fonts at a fixed set of sizes (10 to 54 px), so factory text
  at other sizes uses the nearest size or is drawn from the factory's glyph
  bitmaps ([docs/FONTS.md](docs/FONTS.md)).

## Documentation

| Document | Content |
| --- | --- |
| [docs/STRUCTURE.md](docs/STRUCTURE.md) | Repository structure and ownership |
| [docs/APP-HOST.md](docs/APP-HOST.md) | `@pocketjs/targets` composition, JS/AOT modes, device bridge, frame profiler |
| [docs/FONTS.md](docs/FONTS.md) | Per-application font faces, sizes and atlas budgets |
| `apps/<app>/README.md` | Screens, controls, device bridge fields, differences from the factory firmware |
| [`pocket-nexus/pocket-targets`](https://github.com/pocket-nexus/pocket-targets) | Board BSPs, pinouts, host runtime and cross-build-system module composition |

## Contributing

Issues and pull requests are welcome. [AGENTS.md](AGENTS.md) holds the
engineering conventions; the main points:

- Commit messages follow Conventional Commits, `type(scope): summary`, with
  the directory as the scope (`feat(stopwatch-factory): ...`). `bun install`
  installs the git hooks (lefthook): commitlint on the message, clang-format
  on staged C and C++ files.
- C and C++ are formatted with the clang-format version pinned in
  `package.json`; run `bun run format:check` before pushing.
- Application sources stay inside the MicroTS subset, so both modes build.
- Changes to PocketJS land upstream in
  [pocket-nexus/pocketjs](https://github.com/pocket-nexus/pocketjs); changes
  to board BSPs or the shared host land in
  [pocket-nexus/pocket-targets](https://github.com/pocket-nexus/pocket-targets).
- A pull request states how it was validated: commands, results and, for
  device runs, the board revision.

## License

[MIT](LICENSE). Files derived from M5Stack, Espressif and Bosch Sensortec
sources keep their original copyright and license (MIT, Apache-2.0,
BSD-2-Clause, BSD-3-Clause). The fonts carry their own licenses next to them in
`apps/<app>/fonts/`: Montserrat, Maple Mono, Commissioner, Paper Mono and
Abril Fatface (SIL Open Font License 1.1) and efont (BSD-style).
