import { defineHostConfig } from "@pocketjs/framework/host-config";

// The host contract belongs to the StopWatch program, which embeds this
// application when it is configured with -DSTOPWATCH_APP=pinball.
export default defineHostConfig({
  host: "../../programs/stopwatch/pocket.host.json",
  app: {
    id: "com.pocketnexus.stopwatch.pinball",
    title: "Pinball",
    version: "0.1.0",
    entry: "main.tsx",
    output: "stopwatch-pinball",
    framework: "solid",
    viewport: { fixed: { logical: [466, 466], presentation: "native" } },
    features: ["input.buttons", "input.touch", "text.glyphs.baked", "ui.physics"],
    tickHz: 60,
    aot: true,
    model: "compiled",
  },
});
