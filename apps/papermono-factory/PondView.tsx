import { Show } from "solid-js";
import { For, Image, Text, View } from "@pocketjs/framework/solid/components";
import type { i32 } from "@pocketjs/framework/solid/std";
import HeadView from "./HeadView.tsx";
import ShapesView from "./ShapesView.tsx";
import type { Shape } from "./types";

// The pond: lily pads, reeds and the poem stand still; koi, ripples and the
// frog move over them.
export default function PondView(props: { koi: Shape[]; rings: Shape[]; frogX: i32; frogY: i32; frogShown: boolean }) {
  return (
    <View debugName="Pond" class="absolute left-0 top-0 w-[480] h-[800] bg-white overflow-hidden">
      <HeadView title="Pond" aside="after Matsuo Bashō, 1686" />
      <Text class="absolute left-[24] top-[126] text-lg text-black">Old pond, standing still.</Text>
      <Text class="absolute left-[54] top-[154] text-lg text-black">One frog goes in.</Text>
      <Text class="absolute left-[84] top-[182] text-lg text-black">Water, speaking.</Text>
      <View class="absolute left-[40] top-[300] w-[56] h-[2] bg-[#bbbbbb]" />
      <View class="absolute left-[120] top-[316] w-[30] h-[2] bg-[#bbbbbb]" />
      <View class="absolute left-[180] top-[268] w-[44] h-[2] bg-[#bbbbbb]" />
      <View class="absolute left-[236] top-[470] w-[38] h-[2] bg-[#bbbbbb]" />
      <View class="absolute left-[60] top-[470] w-[50] h-[2] bg-[#bbbbbb]" />
      <View class="absolute left-[110] top-[486] w-[26] h-[2] bg-[#bbbbbb]" />
      <View class="absolute left-[250] top-[700] w-[60] h-[2] bg-[#bbbbbb]" />
      <View class="absolute left-[300] top-[716] w-[28] h-[2] bg-[#bbbbbb]" />
      <View class="absolute left-[214] top-[560] w-[34] h-[2] bg-[#bbbbbb]" />
      <View class="absolute left-[300] top-[446] w-[40] h-[2] bg-[#bbbbbb]" />
      <View class="absolute left-[44] top-[712] w-[46] h-[2] bg-[#bbbbbb]" />
      <View class="absolute left-[226] top-[300] w-[24] h-[2] bg-[#bbbbbb]" />
      <View class="absolute left-[322] top-[276] w-[128] h-[128]">
        <Image class="w-[128] h-[128]" src="art/pad-large.png" />
      </View>
      <View class="absolute left-[270] top-[350] w-[64] h-[64]">
        <Image class="w-[64] h-[64]" src="art/pad-small.png" />
      </View>
      <View class="absolute left-[24] top-[530] w-[128] h-[128]">
        <Image class="w-[128] h-[128]" src="art/pad-large.png" />
      </View>
      <View class="absolute left-[132] top-[624] w-[64] h-[64]">
        <Image class="w-[64] h-[64]" src="art/pad-small.png" />
      </View>
      <For each={props.rings} by={ring => ring.id}>
        {ring => (
          <View
            class="absolute left-0 top-0 border-2 border-black"
            style={{ translateX: ring().x, translateY: ring().y, width: ring().w, height: ring().h, radius: ring().radius }}
          />
        )}
      </For>
      <ShapesView shapes={props.koi} />
      <View class="absolute left-[356] top-[500] w-[128] h-[256]">
        <Image class="w-[128] h-[256]" src="art/reeds.png" />
      </View>
      <Show when={props.frogShown}>
        <View class="absolute left-0 top-0 w-[64] h-[64]" style={{ translateX: props.frogX, translateY: props.frogY }}>
          <Image class="w-[64] h-[64]" src="art/frog.png" />
        </View>
      </Show>
    </View>
  );
}
