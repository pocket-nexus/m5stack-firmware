import { Text, View } from "@pocketjs/framework/solid/components";
import type { i32 } from "@pocketjs/framework/solid/std";
import ButtonView from "./ButtonView.tsx";
import HeadView from "./HeadView.tsx";
import ShapesView from "./ShapesView.tsx";
import type { Shape } from "./types";

// The music box: the strip with its 15 rules, the comb below it, and the
// crank.
export default function BoxView(props: {
  strip: Shape[];
  stripY: i32;
  teeth: Shape[];
  name: string;
  source: string;
  playing: boolean;
  knobX: i32;
  knobY: i32;
}) {
  return (
    <View debugName="MusicBox" class="absolute left-0 top-0 w-[480] h-[800] bg-white overflow-hidden">
      <HeadView title="Music Box" aside="tap to punch" />
      <View class="absolute left-[71] top-[122] w-[1] h-[434] bg-[#cccccc]" />
      <View class="absolute left-[95] top-[122] w-[1] h-[434] bg-[#cccccc]" />
      <View class="absolute left-[119] top-[122] w-[1] h-[434] bg-[#cccccc]" />
      <View class="absolute left-[143] top-[122] w-[1] h-[434] bg-[#cccccc]" />
      <View class="absolute left-[167] top-[122] w-[1] h-[434] bg-[#cccccc]" />
      <View class="absolute left-[191] top-[122] w-[1] h-[434] bg-[#cccccc]" />
      <View class="absolute left-[215] top-[122] w-[1] h-[434] bg-[#cccccc]" />
      <View class="absolute left-[239] top-[122] w-[1] h-[434] bg-[#cccccc]" />
      <View class="absolute left-[263] top-[122] w-[1] h-[434] bg-[#cccccc]" />
      <View class="absolute left-[287] top-[122] w-[1] h-[434] bg-[#cccccc]" />
      <View class="absolute left-[311] top-[122] w-[1] h-[434] bg-[#cccccc]" />
      <View class="absolute left-[335] top-[122] w-[1] h-[434] bg-[#cccccc]" />
      <View class="absolute left-[359] top-[122] w-[1] h-[434] bg-[#cccccc]" />
      <View class="absolute left-[383] top-[122] w-[1] h-[434] bg-[#cccccc]" />
      <View class="absolute left-[407] top-[122] w-[1] h-[434] bg-[#cccccc]" />
      <View class="absolute left-[46] top-[122] w-[3] h-[434] bg-black" />
      <View class="absolute left-[431] top-[122] w-[3] h-[434] bg-black" />
      <View class="absolute left-0 top-[122] w-[480] h-[434] overflow-hidden">
        <View class="absolute left-0 top-[-122] w-[480] h-[800]" style={{ translateY: props.stripY }}>
          <ShapesView shapes={props.strip} />
        </View>
      </View>
      <View class="absolute left-[46] top-[539] w-[388] h-[2] bg-black" />
      <View class="absolute left-[30] top-[556] w-[420] h-[14] bg-black" />
      <ShapesView shapes={props.teeth} />
      <Text class="absolute left-[24] top-[642] text-[26px] font-display text-black">{props.name}</Text>
      <Text class="absolute left-[24] top-[676] text-sm text-black">{props.source}</Text>
      <ButtonView x={24} y={702} w={56} h={44} label="←" solid={false} />
      <ButtonView x={88} y={702} w={56} h={44} label="→" solid={false} />
      <ButtonView x={152} y={702} w={132} h={44} label={props.playing ? "Stop" : "Play"} solid={true} />
      <View class="absolute left-[346] top-[646] w-[96] h-[96] rounded-full bg-black" />
      <View class="absolute left-[350] top-[650] w-[88] h-[88] rounded-full bg-white" />
      <View class="absolute left-[386] top-[686] w-[16] h-[16] rounded-full bg-black" />
      <View class="absolute left-[-13] top-[-13] w-[26] h-[26] rounded-full bg-black" style={{ translateX: props.knobX, translateY: props.knobY }} />
    </View>
  );
}
