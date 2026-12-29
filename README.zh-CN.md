# m5stack-firmware

[English](README.md) | 简体中文

[![Firmware](https://github.com/pocket-nexus/m5stack-firmware/actions/workflows/firmware.yml/badge.svg)](https://github.com/pocket-nexus/m5stack-firmware/actions/workflows/firmware.yml)
[![Release](https://img.shields.io/github/v/release/pocket-nexus/m5stack-firmware)](https://github.com/pocket-nexus/m5stack-firmware/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

六块 M5Stack 开发板的固件应用，基于
[PocketJS](https://github.com/pocket-nexus/pocketjs) 与
[`@pocketjs/targets`](https://github.com/pocket-nexus/pocket-targets) 构建。
Tab5、StopWatch、CoreP4X 和 AtomS3 复刻了各自的出厂演示；StickS3 运行七个用到板上
传感器、按键与音频的演示；PaperMono 是一套重新设计的出厂固件。每个应用是一套
Solid TSX 视图加 TypeScript 模型，支持两种构建模式：

- **JS 模式**（默认）：应用编译为 bundle（`.pkb`），在设备的 QuickJS guest 中运行。
- **AOT 模式**：[MicroTS](https://github.com/pocket-nexus/pocketjs/tree/main/microts)
  把同一份源码编译为 Rust，链接进固件，不含 JavaScript 引擎。

![Tab5 出厂演示的启动器](docs/images/tab5-launcher.png)

## 目录

- [支持的开发板](#支持的开发板)
- [应用截图](#应用截图)
- [JS 模式与 AOT 模式](#js-模式与-aot-模式)
- [烧录发布的固件](#烧录发布的固件)
- [从源码构建](#从源码构建)
- [无开发板预览](#无开发板预览)
- [工作原理](#工作原理)
- [仓库结构](#仓库结构)
- [已知限制](#已知限制)
- [文档](#文档)
- [参与贡献](#参与贡献)
- [许可证](#许可证)

## 支持的开发板

| 开发板 | Target 包导出 | SoC 与存储 | 屏幕 | 应用 | 模式 |
| --- | --- | --- | --- | --- | --- |
| Tab5 | `@pocketjs/targets/m5stack-tab5` | ESP32-P4（+ ESP32-C6 无线），32 MB PSRAM，16 MB flash | 5 英寸 720×1280 MIPI-DSI，触摸；界面横屏 | [出厂演示](apps/tab5-factory/README.md)：启动动画、启动器、15 个面板窗口 | JS、AOT |
| StopWatch（C152） | `@pocketjs/targets/m5stack-stopwatch` | ESP32-S3，8 MB PSRAM，16 MB flash | 1.75 英寸 466×466 圆形 AMOLED，触摸 | [出厂演示](apps/stopwatch-factory/README.md)：启动器及其打开的九个应用 | JS、AOT |
| StickS3（K150） | `@pocketjs/targets/m5stack-sticks3` | ESP32-S3，8 MB PSRAM，8 MB flash | 1.14 英寸 135×240 IPS | [板载功能演示](apps/sticks3-demos/README.md)：弹珠迷宫、骰子、反应计时、贪吃蛇、水平仪、声音计、节拍器 | JS、AOT |
| CoreP4X（C157） | `@pocketjs/targets/m5stack-corep4x` | ESP32-P4（芯片版本 3），32 MB PSRAM，16 MB flash | 2.64 英寸 480×480 MIPI-DSI，触摸 | [出厂演示](apps/corep4x-factory/README.md)：启动、信息和功能三屏，14 个功能窗口 | JS、AOT |
| PaperMono（C153）、PaperMono Lite（C153-Lite） | `@pocketjs/targets/m5stack-papermono` | ESP32-S3，8 MB PSRAM，16 MB flash | 3.97 英寸 480×800 电子纸，16 级灰度，触摸 | [口袋杂志](apps/papermono-factory/README.md)：带时钟的封面、锦鲤池塘、迷宫、沙漏、音乐盒、声音长卷、诗选、Wi-Fi 星空、版权页 | JS、AOT |
| AtomS3、AtomS3R | `@pocketjs/targets/m5stack-atoms3` | ESP32-S3，无 PSRAM，8 MB flash（AtomS3R：8 MB PSRAM，未使用） | 0.85 英寸 128×128 IPS | [出厂演示](apps/atoms3-factory/README.md)：Wi-Fi、I2C、UART、PWM、ADC、红外和 IMU 功能 | 仅 AOT |

除 AtomS3 外，所有开发板默认使用 JS 模式。AtomS3 只有 512 KB SRAM、无 PSRAM，
QuickJS guest 启动时会耗尽内部 RAM，因此 `m5stackAtomS3` 仅支持 AOT 模式。同一个镜像
可在 AtomS3R 上运行：板级支持在启动时读取芯片封装，切换为 AtomS3R 的引脚、背光与
IMU。使用 ST7735S 屏幕的 AtomS3R 不在支持范围内。

出厂演示依据 M5Stack 的源码复刻：
[M5Tab5-UserDemo](https://github.com/m5stack/M5Tab5-UserDemo)、
[M5StopWatch-UserDemo](https://github.com/m5stack/M5StopWatch-UserDemo)、
[M5CoreP4X-UserDemo](https://github.com/m5stack/M5CoreP4X-UserDemo) 和
[M5AtomS3-UserDemo](https://github.com/m5stack/M5AtomS3-UserDemo)。每个应用的
README 列出了它复刻的出厂界面，以及与出厂固件的全部已知差异。PaperMono 应用不复刻
[M5PaperMono-UserDemo](https://github.com/m5stack/M5PaperMono-UserDemo) 的界面，
其 README 对照列出了两者各有的功能；建议使用 AOT 镜像。

## 应用截图

以下截图由 PocketJS 模拟器按各开发板的分辨率渲染 JS bundle 得到；没有开发板时，
应用会模拟传感器数值。`bun tools/screenshots.ts` 可以重新生成这些截图
（见[无开发板预览](#无开发板预览)）。

### Tab5

| RTC 设置 | I2C 扫描 | Ext.Port1 与 MBUS GPIO 测试 |
| :---: | :---: | :---: |
| <img src="docs/images/tab5-rtc.png" alt="Tab5 RTC 设置窗口" width="280"> | <img src="docs/images/tab5-i2c-scan.png" alt="Tab5 I2C 扫描窗口" width="280"> | <img src="docs/images/tab5-gpio.png" alt="Tab5 GPIO 测试窗口" width="280"> |

### StopWatch

| 启动器 | 经典表盘 | 数字翻滚表盘 |
| :---: | :---: | :---: |
| <img src="docs/images/stopwatch-launcher.png" alt="StopWatch 启动器" width="220"> | <img src="docs/images/stopwatch-watch-classic.png" alt="经典表盘" width="220"> | <img src="docs/images/stopwatch-watch-flow.png" alt="数字翻滚表盘" width="220"> |
| **大数字表盘** | **秒表与计圈** | **幸运转盘** |
| <img src="docs/images/stopwatch-watch-big.png" alt="大数字表盘" width="220"> | <img src="docs/images/stopwatch-stopwatch.png" alt="记录了两圈的秒表" width="220"> | <img src="docs/images/stopwatch-wheel.png" alt="七个选项的幸运转盘" width="220"> |

### StickS3

| 主页 | 弹珠迷宫 | 骰子 | 贪吃蛇 | 水平仪 | 声音计 | 节拍器 |
| :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| <img src="docs/images/sticks3-home.png" alt="StickS3 主页轮播" width="110"> | <img src="docs/images/sticks3-maze.png" alt="弹珠迷宫" width="110"> | <img src="docs/images/sticks3-dice.png" alt="骰子" width="110"> | <img src="docs/images/sticks3-snake.png" alt="贪吃蛇" width="110"> | <img src="docs/images/sticks3-level.png" alt="水平仪" width="110"> | <img src="docs/images/sticks3-sound.png" alt="声音计" width="110"> | <img src="docs/images/sticks3-metronome.png" alt="节拍器" width="110"> |

### CoreP4X

| 功能屏 | POWER | TIMER | MUSIC | IR TX/RX |
| :---: | :---: | :---: | :---: | :---: |
| <img src="docs/images/corep4x-function.png" alt="CoreP4X 功能屏" width="200"> | <img src="docs/images/corep4x-power.png" alt="POWER 窗口" width="200"> | <img src="docs/images/corep4x-timer.png" alt="TIMER 窗口" width="200"> | <img src="docs/images/corep4x-music.png" alt="MUSIC 窗口" width="200"> | <img src="docs/images/corep4x-ir.png" alt="IR TX/RX 窗口" width="200"> |

### PaperMono

| 封面 | 夜间封面 | 池塘 | 迷宫 | 沙漏 |
| :---: | :---: | :---: | :---: | :---: |
| <img src="docs/images/papermono-cover.png" alt="PaperMono 日间封面" width="160"> | <img src="docs/images/papermono-cover-night.png" alt="PaperMono 夜间封面" width="160"> | <img src="docs/images/papermono-pond.png" alt="锦鲤池塘" width="160"> | <img src="docs/images/papermono-labyrinth.png" alt="倾斜迷宫" width="160"> | <img src="docs/images/papermono-hourglass.png" alt="沙漏计时器" width="160"> |
| **音乐盒** | **回声** | **诗选** | **星空** | **版权页** |
| <img src="docs/images/papermono-music-box.png" alt="打孔纸带音乐盒" width="160"> | <img src="docs/images/papermono-echo.png" alt="由声音绘制的长卷" width="160"> | <img src="docs/images/papermono-anthology-moon.png" alt="灯下的李白《静夜思》" width="160"> | <img src="docs/images/papermono-night-sky.png" alt="以星星表示的 Wi-Fi 网络" width="160"> | <img src="docs/images/papermono-colophon.png" alt="板上实时数值与开关" width="160"> |

### AtomS3

| 菜单 | Wi-Fi 扫描 | I2C 扫描 | UART 监视 | PWM | IMU |
| :---: | :---: | :---: | :---: | :---: | :---: |
| <img src="docs/images/atoms3-menu.png" alt="AtomS3 菜单" width="128"> | <img src="docs/images/atoms3-wifi.png" alt="Wi-Fi 扫描" width="128"> | <img src="docs/images/atoms3-i2c.png" alt="I2C 扫描" width="128"> | <img src="docs/images/atoms3-uart.png" alt="UART 监视" width="128"> | <img src="docs/images/atoms3-pwm.png" alt="PWM 输出" width="128"> | <img src="docs/images/atoms3-imu.png" alt="IMU 测试" width="128"> |

## JS 模式与 AOT 模式

两种模式使用同一份 `apps/<board>-*/` 源码，由同一个 PocketJS Rust 核心绘制，
共用 `@pocketjs/targets` 中的板级支持。通过 `POCKET_MODE=js`（默认）或
`POCKET_MODE=aot` 传入 `pocket.host.config.ts` 的 `board.compose({ mode })` 切换模式。

| | JS 模式 | AOT 模式（MicroTS） |
| --- | --- | --- |
| 固件包含什么 | bundle（`.pkb`：JavaScript 与资源包）和 QuickJS 引擎 | MicroTS 由视图和模型生成的 Rust 代码；无 JavaScript 引擎，无 bundle |
| 应用如何运行 | QuickJS 解释执行 bundle；PocketJS 核心负责布局和绘制 | 编译后的应用直接调用 PocketJS 核心 |
| 板级数值与请求（`device.ts`） | `main.tsx` 通过 `@pocketjs/targets/bridge` 接入 `globalThis.pocketDevice` | 自动生成的 AOT 工作区通过生成访问器写入 `device.ts` 字段 |
| 触摸 | 由框架的点击识别器处理 | host 把一次接触转换为对其下方可聚焦视图的按压；无手势和滚动事件 |
| 图片 | 位于 bundle 的资源包中 | 烘焙进 flash；按应用配置在首次绘制时解码（`"in-place"`）或在启动时复制到堆中（`"preload"`） |
| 内存 | QuickJS 堆，有 PSRAM 的开发板从 PSRAM 分配（上限：StickS3 与 PaperMono 4 MiB、StopWatch 6 MiB、CoreP4X 16 MiB、Tab5 24 MiB） | 无 QuickJS 堆；无需 PSRAM |
| 构建 | `pocket build` 编译 bundle 并调用 ESP-IDF 与 `pocket_runtime` 构建 | `POCKET_MODE=aot pocket build` 生成 Rust 与 Cargo 工作区并调用 ESP-IDF 构建 |
| 能否在 PocketJS 模拟器和浏览器 host 中运行 | 能，使用同一个 bundle | 不能；可预览同一份源码的 JS 构建 |

**源码约束。** 为了让两种模式都能构建，应用源码限定在 MicroTS 的准入子集内：
模型是 TypeScript 状态模块，包含带类型的顶层字段和同步函数；视图是符合
[MicroTS Solid 子集](https://github.com/pocket-nexus/pocketjs/blob/397d9577/site/content/docs/microts-solid.md)
的 Solid TSX。拖动、滑动等手势由模型代码实现，读取 host 发布的 `pointerX`、
`pointerY` 和 `pointerDown` 字段，因此在两种模式下行为一致。无需构建固件即可
检查改动是否在子集之内：

```sh
(cd third_party/pocketjs && bun tools/wasm.ts)   # 每个子模块版本执行一次
bun run pocket compile --config apps/stopwatch-factory/pocket.host.config.ts --aot --out /tmp/stopwatch-aot
```

[docs/APP-HOST.md](docs/APP-HOST.md) 说明了 `@pocketjs/targets` 如何生成 ESP-IDF
构建工程、自动链接原生模块以及运行两种模式。

## 烧录发布的固件

每个 [Release](https://github.com/pocket-nexus/m5stack-firmware/releases) 都为
每块开发板的每种模式提供一个合并后的 flash 镜像
`m5stack-firmware-<board>-<js|aot>-<version>.bin`，其中包含 bootloader、分区表和
应用。用 [esptool](https://github.com/espressif/esptool) 写入偏移 0x0：

```sh
esptool --chip esp32p4 write-flash 0x0 m5stack-firmware-tab5-js-v0.1.4.bin       # Tab5
esptool --chip esp32s3 write-flash 0x0 m5stack-firmware-stopwatch-aot-v0.1.4.bin # StopWatch
esptool --chip esp32s3 write-flash 0x0 m5stack-firmware-sticks3-js-v0.1.4.bin    # StickS3
esptool --chip esp32s3 write-flash 0x0 m5stack-firmware-atoms3-aot-v0.1.4.bin    # AtomS3, AtomS3R
esptool --chip esp32p4 write-flash 0x0 m5stack-firmware-corep4x-aot-v0.1.4.bin   # CoreP4X
```

[CHANGELOG.md](CHANGELOG.md) 列出了每个版本的镜像和变更。

## 从源码构建

### 环境要求

| 工具 | 版本 | 用途 |
| --- | --- | --- |
| [ESP-IDF](https://docs.espressif.com/projects/esp-idf/) | `>=6.0,<6.3`（CI 使用 6.2） | 固件 |
| [Bun](https://bun.sh) | `.bun-version` 中的版本 | Pocket CLI、bundle、git hooks |
| 通过 [rustup](https://rustup.rs) 安装的 Rust | 1.98.1，含 `riscv32imafc-unknown-none-elf` 和 `wasm32-unknown-unknown` | ESP32-P4 的 PocketJS 运行时与 AOT 库；MicroTS 布局 oracle（AOT 构建、模拟器） |
| 乐鑫 Rust 工具链 `esp`（[espup](https://github.com/esp-rs/espup)） | Xtensa Rust 1.97.0.0 | ESP32-S3 的 PocketJS 运行时与 AOT 库 |

两种模式都需要 Rust：固件会从子模块源码构建 PocketJS 运行时。构建时会把 Xtensa
工具链当作 rustup 工具链 `esp`（`~/.rustup/toolchains/esp`）来查找，
`espup install --toolchain-version 1.97.0.0` 正是安装到这个位置。

```sh
rustup toolchain install 1.98.1 --target riscv32imafc-unknown-none-elf --target wasm32-unknown-unknown
espup install --toolchain-version 1.97.0.0     # ESP32-S3 开发板需要
```

### 克隆与安装

```sh
git clone --recurse-submodules https://github.com/pocket-nexus/m5stack-firmware.git
cd m5stack-firmware
bun install                 # 安装 @pocketjs/targets、solid-js 与 git hooks
. $IDF_PATH/export.sh
```

### 构建与烧录

| 开发板 | 配置文件 | IDF target | 模式 |
| --- | --- | --- | --- |
| Tab5 | `apps/tab5-factory/pocket.host.config.ts` | `esp32p4` | JS、AOT |
| StopWatch | `apps/stopwatch-factory/pocket.host.config.ts` | `esp32s3` | JS、AOT |
| StickS3 | `apps/sticks3-demos/pocket.host.config.ts` | `esp32s3` | JS、AOT |
| CoreP4X | `apps/corep4x-factory/pocket.host.config.ts` | `esp32p4` | JS、AOT |
| PaperMono、PaperMono Lite | `apps/papermono-factory/pocket.host.config.ts` | `esp32s3` | JS、AOT |
| AtomS3 / AtomS3R | `apps/atoms3-factory/pocket.host.config.ts` | `esp32s3` | 仅 AOT |

构建合并后的 flash 镜像（产物位于 `.pocket-build/<run>/<output>.bin`）：

```sh
# JS 模式（Tab5、StopWatch、StickS3、CoreP4X、PaperMono 默认）
bun run pocket build --config apps/tab5-factory/pocket.host.config.ts --out .pocket-build/tab5-js

# AOT 模式（每个子模块版本首次构建前需生成 wasm 布局 oracle）
(cd third_party/pocketjs && bun tools/wasm.ts)
POCKET_MODE=aot bun run pocket build --config apps/tab5-factory/pocket.host.config.ts --out .pocket-build/tab5-aot

# AtomS3（仅 AOT）
bun run pocket build --config apps/atoms3-factory/pocket.host.config.ts --out .pocket-build/atoms3-aot
```

构建并直接烧录到连接的开发板：

```sh
POCKET_MODE=aot bun run pocket build \
  --config apps/tab5-factory/pocket.host.config.ts \
  --out .pocket-build/tab5-aot \
  --deploy -- --port /dev/cu.usbmodem311201
```

在 `--` 之后附加 `--merged` 可把合并镜像写入偏移 `0x0`（会清空 NVS），附加
`--dry-run` 可只打印 `esptool` 命令而不实际烧录。

## 无开发板预览

JS bundle 可以在 PocketJS 模拟器（wasm 核心）中运行，上面的截图就是这样渲染的：

```sh
(cd third_party/pocketjs && bun tools/wasm.ts)   # 只需一次：构建 wasm 核心
bun tools/screenshots.ts                         # 全部开发板，或指定：tab5 stopwatch sticks3 atoms3 corep4x papermono
```

该工具把每个应用编译到 `.pocket-build/screenshots/`，按预设流程操作界面，
并写出 `docs/images/<board>-<screen>.png`。没有开发板时，各应用会模拟设备数值；
一个替代 host 中 `globalThis.pocketDevice` 的桩对象负责传入流程设定的按键和传感器数值。

## 工作原理

```text
apps/<app>/                    TSX 视图、TS 模型、device.ts、字体、图片
  ├─ pocket.host.config.ts     组合 @pocketjs/targets/<board>.compose(...)
  └─ native/<plugin>/          可选的应用专属 ESP-IDF 组件（Tab5、StopWatch、CoreP4X、PaperMono）
        │
        ▼  bun run pocket build
@pocketjs/targets              生成 ESP-IDF 工程、autolink 钩子、AOT 工作区
  ├─ kits/esp-idf/             pocket_app（JS/AOT host）、pocket_app_aot、esptool 烧录器
  └─ targets/m5stack-<board>/  板级支持（m5_bsp_<board>）、host 入口、外设模块、sdkconfig、分区表
        │
        ▼
third_party/pocketjs/          编译器、MicroTS、Rust UI 核心、ESP-IDF 显示/输入/PPA 驱动
```

- **板级 target（`@pocketjs/targets`）** 打包各开发板的 BSP、显示与输入初始化、
  `sdkconfig.defaults`、分区表、可复用外设模块以及共享的 `pocket_app` /
  `pocket_app_aot` host。
- **应用（`apps/`）** 只保留 TSX/TS 界面、字体、图片以及产品专属原生服务插件
  （`apps/<app>/native/`）。StickS3 与 AtomS3 不含任何本地 C 或 Rust 代码。
- **设备桥**按名称传递数值：原生模块调用 `pocket_bridge_set_*` 发布数值，应用
  读取 `device.ts` 同名字段；应用发送的 `device.request("...")` 字符串自动分发给
  已组合原生模块的 `onRequest` 钩子。

## 仓库结构

```text
apps/                     六个应用（TSX/TS 源码、字体、图片、可选 native/ 插件）
third_party/pocketjs/     PocketJS（git 子模块）
tests/fonts/              每应用字体检查（check.ts、default-fixture/）与图集预算脚本
tools/                    Pocket CLI 启动脚本、格式化、截图、帧剖析工具
docs/                     参考文档与模拟器截图
```

`third_party/pocketjs` 固定在
[pocket-nexus/pocketjs](https://github.com/pocket-nexus/pocketjs) 的提交
`397d9577`。板级 BSP 与 host 运行时通过 `package.json` 从
[pocket-nexus/pocket-targets](https://github.com/pocket-nexus/pocket-targets)
引入。

## 已知限制

- Tab5：没有摄像头预览（摄像头窗口保持黑屏）、Wi-Fi 热点（窗口只显示出厂文字）
  和 USB-A host。
- StopWatch：没有 Wi-Fi station 模式和配网热点（徽章编辑器自带热点）；
  FluidBox 模拟 48 个粒子，出厂固件为 450 个。AOT 镜像的性能比 JS 镜像更好，
  建议使用。
- CoreP4X：不驱动 Wi-Fi（可选的 ESP32-C6 模块，窗口中会说明）和 USB host（USB
  窗口会提示）。
- PaperMono：没有 NFC 扫描、LoRa、TF 卡文件浏览和 NTP。JS 镜像的动态页面只有每秒几帧，
  建议使用 AOT 镜像。
- PocketJS 只在一组固定字号（10 到 54 px）上烘焙字体，因此出厂固件中其他字号的
  文字改用最接近的字号，或用出厂固件的字形位图绘制（[docs/FONTS.md](docs/FONTS.md)）。

## 文档

| 文档 | 内容 |
| --- | --- |
| [docs/STRUCTURE.md](docs/STRUCTURE.md) | 仓库结构与职责划分 |
| [docs/APP-HOST.md](docs/APP-HOST.md) | `@pocketjs/targets` 组合机制、JS 与 AOT 模式、设备桥、帧剖析器 |
| [docs/FONTS.md](docs/FONTS.md) | 各应用的字体、字号与字体图集预算 |
| `apps/<app>/README.md` | 界面、操作、设备桥字段、与出厂固件的差异 |
| [`pocket-nexus/pocket-targets`](https://github.com/pocket-nexus/pocket-targets) | 板级 BSP、引脚定义、host 运行时与跨构建系统模块组合 |

各应用的 README 以及 `docs/` 下的文档为英文。

## 参与贡献

欢迎提交 Issue 和 Pull Request。工程约定见 [AGENTS.md](AGENTS.md)，要点如下：

- 提交信息遵循 Conventional Commits 格式 `type(scope): summary`，scope 为改动的
  目录（如 `feat(stopwatch-factory): ...`）。`bun install` 会安装 git hooks
  （lefthook）：对提交信息运行 commitlint，对暂存的 C/C++ 文件运行 clang-format。
- C 和 C++ 使用 `package.json` 中固定版本的 clang-format 格式化；推送前请运行
  `bun run format:check`。
- 应用源码保持在 MicroTS 子集之内，以保证两种模式都能构建。
- 对 PocketJS 的修改合入上游
  [pocket-nexus/pocketjs](https://github.com/pocket-nexus/pocketjs)；对板级 BSP
  或共享 host 的修改合入
  [pocket-nexus/pocket-targets](https://github.com/pocket-nexus/pocket-targets)。
- Pull Request 需说明验证方式：执行的命令、结果，以及真机运行时的开发板版本。

## 许可证

[MIT](LICENSE)。取自 M5Stack、乐鑫和 Bosch Sensortec 源码的文件保留其原有的
版权与许可证（MIT、Apache-2.0、BSD-2-Clause、BSD-3-Clause）。字体的许可证放在
各自的 `apps/<app>/fonts/` 目录中：Montserrat、Maple Mono、Commissioner、
Paper Mono 和 Abril Fatface（SIL Open Font License 1.1），以及 efont（BSD 风格）。
