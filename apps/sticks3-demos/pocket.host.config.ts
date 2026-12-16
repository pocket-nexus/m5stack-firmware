import { defineHostConfig } from "@pocketjs/framework/host-config";
import {
  m5stackStickS3,
  m5stackStickS3Peripherals,
} from "@pocketjs/targets/m5stack-sticks3";

const mode = process.env.POCKET_MODE === "aot" ? "aot" : "js";

export default defineHostConfig({
  host: m5stackStickS3.compose({
    mode,
    modules: [m5stackStickS3Peripherals],
  }),
  app: {
    id: "com.m5stack.sticks3.demos",
    title: "StickS3 Demos",
    version: "0.2.0",
    entry: "main.tsx",
    output: "sticks3-demos",
    framework: "solid",
    viewport: { fixed: { logical: [135, 240], presentation: "native" } },
    features: ["input.buttons", "text.glyphs.baked"],
    fonts: {
      regular: "fonts/Montserrat-Medium.ttf",
      bold: "fonts/Montserrat-SemiBold.ttf",
    },
    tickHz: 30,
    aot: true,
    model: "compiled",
  },
});
