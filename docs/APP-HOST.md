# Application host (`@pocketjs/targets` / `m5_pocket_app`)

**Board BSPs, the dual-mode ESP-IDF host (`m5_pocket_app`), the AOT Rust host
crates (`m5_pocket_aot`, `m5_pocket_aot_build`), and the JS device bridge live
in [`@pocketjs/targets`](https://github.com/pocket-nexus/pocket-targets).**
Each application in `apps/` composes a board target from `@pocketjs/targets` in
its `pocket.host.config.ts` and builds directly through `pocket build`.

| Mode | Selection | Application | Runtime |
| --- | --- | --- | --- |
| JS (default) | `POCKET_MODE=js` (or unset) | bundle (`.pkb`) in the QuickJS guest | `pocket_runtime` archive + `pocket_guest_quickjs` |
| AOT | `POCKET_MODE=aot` | MicroTS-compiled Rust static library | generated AOT workspace drives `pocket_runtime::Runtime` |

## Composing a target and native plugins

Each `apps/<app>/pocket.host.config.ts` selects a board target from
`@pocketjs/targets/<board>` and calls `.compose({ mode, modules, aot })`:

```ts
import { defineHostConfig } from "@pocketjs/framework/host-config";
import { defineNativeModule } from "@pocketjs/targets/core";
import {
  m5stackTab5,
  m5stackTab5Host,
  m5stackTab5Peripherals,
} from "@pocketjs/targets/m5stack-tab5";

const tab5SoundPlugin = defineNativeModule({
  id: "tab5-factory-sound",
  root: import.meta.dir,
  depends: [m5stackTab5Host],
  espIdf: {
    components: ["native/tab5_sound"],
    requires: ["tab5_sound"],
  },
  hooks: {
    headers: ["tab5_sound_plugin.h"],
    init: "tab5_sound_plugin_init",
    beforeFrame: "tab5_sound_plugin_before_frame",
    onRequest: "tab5_sound_plugin_on_request",
  },
  bridge: {
    fields: ["recordTestState", "musicPlaying", "captureLeft", "captureRight"],
  },
});

const mode = process.env.POCKET_MODE === "aot" ? "aot" : "js";

export default defineHostConfig({
  host: m5stackTab5.compose({
    mode,
    modules: [tab5SoundPlugin, m5stackTab5Peripherals],
  }),
  app: { /* ... */ },
});
```

When `bun run pocket build --config apps/<app>/pocket.host.config.ts --out <dir>`
runs, `@pocketjs/targets` performs the following staging steps under `<dir>`:

1. Resolves the native module DAG (`m5_pocket_app`, board BSP + host, reusable
   peripheral modules, and any app-local `apps/<app>/native/*` plugin).
2. Generates `<dir>/idf-project/autolink.cmake`,
   `<dir>/idf-project/sdkconfig.defaults`, `<dir>/idf-project/main/main.c`, and
   `<dir>/idf-project/main/pocket_modules_gen.c` (the typed C hook dispatcher
   that invokes each module's `init`, `onAppStart`, `beforeFrame`, `onRequest`,
   and `buttons` hooks in topological order).
3. In AOT mode, generates `<dir>/aot-workspace/` (`Cargo.toml`, `build.rs`, and
   `src/lib.rs`) by inspecting the compiled MicroTS `AppModel` accessors and
   binding declared `bridge.fields`, `bridge.events`, `aot.images` (`"preload"`
   or `"in-place"`), `aot.textureBudget`, and any `customValueRust` /
   `customEventRust` handlers.
4. Runs `idf.py build` inside `<dir>/idf-project` (output in `<dir>/idf-build`)
   and merges the bootloader, partition table, app, and data partitions into a
   single flashable image `<dir>/<output>.bin` at offset `0x0`.
5. With `--deploy -- --port <port>`, flashes the built segments via `esptool`
   (or the merged image at `0x0` with `--merged`).

## Device bridge

Board modules and app-local plugins exchange values with `apps/<app>/device.ts`
by field name:

- **Board -> app**: C code publishes values with
  `m5_pocket_bridge_set_number`, `m5_pocket_bridge_set_text`,
  `m5_pocket_bridge_set_array`, and `m5_pocket_bridge_emit_event`
  (`m5_pocket/bridge.h`). In JS mode, `apps/<app>/main.tsx` calls
  `connectDevice(host)` from `@pocketjs/targets/bridge` to drain `globalThis.m5`
  each frame. In AOT mode, the generated AOT crate writes directly into the
  compiled `AppModel` fields between frames.
- **App -> board**: TypeScript code queues command strings via
  `device.request("<cmd> ...")`. Both modes drain the queue after each turn and
  dispatch each request through `pocket_modules_on_request()` to composed
  module `onRequest` hooks.
- **Dynamic textures**: C plugins upload RGB565 (`POCKET_TEX_FORMAT_BGR565`,
  red in bits 0–4) bitmaps via `m5_pocket_app_set_texture` and bind them to an
  image name declared in the app.

## Static images (`images.json`)

Both JS and AOT builds read an optional `images.json` beside `pocket.host.config.ts`.
Each entry selects `"format": "rgb565" | "rgba4" | "rgba8" | "indexed8"`
(default `"rgba8"`) and optional `"linear": true`. In AOT mode:

- `aot.images: "preload"` (default on boards with ample PSRAM such as Tab5 and
  CoreP4X) decodes every image into the runtime heap at mount (`load_images`).
- `aot.images: "in-place"` (used on StopWatch with `textureBudget: 2 MiB` and
  AtomS3 without PSRAM) leaves pixels in flash (`load_images_in_place`) and
  decodes textures on first draw within `textureBudget`.

## Frame profiler

Enabling `CONFIG_M5_POCKET_APP_PROFILE=y` (via `.compose({ sdkconfig: ["CONFIG_M5_POCKET_APP_PROFILE=y"] })`)
times every tick stage on the app task (`hook`, `pre`, `input`, `bridge`,
`translate`, `appin`, `model`, `view`, `reqs`, `draw`, `damage`, `raster`,
`flush`, `wait`, `post`) and logs periodic summaries from a core-0 task (`m5_prof`).
The profiler also accepts scripted touch/button/PC-sample commands over USB
Serial/JTAG.

With the ESP-IDF Python environment active:

```sh
# capture, with console steps: "5s" waits, "@name" starts a section
python tools/profile.py run <port> run.log --reset @idle 5s @swipe "w 380 233 80 233 12" 3s "c 3000" 6s
python tools/profile.py table run.log
python tools/profile.py symbols run.log .pocket-build/<run>/idf-build/<project>.elf --stage raster
```

`run` opens the port without resetting the chip unless `--reset` is passed.
