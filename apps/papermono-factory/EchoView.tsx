import { Image, Text, View } from "@pocketjs/framework/solid/components";
import type { i32 } from "@pocketjs/framework/solid/std";
import HeadView from "./HeadView.tsx";
import RidgeView from "./RidgeView.tsx";
import ShapesView from "./ShapesView.tsx";
import type { Shape } from "./types";

export default function EchoView(props: {
  ridge0: Shape[];
  ridge1: Shape[];
  ridge2: Shape[];
  ridge3: Shape[];
  shift0: i32;
  shift1: i32;
  shift2: i32;
  shift3: i32;
  birds: Shape[];
  caption: string;
}) {
  return (
    <View debugName="Echo" class="absolute left-0 top-0 w-[480] h-[800] bg-white overflow-hidden">
      <HeadView title="Echo" aside="hum, talk, clap" />
      <View class="absolute left-[318] top-[136] w-[128] h-[128]">
        <Image class="w-[128] h-[128]" src="art/sun.png" />
      </View>
      <RidgeView bars={props.ridge0} shift={props.shift0} />
      <RidgeView bars={props.ridge1} shift={props.shift1} />
      <RidgeView bars={props.ridge2} shift={props.shift2} />
      <RidgeView bars={props.ridge3} shift={props.shift3} />
      <ShapesView shapes={props.birds} />
      <Text class="absolute left-[24] top-[668] text-lg text-black">{props.caption}</Text>
      <Text class="absolute left-[24] top-[700] text-sm text-black">The louder, the higher the hills.</Text>
      <View class="absolute left-[392] top-[664] w-[64] h-[64]">
        <Image class="w-[64] h-[64]" src="art/seal.png" />
      </View>
    </View>
  );
}
