import { Show } from "solid-js";
import { Image, Text, View } from "@pocketjs/framework/solid/components";
import type { i32 } from "@pocketjs/framework/solid/std";
import ButtonView from "./ButtonView.tsx";
import HeadView from "./HeadView.tsx";
import ShapesView from "./ShapesView.tsx";
import type { Shape } from "./types";

export default function GlassView(props: { sand: Shape[]; grains: Shape[]; remaining: string; choice: i32; done: boolean }) {
  return (
    <View debugName="Hourglass" class="absolute left-0 top-0 w-[480] h-[800] bg-white overflow-hidden">
      <HeadView title="Hourglass" aside="turn the board over" />
      <ShapesView shapes={props.sand} />
      <ShapesView shapes={props.grains} />
      <View class="absolute left-[112] top-[134] w-[256] h-[512]">
        <Image class="w-[256] h-[512]" src="art/glass.png" />
      </View>
      <Text class="absolute left-[24] top-[122] text-[26px] font-display text-black">{props.remaining}</Text>
      <Text class="absolute left-[24] top-[154] text-sm text-black">to go</Text>
      <Show when={props.done}>
        <View class="absolute left-[150] top-[230] w-[180] h-[60] bg-white border-[3] border-black items-center justify-center">
          <Text class="text-[26px] font-display text-black">Time.</Text>
        </View>
      </Show>
      <Text class="absolute left-[24] top-[664] text-sm text-black">Minutes</Text>
      <ButtonView x={24} y={690} w={80} h={54} label="1" solid={props.choice === 0} />
      <ButtonView x={112} y={690} w={80} h={54} label="3" solid={props.choice === 1} />
      <ButtonView x={200} y={690} w={80} h={54} label="5" solid={props.choice === 2} />
      <ButtonView x={288} y={690} w={80} h={54} label="10" solid={props.choice === 3} />
      <ButtonView x={376} y={690} w={80} h={54} label="25" solid={props.choice === 4} />
    </View>
  );
}
