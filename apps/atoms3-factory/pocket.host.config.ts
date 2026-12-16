import { defineHostConfig } from "@pocketjs/framework/host-config";
import {
  m5stackAtomS3,
  m5stackAtomS3Peripherals,
} from "@pocketjs/targets/m5stack-atoms3";

export default defineHostConfig({
  host: m5stackAtomS3.compose({
    modules: [m5stackAtomS3Peripherals],
    aot: {
      customValueRust: `        let ssid = match value.name {
            "wifi1" => Some(0),
            "wifi2" => Some(1),
            "wifi3" => Some(2),
            "wifi4" => Some(3),
            "wifi5" => Some(4),
            _ => None,
        };
        if let Some(index) = ssid {
            let ssids = model.device_wifiSsids_mut();
            if let Some(slot) = ssids.get_mut(index) {
                *slot = String::from(value.text());
            }
            return true;
        }
        match value.name {
            "imu" => *model.device_imuSamples_mut() += 1,
            "adc" => *model.device_adcSamples_mut() += 1,
            _ => {}
        }`,
      customEventRust: `        if event.name == "wifiDone" {
            *model.device_wifiCount_mut() = event.number() as i32;
            *model.device_wifiDone_mut() += 1;
            return true;
        }`,
    },
  }),
  app: {
    id: "com.m5stack.atoms3.factory",
    title: "AtomS3 Factory Demo",
    version: "0.1.0",
    entry: "main.tsx",
    output: "atoms3-factory",
    framework: "solid",
    viewport: { logical: [128, 128], presentation: "native" },
    features: ["input.buttons", "text.glyphs.baked"],
    fonts: {
      regular: "fonts/EfontBiwidth16-Regular.ttf",
      bold: "fonts/EfontBiwidth16-Bold.ttf",
      mono: "fonts/EfontBiwidth12-Regular.ttf",
    },
    aot: true,
    model: "compiled",
    tickHz: 30,
  },
});
