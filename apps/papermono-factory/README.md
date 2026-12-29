# papermono-factory

A factory firmware for the M5Stack PaperMono (C153) and PaperMono Lite
(C153-Lite): a pocket magazine of nine pages for the 480 × 800 e-paper panel.
Composes `@pocketjs/targets/m5stack-papermono` and the app-local plugin
`native/papermono_factory` in JS mode (default) and in AOT mode. Flash the AOT
build: on the board the JS build draws the pond at 3 to 6 frames a second
([Measured](#measured)).

This is a new design. It does not reproduce the screens of
[M5PaperMono-UserDemo](https://github.com/m5stack/M5PaperMono-UserDemo), which
shows one test screen per peripheral;
[Differences](#differences-from-the-factory-firmware) lists what each
firmware has.

| Cover | Pond | Labyrinth | Hourglass | Music Box |
| :---: | :---: | :---: | :---: | :---: |
| <img src="../../docs/images/papermono-cover.png" alt="Cover" width="150"> | <img src="../../docs/images/papermono-pond.png" alt="Pond" width="150"> | <img src="../../docs/images/papermono-labyrinth.png" alt="Labyrinth" width="150"> | <img src="../../docs/images/papermono-hourglass.png" alt="Hourglass" width="150"> | <img src="../../docs/images/papermono-music-box.png" alt="Music Box" width="150"> |
| **Echo** | **Anthology** | **Night Sky** | **Colophon** | **Good Night** |
| <img src="../../docs/images/papermono-echo.png" alt="Echo" width="150"> | <img src="../../docs/images/papermono-anthology-moon.png" alt="Anthology" width="150"> | <img src="../../docs/images/papermono-night-sky.png" alt="Night Sky" width="150"> | <img src="../../docs/images/papermono-colophon.png" alt="Colophon" width="150"> | <img src="../../docs/images/papermono-good-night.png" alt="Good Night poster" width="150"> |

| Cover at night | Anthology, William Blake | Setting the clock |
| :---: | :---: | :---: |
| <img src="../../docs/images/papermono-cover-night.png" alt="Cover at night" width="150"> | <img src="../../docs/images/papermono-anthology.png" alt="Anthology with Blake's poem" width="150"> | <img src="../../docs/images/papermono-set-clock.png" alt="Setting the clock" width="150"> |

The pictures are simulator screenshots, not photographs of the panel.

## Navigation

| Input | Action |
| --- | --- |
| KEY1 (upper) click, footer left | Previous page |
| KEY2 (lower) click, footer right | Next page |
| KEY1 held 600 ms, footer middle | Cover |
| KEY2 held 600 ms | Clean the panel (`epaper.clean`) |
| Swipe left / right on pages 1, 7, 8 and 9 | Next / previous page |
| Tap an entry of the cover's contents | That page |

The pages form a ring: the page after the ninth is the cover. A page turn is a
black sheet that slides over the page in 3 frames and off the next page in 4;
pages change under it, so no gray has to move.

## Pages

| # | Page | What it does | Hardware |
| --- | --- | --- | --- |
| 1 | Cover | Time, date, day of the year as issue number, a landscape with the sun or the moon, a cat, the contents | RX8130CE clock, touch, buzzer, battery gauge |
| 2 | Pond | Three koi follow the finger; a tap makes ripples; the frog jumps when tapped | Touch, buzzer |
| 3 | Labyrinth | Tilt the board, or drag, to roll the ball through a random maze | BMI270 accelerometer, touch, buzzer |
| 4 | Hourglass | A sand timer of 1, 3, 5, 10 or 25 minutes; turn the board to turn the glass | BMI270 accelerometer, buzzer, RGB LED |
| 5 | Music Box | Five punched strips; play, crank by hand, or punch holes | Touch, buzzer |
| 6 | Echo | Sound paints a hand scroll of four ridges | PDM microphone |
| 7 | Anthology | Four short poems under a lamp whose cord dims the front light | Touch, front light |
| 8 | Night Sky | Each Wi-Fi network in range is a star | Wi-Fi scan |
| 9 | Colophon | Live values of the board; light, LED, sound, clock, gray chart, clean, restart, power off | All of the above |

### Cover

The sun crosses the landscape from 6 to 19 o'clock, the moon from 19 to 6.
The moon has eight phases, computed from the date (`moonPhase` in `clock.ts`).
The cat looks at the finger, blinks every 5 to 14 s and purrs when tapped; it
sleeps at night and below 15 % battery. If the clock lost its supply, the cover
says `Set the clock on page 9`.

### Pond

Each koi is a chain of eight joints; the head steers towards the finger or a
random goal and every joint follows the one before it. The pond stands still
45 s after the last touch, so that the panel rests and shows its grays.

### Labyrinth

Five sizes: 4 × 5, 6 × 7, 7 × 9, 9 × 11 and 11 × 13 cells. A depth-first search
makes a perfect maze (one path between any two cells). A finger on the maze
pulls the ball instead of the tilt. The time starts when the ball first moves;
the fastest time of each size is stored in NVS. The ball leaves a gray dot in
every cell it visits.

### Hourglass

The sand always runs down: when the accelerometer reads less than −0.5 g along
the panel's height, the glass counts as turned and the sand that has fallen
runs back. A tap on the glass turns it, too. Lying flat it keeps its direction.
At the end a seven-note tune plays three times and the red LED blinks. The
time counts only while the page is open.

### Music Box

A strip has 15 columns, the white keys from G4 (392 Hz) to G6 (1568 Hz), and
one row per eighth note. PLAY moves it at the tune's tempo, one turn of the
crank moves it by 8 rows, and a tap punches or closes a hole. The buzzer has
one voice: holes in one row sound one after the other, lowest first, 33 ms
apart. Punched holes last until another strip is chosen.

| Strip | Source |
| --- | --- |
| Jasmine Flower | Chinese folk song (Mo Li Hua) |
| Ode to Joy | L. van Beethoven, 1824 |
| Twinkle, Twinkle | French folk song |
| Canon | J. Pachelbel, c. 1680 |
| Blank strip | — |

### Echo

The microphone's level (RMS per 32 ms block, dB below full scale) is compared
with the quiet of the room, which the page follows; the threshold is 7 dB above
it. Louder sound moves the ridges faster and makes the hills that enter from
the right higher. In silence the scroll stands still and the grays develop. A
sudden loud sound startles five birds. No audio is stored or sent.

### Anthology

Pulling or tapping the cord steps the front light through 0, 15, 45 and 100 %;
the target's driver stores the level in NVS. A tap on the right side turns to
the next poem, on the left side to the previous one.

| Poem | Text |
| --- | --- |
| William Blake, *Auguries of Innocence* (first four lines) | original, public domain |
| Wang Wei, *Deer Fence* (鹿柴) | original, public domain; translated for this firmware |
| Li Bai, *Quiet Night* (靜夜思) | original, public domain; translated for this firmware |
| Emily Dickinson, *"Hope" is the thing with feathers* (first stanza) | original, public domain |

The three lines on the pond page are a translation, made for this firmware, of
Matsuo Bashō's frog haiku (1686).

### Night Sky

Opening the page scans once (`esp_wifi_scan_start`, station mode, no
connection). A hash of the network's name places its star, so a network stands
in the same place on every look unless another star is in its way; the signal
sets the star's size. Up to 14 names are shown, strongest first; access points
that share a name count once and hidden networks are left out. A tap on a star
shows its name and RSSI, `Look again` scans again. The names stay in RAM.

### Colophon

`Set the clock` opens five fields with plus and minus (year 2024 to 2099). The
weekday follows from the date; the seconds start at 0. `Gray chart` shows the
driver's 16 tones for 6 s. `Power off` draws the Good Night poster, waits 2.5 s
for its grays and cuts the power through the PM1; the poster stays on the panel
without power. `Sound off` is stored in NVS.

`Model` is `PaperMono (C153)` if the NFC reader answers at start and
`PaperMono Lite (C153-Lite)` if it does not.

## Power

On USB the board stays awake. On battery, 45 s after the last touch or key:

1. the front light goes off (its stored level does not change);
2. after 2.5 s, in which the grays develop, the board enters light sleep
   (`power.sleep`): on the cover until the next minute, on other pages for up
   to an hour;
3. a key or a touch wakes it and restores the front light. After a timer
   wake-up the board stays awake for 2.5 s to read the clock and draw the new
   minute.

The board does not sleep while sand runs or the end tune plays, while the music
box plays, and on the Echo page until 5 minutes after the last sound.

## Files

| File | Role |
| --- | --- |
| `pocket.host.config.ts` | Host config: `app` section (Solid, `aot: true`, `model: "compiled"`, 30 Hz, fonts and font slots) and the plugin's `defineNativeModule` |
| `main.tsx` | JS-mode `mount()` entry; `connectDevice` from `@pocketjs/targets/bridge` |
| `app.tsx`, `app.ts` | Root view and model: pages, page turn, signals, sleep |
| `device.ts` | Device bridge state module ([APP-HOST](../../docs/APP-HOST.md)), below |
| `input.ts` | Taps, swipes, key clicks and holds from the raw fields |
| `clock.ts`, `rng.ts`, `shape.ts`, `types.ts` | Calendar and moon, Park–Miller generator, shape records |
| `cover.ts`, `pond.ts`, `maze.ts`, `glass.ts`, `box.ts`, `echo.ts`, `verse.ts`, `sky.ts`, `colophon.ts` | One state module per page |
| `tunes.ts` | Strips of the music box, written by `tools/tunes.ts` |
| `*View.tsx` | Views; props only |
| `art/`, `images.json` | 37 pictures in 16 gray tones (`indexed8`), drawn by `tools/art.ts` |
| `tools/art.ts`, `tools/tunes.ts` | Generators, below |
| `native/papermono_factory/` | ESP-IDF component, below |

Moving things are drawn with Views in black and white; grays are used only for
what stands still, because the panel shows a moving gray as a dot pattern.

### Generators

```sh
bun apps/papermono-factory/tools/art.ts [--calligraphy <MaShanZheng-Regular.ttf>] [name...]
bun apps/papermono-factory/tools/tunes.ts
```

`art.ts` builds SVG from shapes and font outlines and rasterises it with
PocketJS's `bakeSvg`. The two Chinese poems and the seal use Ma Shan Zheng,
which is not in the repository (5.9 MB); without `--calligraphy` these three
files are left as they are. With names it draws only the files whose names
start with one of them.

## Device bridge

Fields the plugin publishes:

| Field | Type | Board source |
| --- | --- | --- |
| `bridged` | bool | 1, published once before the start; without it the app advances its own clock (desktop previews) |
| `uptimeMs` | number | `esp_timer_get_time()` in `before_frame`, ms |
| `seed` | number | `esp_random()` at boot |
| `key1`, `key2` | bool | KEY1, KEY2 levels |
| `rtcOk` | bool | The RX8130CE answers and its supply was not lost (flag VLF) |
| `year`, `month`, `day`, `hour`, `minute`, `second` | number | RX8130CE, every 260 ms; the application computes the weekday from the date |
| `imuOk` | bool | The BMI270 started |
| `accelX`, `accelY`, `accelZ` | number | BMI270 in g, every 20 ms while requested: +X right edge, +Y top edge, +Z out of the screen |
| `micOn`, `micDb` | bool, number | Capture running; level of the last 512 samples at 16 kHz, dBFS |
| `wifiScans`, `wifiNames`, `wifiRssi` | number, text, array | Finished scans; names separated by line feeds; dBm |
| `sdCard` | number | 1: a card is in the slot, 0: none (detect switch, every second) |
| `variant` | number | 1: NFC reader found, 0: not found |
| `store` | array | Stored values, below, at boot |

The target's drivers publish `battery_level`, `battery_voltageMv`,
`battery_external` (power comes in through USB or the 5 V port) and
`battery_charging` every 2 s, and `backlight_level`; its host publishes
`pointerX`, `pointerY` and `pointerDown`.

| Request | Handled by | Action |
| --- | --- | --- |
| `imu <0\|1>` | plugin | Stop / start accelerometer reads |
| `mic <0\|1>` | plugin | Stop / start capture and the microphone's supply |
| `led <r> <g> <b>` | plugin | RGB LED, 0 to 255; red is on or off (above 127) |
| `clock <y> <m> <d> <h> <mi> <weekday>` | plugin | Set the RX8130CE; weekday 0 is Sunday |
| `scan` | plugin | One Wi-Fi scan |
| `store <slot> <value>` | plugin | Keep a value in NVS (`papermono`/`store`, an `int32[8]` blob) |
| `tone.play <hz> <ms>`, `backlight.setLevel <0..100> <0\|1>`, `power.powerOff`, `power.reboot`, `power.sleep <ms>`, `epaper.clean`, `epaper.chart <ms>` | target drivers | see the target's README |

| `store` slot | Value |
| --- | --- |
| 0–4 | Fastest labyrinth per size, ms; 0: none |
| 5 | 1: sounds are off |
| 6–7 | unused |

### Pins and addresses the plugin uses

| Part | Connection |
| --- | --- |
| RX8130CE clock | internal I2C, 0x32 |
| BMI270 | internal I2C, 0x68 |
| ST25R3916 NFC reader (probe only) | internal I2C, 0x50; supply: IOE1 pin 4 |
| M5PM1 | internal I2C, 0x6E; red LED: register 0x06 bit 4 |
| M5IOE1 | internal I2C, 0x4F; pin 1 card detect (low: card), 8 green LED, 9 blue LED, 12 microphone supply, 14 card supply (kept off) |
| PDM microphone | clock GPIO 45, data GPIO 46, I2S0, right slot |

## Fonts

| Face | File | Source | Licence |
| --- | --- | --- | --- |
| Paper Mono Regular, Bold | `fonts/PaperMono-*.ttf`, unmodified | [paper-design/paper-mono](https://github.com/paper-design/paper-mono) at `391e8031bd46736d3bf3c3426bf34785fa94077b` | SIL OFL 1.1, `fonts/PaperMono-OFL.txt` |
| Abril Fatface | `fonts/AbrilFatface-Regular.ttf`, unmodified | [google/fonts](https://github.com/google/fonts) `ofl/abrilfatface` at `f60b457bc90062c17f9bf80a882da25a86f56200` | SIL OFL 1.1, `fonts/AbrilFatface-OFL.txt` |
| Ma Shan Zheng (only as pictures: `poem-deer`, `poem-moon`, `seal`) | not in the repository | [google/fonts](https://github.com/google/fonts) `ofl/mashanzheng` | SIL OFL 1.1 |

| Use | Utility | Slot | Atlas bytes |
| --- | --- | --- | --- |
| Labels | `text-sm` | 1 | 16,760 |
| Date, times | `text-sm font-bold` | 8 | 16,760 |
| Text | `text-base` | 2 | 20,608 |
| Buttons, values, contents | `text-base font-bold` | 9 | 20,608 |
| Poems | `text-lg` | 3 | 26,016 |
| Folio numbers, names | `text-[26px] font-display` | 25 (`app.fonts.slots`) | 99,976 |
| Page titles | `text-[40px] font-display` | 24 (`app.fonts.slots`) | 226,660 |

The seven atlases take 427,388 bytes. The digits of the cover, the masthead and
the poster's title are pictures.

## Differences from the factory firmware

Compared with M5PaperMono-UserDemo at `ae6cd52c`.

| Factory screen | Here |
| --- | --- |
| Clock with manual setting, Wi-Fi connection and NTP | Cover and `Set the clock`; no Wi-Fi connection and no NTP |
| Battery | Percentage on the cover, percentage and voltage in the colophon |
| Brightness | Lamp of the anthology, `Front light` in the colophon: four levels |
| IMU values | Accelerometer in the colophon, labyrinth and hourglass; no gyroscope values |
| Microphone waveform | Echo: loudness, no waveform |
| RGB LED | Colophon: off, red, green, blue, white; hourglass |
| Buzzer | Music box, page and game sounds |
| Wi-Fi scan | Night Sky |
| TF card: file list and pictures | Presence of a card only; the card is not mounted |
| NFC scan (C153) | Not included; the reader is only probed to tell the two models apart |
| LoRa transmit (LoRa accessory) | Not included |
| On-screen keyboard | Not included; no page needs text |
| Sleep and wake-up by clock, touch or motion | Automatic light sleep on battery; keys, touch and timer wake it, motion does not |
| Shutdown | `Power off`, with a poster that stays on the panel |

Not in the factory firmware: Pond, Labyrinth, Hourglass, Music Box, Anthology.

## Limits

- Battery life has not been measured.
- The accelerometer's axes follow measurements on a C153-Lite published by
  [canardleteer/papermono-rs](https://github.com/canardleteer/papermono-rs).
  They are applied in `imu_publish()`
  (`native/papermono_factory/src/plugin.c`).
- The hourglass stops when its page is closed.
- After a light sleep the USB console stays silent until the port is opened
  again, which resets the board. On USB the board does not sleep.
- Characters outside ASCII in a network's name show as `*`.
- The level of the microphone is relative to full scale, not a sound pressure
  level.

## Credits

`native/papermono_factory/src/bmi270*.c` and `rx8130.*` are copies of the
StopWatch BSP's drivers in `@pocketjs/targets`, derived from M5Stack and Bosch
Sensortec sources, with their copyright and licence lines. The registers and
pins in `expander.c` come from
[M5PaperMono-UserDemo](https://github.com/m5stack/M5PaperMono-UserDemo),
[M5PM1](https://github.com/m5stack/M5PM1) and
[M5IOE1](https://github.com/m5stack/M5IOE1) (MIT).

## Validation

- `bun run pocket build --config apps/papermono-factory/pocket.host.config.ts`
  with ESP-IDF 6.2: JS and AOT mode build. The application takes 5,643,552 bytes
  (JS) and 4,577,152 bytes (AOT) of the 12 MB partition.
- Headless runs of the JS bundle in the PocketJS wasm core with a stand-in
  `globalThis.pocketDevice`: page order by keys, footer, swipe and contents;
  the requests of every page as it opens and closes; clock setting across a
  leap day; mute; front light; sleep and wake-up times on battery; power off
  after the poster.
- The state modules run in Bun: 15 mazes (3 of each size) are connected and
  solved by a finger that follows the path; the hourglass keeps its sand when
  turned; every hole of the four tunes sounds once per pass; the calendar
  matches JavaScript's from 2024 to 2099; three known full and new moons.
- Screenshots of all pages: `bun tools/screenshots.ts papermono`.
- Device runs on a PaperMono C153 (ESP32-S3 v0.2; the NFC reader answers) with
  builds that log the bridge values and turn the pages by themselves: both modes
  go through all nine pages without a reset or an error; the clock, the
  accelerometer (0.99 g at rest), the microphone (−82 to −22 dBFS), the card
  switch, the supply bits and the Wi-Fi scan deliver values. With the supply
  reported as battery and a 6 s idle time the board slept to the minute five
  times in a row, each time awake for 2.5 s with the new minute read.
- A user of that C153 checked the AOT build by hand: tilt in the labyrinth and
  the hourglass, the LED colors, touch, the keys and the motion on the panel.
- These device runs used builds in which the plugin read the supply bits. The
  application now takes `battery_external` and `battery_charging` from the
  target's driver. That build has not run on a board; the headless runs cover
  sleep on battery, staying awake on USB and USB plugged in during sleep.

### Measured

Frames a second on the C153, 30 Hz tick, with the frame profiler on:

| Page | AOT | JS |
| --- | --- | --- |
| Pond, koi in motion | 15 | 3 to 6 |
| Echo, scroll in motion | 10 to 13 | 12 to 14 |
| Echo opens in | 0.2 s | 2.3 s |
| Labyrinth at rest, Night Sky, Colophon | 30 | 28 to 30 |

Free internal RAM in AOT mode is 160 KB, and 14 KB at the lowest, during the
Wi-Fi scan.
