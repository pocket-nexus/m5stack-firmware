import { defineHostConfig } from "@pocketjs/framework/host-config";
import { defineNativeModule } from "@pocketjs/targets/core";
import { m5stackPaperMono, m5stackPaperMonoHost } from "@pocketjs/targets/m5stack-papermono";

// Clock, accelerometer, microphone, RGB LED, Wi-Fi scan, card detect and NVS:
// what the target's drivers do not cover (native/papermono_factory/).
const papermonoFactory = defineNativeModule({
  id: "papermono-factory-peripherals",
  root: import.meta.dir,
  depends: [m5stackPaperMonoHost],
  espIdf: {
    components: ["native/papermono_factory"],
    requires: ["papermono_factory"],
    sdkconfig: [
      "CONFIG_SPIRAM_TRY_ALLOCATE_WIFI_LWIP=y",
      // 14 network names in one text; the drivers and the plugin publish
      // about 40 values.
      "CONFIG_POCKET_BRIDGE_TEXT_MAX=512",
      "CONFIG_POCKET_BRIDGE_SLOTS=64",
    ],
  },
  hooks: {
    headers: ["papermono_factory_plugin.h"],
    init: "papermono_factory_plugin_init",
    beforeFrame: "papermono_factory_plugin_before_frame",
    onRequest: "papermono_factory_plugin_on_request",
  },
  bridge: {
    fields: [
      "bridged",
      "uptimeMs",
      "seed",
      "key1",
      "key2",
      "rtcOk",
      "year",
      "month",
      "day",
      "hour",
      "minute",
      "second",
      "imuOk",
      "accelX",
      "accelY",
      "accelZ",
      "micOn",
      "micDb",
      "wifiScans",
      "wifiNames",
      "wifiRssi",
      "external",
      "sdCard",
      "variant",
      "store",
    ],
  },
});

const mode = process.env.POCKET_MODE === "aot" ? "aot" : "js";

export default defineHostConfig({
  host: m5stackPaperMono.compose({
    mode,
    modules: [papermonoFactory],
  }),
  app: {
    id: "com.m5stack.papermono.factory",
    title: "Paper Mono",
    version: "0.1.0",
    entry: "main.tsx",
    output: "papermono-factory",
    framework: "solid",
    viewport: { fixed: { logical: [480, 800], presentation: "native" } },
    features: ["input.touch", "input.buttons", "text.glyphs.baked"],
    fonts: {
      regular: "fonts/PaperMono-Regular.ttf",
      bold: "fonts/PaperMono-Bold.ttf",
      faces: { display: "fonts/AbrilFatface-Regular.ttf" },
      slots: [
        { slot: 24, px: 40, face: "display" },
        { slot: 25, px: 26, face: "display" },
      ],
    },
    tickHz: 30,
    aot: true,
    model: "compiled",
  },
});
