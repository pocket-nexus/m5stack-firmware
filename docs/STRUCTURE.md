# Repository structure

```text
m5stack-firmware/
├─ third_party/pocketjs/          PocketJS checkout pinned to 397d9577 (submodule)
├─ apps/
│  ├─ tab5-factory/               Tab5 factory demo (TSX/TS, fonts, images)
│  │  ├─ pocket.host.config.ts    composes @pocketjs/targets/m5stack-tab5 + tab5_sound
│  │  └─ native/tab5_sound/       app-local MP3 sound & record-test plugin
│  ├─ stopwatch-factory/          StopWatch factory demo (TSX/TS, fonts, images)
│  │  ├─ pocket.host.config.ts    composes @pocketjs/targets/m5stack-stopwatch + plugin
│  │  └─ native/stopwatch_factory/ app-local services, badge HTTP AP, FFT spectrum
│  ├─ sticks3-demos/              StickS3 hardware demos (UI only, zero local C code)
│  ├─ corep4x-factory/            CoreP4X factory demo (TSX/TS, fonts, images)
│  │  ├─ pocket.host.config.ts    composes @pocketjs/targets/m5stack-corep4x + plugin
│  │  └─ native/corep4x_factory/  app-local demo services, audio/IMU/canvas, SPIFFS assets
│  ├─ papermono-factory/          PaperMono factory firmware of its own design (TSX/TS, fonts, art)
│  │  ├─ pocket.host.config.ts    composes @pocketjs/targets/m5stack-papermono + plugin
│  │  ├─ native/papermono_factory/ app-local clock, IMU, microphone, LED, Wi-Fi scan, NVS
│  │  └─ tools/                   generators of art/ and tunes.ts
│  └─ atoms3-factory/             AtomS3/AtomS3R factory demo (UI only, zero local C code)
├─ tests/
│  └─ fonts/                      per-app font check (`check.ts`, `default-fixture/`) and atlas budgets
├─ tools/                         Pocket CLI launcher, formatter, frame profiler, screenshots
└─ docs/                          reference documentation and simulator screenshots
```

## Ownership

**Board BSPs, host runtime glue, and reusable peripheral modules live in
[`@pocketjs/targets`](https://github.com/pocket-nexus/pocket-targets).**
Installed as a dependency in `package.json`, `@pocketjs/targets` owns:

- The six M5Stack board BSPs (`m5_bsp_tab5`, `m5_bsp_stopwatch`,
  `m5_bsp_sticks3`, `m5_bsp_corep4x`, `m5_bsp_atoms3`, `m5_bsp_papermono`),
  host entry points, `sdkconfig.defaults`, and partition tables.
- The shared ESP-IDF application host (`pocket_app`, `pocket_app_aot`,
  `pocket_app_aot_build`, and the `@pocketjs/targets/bridge` JS bridge).
- Reusable peripheral modules (`m5stackTab5Peripherals`,
  `m5stackStickS3Peripherals`, `m5stackAtomS3Peripherals`) and the PaperMono's
  drivers (`battery`, `backlight`, `tone`, `power`, `epaper`).
- The ESP-IDF staging, autolink C hook code generator, AOT Cargo workspace
  generator, and `esptool` merge/flash adapter invoked by `pocket build`.

**This repository owns the six applications and their product-local plugins.**
Each application's `pocket.host.config.ts` imports a board target from
`@pocketjs/targets/<board>` and calls `.compose({ mode, modules, aot })` to
attach board peripheral modules and any app-local `defineNativeModule()` plugin
under `apps/<app>/native/`.

- `apps/sticks3-demos` and `apps/atoms3-factory` carry zero C or Rust code.
- `apps/tab5-factory`, `apps/stopwatch-factory`, `apps/corep4x-factory` and
  `apps/papermono-factory` keep only product-specific services and embedded
  factory media under `apps/<app>/native/`.

**The application is one TSX/TS project per board.** Sources stay inside the
MicroTS admission subset so the same files build in JS mode and in AOT mode
(`POCKET_MODE=js` or `POCKET_MODE=aot`).
