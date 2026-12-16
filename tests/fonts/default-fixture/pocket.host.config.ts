import { defineHostConfig } from "@pocketjs/framework/host-config";
import { m5stackStickS3 } from "@pocketjs/targets/m5stack-sticks3";

const mode = process.env.POCKET_MODE === "aot" ? "aot" : "js";

export default defineHostConfig({
  host: m5stackStickS3.compose({ mode }),
  app: {
    id: "com.m5stack.fonts.default-fixture",
    title: "Default Fonts Fixture",
    version: "0.1.0",
    entry: "main.tsx",
    output: "default-fixture",
    framework: "solid",
    viewport: { fixed: { logical: [135, 240], presentation: "native" } },
    features: ["input.buttons", "text.glyphs.baked"],
    tickHz: 30,
    aot: true,
    model: "compiled",
  },
});
