import { Match, Show, Switch } from "solid-js";
import { Image, Text, View } from "@pocketjs/framework/solid/components";
import type { i32 } from "@pocketjs/framework/solid/std";
import HeadView from "./HeadView.tsx";

// The anthology: one poem per spread, the lamp and its cord.
export default function VerseView(props: { poem: i32; pull: i32; lit: i32 }) {
  return (
    <View debugName="Anthology" class="absolute left-0 top-0 w-[480] h-[800] bg-white overflow-hidden">
      <HeadView title="Anthology" aside="pull the cord to read" />
      <View class="absolute left-[328] top-[102] w-[128] h-[64]">
        <Image class="w-[128] h-[64]" src="art/lamp.png" />
      </View>
      <View class="absolute left-[423] top-[146] w-[2] h-[70] bg-black" style={{ translateY: props.pull }} />
      <View class="absolute left-[417] top-[212] w-[14] h-[14] rounded-full bg-black" style={{ translateY: props.pull }} />
      <Show when={props.lit > 0}>
        <View class="absolute left-[391] top-[172] w-[2] h-[14] bg-black" />
        <View class="absolute left-[366] top-[166] w-[2] h-[14] bg-black" style={{ rotate: 40 }} />
        <View class="absolute left-[409] top-[166] w-[2] h-[14] bg-black" style={{ rotate: -40 }} />
      </Show>
      <Switch>
        <Match when={props.poem === 0}>
          <View class="absolute left-[40] top-[180] w-[256] h-[256]">
            <Image class="w-[256] h-[256]" src="art/dandelion.png" />
          </View>
          <Text class="absolute left-[24] top-[470] text-lg text-black">To see a World in a Grain of Sand</Text>
          <Text class="absolute left-[24] top-[500] text-lg text-black">And a Heaven in a Wild Flower,</Text>
          <Text class="absolute left-[24] top-[530] text-lg text-black">Hold Infinity in the palm of your hand</Text>
          <Text class="absolute left-[24] top-[560] text-lg text-black">And Eternity in an hour.</Text>
          <Text class="absolute left-[24] top-[626] text-[26px] font-display text-black">William Blake</Text>
          <Text class="absolute left-[24] top-[660] text-sm text-black">Auguries of Innocence, c. 1803</Text>
        </Match>
        <Match when={props.poem === 1}>
          <View class="absolute left-[24] top-[124] w-[256] h-[512]">
            <Image class="w-[256] h-[512]" src="art/poem-deer.png" />
          </View>
          <Text class="absolute left-[304] top-[470] text-[26px] font-display text-black">Wang Wei</Text>
          <Text class="absolute left-[304] top-[504] text-sm text-black">Deer Fence</Text>
          <Text class="absolute left-[304] top-[524] text-sm text-black">8th century</Text>
          <Text class="absolute left-[24] top-[610] text-base text-black">Hills without people.</Text>
          <Text class="absolute left-[24] top-[634] text-base text-black">Voices, though, from somewhere.</Text>
          <Text class="absolute left-[24] top-[658] text-base text-black">The low sun comes back through the wood</Text>
          <Text class="absolute left-[24] top-[682] text-base text-black">to look at the moss once more.</Text>
        </Match>
        <Match when={props.poem === 2}>
          <View class="absolute left-[24] top-[124] w-[256] h-[512]">
            <Image class="w-[256] h-[512]" src="art/poem-moon.png" />
          </View>
          <Text class="absolute left-[304] top-[470] text-[26px] font-display text-black">Li Bai</Text>
          <Text class="absolute left-[304] top-[504] text-sm text-black">Quiet Night</Text>
          <Text class="absolute left-[304] top-[524] text-sm text-black">8th century</Text>
          <Text class="absolute left-[24] top-[610] text-base text-black">Moonlight at the foot of my bed:</Text>
          <Text class="absolute left-[24] top-[634] text-base text-black">I took it for frost on the floor.</Text>
          <Text class="absolute left-[24] top-[658] text-base text-black">I look up, and there is the moon.</Text>
          <Text class="absolute left-[24] top-[682] text-base text-black">I look down, and there is home.</Text>
        </Match>
        <Match when={props.poem === 3}>
          <View class="absolute left-[24] top-[200] w-[256] h-[256]">
            <Image class="w-[256] h-[256]" src="art/bird.png" />
          </View>
          <Text class="absolute left-[24] top-[470] text-lg text-black">“Hope” is the thing with feathers –</Text>
          <Text class="absolute left-[24] top-[500] text-lg text-black">That perches in the soul –</Text>
          <Text class="absolute left-[24] top-[530] text-lg text-black">And sings the tune without the words –</Text>
          <Text class="absolute left-[24] top-[560] text-lg text-black">And never stops – at all –</Text>
          <Text class="absolute left-[24] top-[626] text-[26px] font-display text-black">Emily Dickinson</Text>
          <Text class="absolute left-[24] top-[660] text-sm text-black">c. 1861</Text>
        </Match>
      </Switch>
      <View class="absolute left-[24] top-[718] w-[432] h-[24] flex-row justify-between items-center">
        <Text class="text-sm text-black">Lamp {props.lit}%</Text>
        <Text class="text-sm text-black">{props.poem + 1} of 4 · tap to turn</Text>
      </View>
    </View>
  );
}
