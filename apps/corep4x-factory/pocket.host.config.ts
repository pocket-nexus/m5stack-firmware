import { defineHostConfig } from "@pocketjs/framework/host-config";
import { defineNativeModule } from "@pocketjs/targets/core";
import {
  m5stackCoreP4X,
  m5stackCoreP4XHost,
} from "@pocketjs/targets/m5stack-corep4x";

const corep4xFactoryPlugin = defineNativeModule({
  id: "corep4x-factory-services",
  root: import.meta.dir,
  depends: [m5stackCoreP4XHost],
  espIdf: {
    components: ["native/corep4x_factory"],
    requires: ["corep4x_factory"],
  },
  hooks: {
    headers: ["corep4x_factory_plugin.h"],
    init: "corep4x_factory_plugin_init",
    onAppStart: "corep4x_factory_plugin_on_app_start",
    beforeFrame: "corep4x_factory_plugin_before_frame",
    onRequest: "corep4x_factory_plugin_on_request",
  },
  bridge: {
    fields: [
      "hostAttached",
      "pointerX",
      "pointerY",
      "pointerDown",
      "pm1Ready",
      "pybReady",
      "bootSound",
      "backlight",
      "charge",
      "vbatFiltered",
      "rtcReady",
      "rtcYear",
      "rtcMonth",
      "rtcDay",
      "rtcHour",
      "rtcMinute",
      "rtcSecond",
      "ntpReady",
      "touchVisited",
      "touchPillDark",
      "touchTexture",
      "touchIndicator",
      "imuState",
      "imuTexture",
      "imuMarkers",
      "imuMarker0X",
      "imuMarker0Y",
      "imuMarker1X",
      "imuMarker1Y",
      "recState",
      "recStopping",
      "recPlayStopping",
      "recBusy",
      "recPlayBusy",
      "recSpectrum",
      "recTexture",
      "musicState",
      "musicElapsedMs",
      "musicDurationMs",
      "volume",
      "ethState",
      "pingRunning",
      "pingSummaryTone",
      "irReady",
      "irInitializing",
      "irSending",
      "irResultTone",
      "irFrames",
      "irAddress",
      "irCommand",
      "irRepeat",
      "sdReady",
      "firmwareVersion",
      "gpioConfigError",
      "recDb0",
      "recDb1",
      "recDb2",
      "ethIp",
      "ethGateway",
      "pingRows",
      "pingSummary",
      "irResult",
      "touchStatus",
      "imuError",
      "sdListing",
      "sdPathError",
      "sdStatus",
      "sdFolderSize",
      "sdTestText",
      "musicBars",
      "i2cAddresses",
      "gpioLevels",
    ],
    events: [
      { event: "powerOff", field: "powerOffResults", op: "push" },
      { event: "gpioConfig", field: "gpioConfigs", op: "increment" },
      { event: "i2cScan", field: "i2cResults", op: "push" },
      { event: "sdListed", field: "sdListed", op: "increment" },
      { event: "irNext", field: "irNext", op: "push" },
      { event: "sdTest", field: "sdTests", op: "increment" },
    ],
  },
});

const mode = process.env.POCKET_MODE === "aot" ? "aot" : "js";

export default defineHostConfig({
  host: m5stackCoreP4X.compose({
    mode,
    modules: [corep4xFactoryPlugin],
    aot: {
      images: "preload",
      customValueRust: `        const RAILS: [&str; 8] = [
            "railL3B",
            "railLCD",
            "railAudioIC",
            "railAudioPA",
            "railUSBA",
            "railP4USBC",
            "railGrove",
            "railM5BUS",
        ];
        if let Some(index) = RAILS.iter().position(|name| *name == value.name) {
            let rails = model.device_rails_mut();
            if let Some(rail) = rails.get_mut(index) {
                *rail = value.boolean();
            }
            return true;
        }
        if value.name == "sleepError" {
            model.device_sleepErrors_mut().push(String::from(value.text()));
            return true;
        }`,
    },
  }),
  app: {
    id: "com.m5stack.corep4x.factory",
    title: "M5Stack CoreP4X Factory Demo",
    version: "0.1.0",
    entry: "main.tsx",
    output: "corep4x-factory",
    framework: "solid",
    viewport: { fixed: { logical: [480, 480], presentation: "native" } },
    features: ["input.touch", "text.glyphs.baked"],
    fonts: {
      regular: "fonts/Montserrat-Medium.ttf",
      bold: "fonts/Montserrat-SemiBold.ttf",
    },
    tickHz: 60,
    aot: true,
    model: "compiled",
  },
});
