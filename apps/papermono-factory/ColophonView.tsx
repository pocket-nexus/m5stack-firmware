import { Show } from "solid-js";
import { For, Text, View } from "@pocketjs/framework/solid/components";
import type { i32 } from "@pocketjs/framework/solid/std";
import ButtonView from "./ButtonView.tsx";
import HeadView from "./HeadView.tsx";
import SetClockView from "./SetClockView.tsx";
import type { Fact } from "./types";

export default function ColophonView(props: {
  facts: Fact[];
  light: i32;
  led: string;
  sound: boolean;
  setting: boolean;
  fields: string[];
}) {
  return (
    <View debugName="Colophon" class="absolute left-0 top-0 w-[480] h-[800] bg-white overflow-hidden">
      <HeadView title="Colophon" aside="read live" />
      <View class="absolute left-[24] top-[114] w-[432] h-[306] flex-col">
        <For each={props.facts} by={fact => fact.id}>
          {fact => (
            <View class="w-[432] h-[34] flex-col">
              <View class="w-[432] h-[33] flex-row items-center justify-between">
                <Text class="text-sm text-black">{fact().name}</Text>
                <Text class="text-base font-bold text-black">{fact().value}</Text>
              </View>
              <View class="w-[432] h-[1] bg-[#999999]" />
            </View>
          )}
        </For>
      </View>
      <Text class="absolute left-[24] top-[430] text-sm text-black">Set in Paper Mono, Abril Fatface and</Text>
      <Text class="absolute left-[24] top-[450] text-sm text-black">Ma Shan Zheng. Runs on PocketJS.</Text>
      <Show
        when={props.setting}
        fallback={
          <View class="absolute left-0 top-[496] w-[480] h-[256]">
            <ButtonView x={24} y={4} w={208} h={54} label={`Front light ${props.light}%`} solid={props.light > 0} />
            <ButtonView x={248} y={4} w={208} h={54} label={`LED ${props.led}`} solid={props.led !== "off"} />
            <ButtonView x={24} y={68} w={208} h={54} label={props.sound ? "Sound on" : "Sound off"} solid={props.sound} />
            <ButtonView x={248} y={68} w={208} h={54} label="Set the clock" solid={false} />
            <ButtonView x={24} y={132} w={208} h={54} label="Gray chart" solid={false} />
            <ButtonView x={248} y={132} w={208} h={54} label="Clean the panel" solid={false} />
            <ButtonView x={24} y={196} w={208} h={54} label="Restart" solid={false} />
            <ButtonView x={248} y={196} w={208} h={54} label="Power off" solid={false} />
          </View>
        }
      >
        <SetClockView fields={props.fields} />
      </Show>
    </View>
  );
}
