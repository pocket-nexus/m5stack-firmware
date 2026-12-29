import { Image, Text, View } from "@pocketjs/framework/solid/components";
import type { i32 } from "@pocketjs/framework/solid/std";
import MoonView from "./MoonView.tsx";

/** The poster that stays on the panel when the board is off. */
export default function NightView(props: { phase: i32; date: string }) {
  return (
    <View debugName="GoodNight" class="absolute left-0 top-0 w-[480] h-[800] bg-black overflow-hidden">
      <View class="absolute left-[80] top-[120] w-[3] h-[3] bg-white" />
      <View class="absolute left-[380] top-[96] w-[3] h-[3] bg-white" />
      <View class="absolute left-[416] top-[236] w-[2] h-[2] bg-white" />
      <View class="absolute left-[60] top-[270] w-[2] h-[2] bg-white" />
      <View class="absolute left-[130] top-[60] w-[2] h-[2] bg-white" />
      <View class="absolute left-[330] top-[320] w-[2] h-[2] bg-white" />
      <View class="absolute left-[176] top-[150] w-[128] h-[128]">
        <MoonView phase={props.phase} />
      </View>
      <View class="absolute left-[-16] top-[320] w-[512] h-[128]">
        <Image class="w-[512] h-[128]" src="art/farewell.png" />
      </View>
      <View class="absolute left-0 top-[440] w-[480] h-[24] flex-col items-center">
        <Text class="text-base text-white">{props.date}</Text>
      </View>
      <View class="absolute left-[-16] top-[500] w-[512] h-[256]">
        <Image class="w-[512] h-[256]" src="art/hills-night.png" />
      </View>
      <View class="absolute left-0 top-[752] w-[480] h-[48] bg-[#dddddd]" />
      <View class="absolute left-[300] top-[572] w-[128] h-[128]">
        <Image class="w-[128] h-[128]" src="art/cat-sleep.png" />
      </View>
      <View class="absolute left-0 top-[764] w-[480] h-[24] flex-col items-center">
        <Text class="text-sm text-black">Press the red button to wake me.</Text>
      </View>
    </View>
  );
}
