import { For, Image, Text, View } from "@pocketjs/framework/solid/components";
import ShapesView from "./ShapesView.tsx";
import type { Label, Shape } from "./types";

// The night sky, white on black.
export default function SkyView(props: { dust: Shape[]; stars: Shape[]; names: Label[]; caption: string; looking: boolean }) {
  return (
    <View debugName="NightSky" class="absolute left-0 top-0 w-[480] h-[800] bg-black overflow-hidden">
      <ShapesView shapes={props.dust} />
      <View class="absolute left-[24] top-[24] w-[432] h-[4] bg-white" />
      <Text class="absolute left-[24] top-[38] text-[40px] font-display text-white">Night Sky</Text>
      <View class="absolute left-[240] top-[64] w-[216] h-[24] flex-row justify-end">
        <Text class="text-sm text-white">Wi-Fi in range</Text>
      </View>
      <View class="absolute left-[24] top-[98] w-[432] h-[1] bg-white" />
      <View class="absolute left-[24] top-[101] w-[432] h-[1] bg-white" />
      <View class="absolute left-[336] top-[112] w-[128] h-[128]">
        <Image class="w-[128] h-[128]" src="art/moon-2.png" />
      </View>
      <ShapesView shapes={props.stars} />
      <For each={props.names} by={name => name.id}>
        {name => (
          <View class="absolute left-0 top-0" style={{ translateX: name().x, translateY: name().y }}>
            <Text class="text-sm text-white">{name().text}</Text>
          </View>
        )}
      </For>
      <Text class="absolute left-[24] top-[704] text-base text-white">{props.caption}</Text>
      <View class="absolute left-[316] top-[694] w-[140] h-[44] rounded-[6] border-2 border-white bg-black items-center justify-center">
        <Text class="text-base font-bold text-white">{props.looking ? "..." : "Look again"}</Text>
      </View>
    </View>
  );
}
