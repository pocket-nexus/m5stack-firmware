import { defineHostConfig } from "@pocketjs/framework/host-config";
import { defineNativeModule } from "@pocketjs/targets/core";
import {
  m5stackStopwatch,
  m5stackStopwatchHost,
} from "@pocketjs/targets/m5stack-stopwatch";

const stopwatchFactoryPlugin = defineNativeModule({
  id: "stopwatch-factory-services",
  root: import.meta.dir,
  depends: [m5stackStopwatchHost],
  espIdf: {
    components: ["native/stopwatch_factory"],
    requires: ["stopwatch_factory"],
    sdkconfig: [
      "CONFIG_HTTPD_MAX_REQ_HDR_LEN=1024",
      "CONFIG_HTTPD_MAX_URI_LEN=512",
      "CONFIG_HTTPD_ERR_RESP_NO_DELAY=y",
      "CONFIG_FATFS_LFN_HEAP=y",
      "CONFIG_FATFS_MAX_LFN=255",
      "CONFIG_FATFS_ALLOC_PREFER_EXTRAM=y",
      "CONFIG_WL_SECTOR_SIZE_4096=y",
      "CONFIG_SPIRAM_TRY_ALLOCATE_WIFI_LWIP=y",
      "CONFIG_LWIP_DHCPS=y",
    ],
  },
  hooks: {
    headers: ["stopwatch_factory_plugin.h"],
    init: "stopwatch_factory_plugin_init",
    onAppStart: "stopwatch_factory_plugin_on_app_start",
    beforeFrame: "stopwatch_factory_plugin_before_frame",
    onRequest: "stopwatch_factory_plugin_on_request",
    buttons: "stopwatch_factory_plugin_buttons",
  },
  bridge: {
    fields: [
      "year",
      "month",
      "day",
      "weekday",
      "hour",
      "minute",
      "second",
      "batteryLevel",
      "charging",
      "pointerDown",
      "pointerX",
      "pointerY",
      "keyA",
      "keyB",
      "accelX",
      "accelY",
      "accelZ",
      "gyroX",
      "gyroY",
      "gyroZ",
      "spectrum",
      "peakHz",
      "brightness",
      "volume",
      "buttonSfx",
      "buttonVibrate",
      "wifiEnabled",
      "guideLaunchCount",
      "alarmHours",
      "alarmMinutes",
      "alarmEnabled",
      "badgeSlots",
      "badgeActive",
      "apSsid",
      "apMessage",
      "badgeCanvas",
      "badgeTexture",
    ],
    events: [{ event: "badgeClosed", field: "badgeClosed", op: "increment" }],
  },
});

const mode = process.env.POCKET_MODE === "aot" ? "aot" : "js";

export default defineHostConfig({
  host: m5stackStopwatch.compose({
    mode,
    modules: [stopwatchFactoryPlugin],
    aot: {
      images: "in-place",
      textureBudget: 2 * 1024 * 1024,
      customValueRust: `        if value.name == "uptimeMs" {
            *model.device_uptimeMs_mut() = value.number();
            *model.device_bridged_mut() = true;
            return true;
        }`,
    },
  }),
  app: {
    id: "com.m5stack.stopwatch.factory",
    title: "StopWatch",
    version: "0.1.0",
    entry: "main.tsx",
    output: "stopwatch-factory",
    framework: "solid",
    viewport: { fixed: { logical: [466, 466], presentation: "native" } },
    features: ["input.buttons", "input.touch", "text.glyphs.baked"],
    fonts: {
      regular: "fonts/Montserrat-Medium.ttf",
      bold: "fonts/Montserrat-SemiBold.ttf",
    },
    tickHz: 60,
    aot: true,
    model: "compiled",
  },
});
