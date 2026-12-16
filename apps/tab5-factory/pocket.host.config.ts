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
  app: {
    id: "com.m5stack.tab5.factory",
    title: "M5Stack Tab5 Factory Demo",
    version: "0.1.0",
    entry: "main.tsx",
    output: "tab5-factory",
    framework: "solid",
    viewport: { fixed: { logical: [640, 360], presentation: "native" } },
    features: ["input.touch", "text.glyphs.baked"],
    fonts: {
      regular: "fonts/Montserrat-Medium.ttf",
      bold: "fonts/Montserrat-SemiBold.ttf",
    },
    tickHz: 30,
    aot: true,
    model: "compiled",
  },
});
