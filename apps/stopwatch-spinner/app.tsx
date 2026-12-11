import { Show } from "solid-js";
import { For, Image, Text, View } from "@pocketjs/framework/solid/components";
import { onMount } from "@pocketjs/framework/solid/lifecycle";
import SpinnerFrame from "./SpinnerFrame.tsx";
import { bestFlash, bestText, frameIndex, hint, lit, rpmText, run, ticks, turnsText } from "./app";

// 466 × 466 round panel. The spinner's frames are 256 px squares centred on
// the panel; the hub picture lies over them and does not turn. Only the
// frame box changes every frame, so a frame repaints and sends that box.
export default function App() {
  onMount(run);
  return (
    <View class="w-[466] h-[466] bg-black overflow-hidden">
      <For each={ticks()} by={tick => tick.id}>
        {tick => (
          <View
            class={
              tick().id < lit()
                ? tick().id < 40
                  ? "absolute left-[231] top-[6] w-[4] h-[14] bg-[#2F8CFF]"
                  : tick().id < 52
                    ? "absolute left-[231] top-[6] w-[4] h-[14] bg-[#7FE3FF]"
                    : "absolute left-[231] top-[6] w-[4] h-[14] bg-[#FFB341]"
                : "absolute left-[231] top-[6] w-[4] h-[14] bg-[#1B2232]"
            }
            style={{ rotate: tick().angle, originY: 15.714285 }}
          />
        )}
      </For>
      <View class="absolute left-0 top-[44] w-[466] h-[44] items-center justify-center">
        <Text class="text-4xl font-bold text-white">{rpmText()}</Text>
      </View>
      <View class="absolute left-0 top-[86] w-[466] h-[16] items-center justify-center">
        <Text class="text-xs font-bold text-[#6F7C93]">RPM</Text>
      </View>
      <View class="absolute left-[105] top-[105] w-[256] h-[256]">
        <SpinnerFrame index={frameIndex()} />
        <Image class="absolute left-[64] top-[64] w-[128] h-[128]" src="images/hub.png" />
      </View>
      <View class="absolute left-[113] top-[366] w-[120] h-[44] flex-col items-center justify-center">
        <Text class="text-xl font-bold text-white">{turnsText()}</Text>
        <Text class="text-2xs font-bold text-[#6F7C93]">SPINS</Text>
      </View>
      <View class="absolute left-[233] top-[366] w-[120] h-[44] flex-col items-center justify-center">
        <Text class="text-xl font-bold text-white">{bestText()}</Text>
        <Text class={bestFlash() ? "text-2xs font-bold text-[#FFB341]" : "text-2xs font-bold text-[#6F7C93]"}>
          {bestFlash() ? "NEW BEST" : "BEST RPM"}
        </Text>
      </View>
      <Show when={hint()}>
        <View class="absolute left-0 top-[414] w-[466] h-[20] items-center justify-center">
          <Text class="text-sm text-[#8C97AB]">Flick to spin</Text>
        </View>
      </Show>
    </View>
  );
}
