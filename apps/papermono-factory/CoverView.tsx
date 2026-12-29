import { Show } from "solid-js";
import { Image, Text, View } from "@pocketjs/framework/solid/components";
import type { i32 } from "@pocketjs/framework/solid/std";
import DigitView from "./DigitView.tsx";
import EntryView from "./EntryView.tsx";
import MoonView from "./MoonView.tsx";

// The cover: masthead, dateline, the time, the landscape with the sun or the
// moon of the hour and the cat, and the table of contents.
export default function CoverView(props: {
  issue: string;
  date: string;
  battery: string;
  digits: i32[];
  night: boolean;
  orbX: i32;
  orbY: i32;
  phase: i32;
  phaseText: string;
  cat: i32;
  lookX: i32;
  lookY: i32;
  catSpeaks: boolean;
}) {
  return (
    <View debugName="Cover" class="absolute left-0 top-0 w-[480] h-[800] bg-white">
      <View class="absolute left-[24] top-[20] w-[432] h-[4] bg-black" />
      <View class="absolute left-[-16] top-[14] w-[512] h-[128]">
        <Image class="w-[512] h-[128]" src="art/masthead.png" />
      </View>
      <View class="absolute left-[24] top-[122] w-[432] h-[1] bg-black" />
      <View class="absolute left-[24] top-[128] w-[432] h-[20] flex-row justify-between items-center">
        <Text class="text-sm text-black">{props.issue}</Text>
        <Text class="text-sm font-bold text-black">{props.date}</Text>
        <Text class="text-sm text-black">{props.battery}</Text>
      </View>
      <View class="absolute left-[24] top-[151] w-[432] h-[1] bg-black" />
      <View class="absolute left-[24] top-[154] w-[432] h-[1] bg-black" />

      <DigitView x={10} value={props.digits[0] ?? 0} />
      <DigitView x={110} value={props.digits[1] ?? 0} />
      <DigitView x={242} value={props.digits[2] ?? 0} />
      <DigitView x={342} value={props.digits[3] ?? 0} />
      <View class="absolute left-[230] top-[204] w-[20] h-[20] rounded-full bg-black" />
      <View class="absolute left-[230] top-[260] w-[20] h-[20] rounded-full bg-black" />

      <View class={props.night ? "absolute left-0 top-[302] w-[480] h-[264] bg-black overflow-hidden" : "absolute left-0 top-[302] w-[480] h-[264] bg-white overflow-hidden"}>
        <Show when={props.night}>
          <View class="absolute left-[40] top-[44] w-[3] h-[3] bg-white" />
          <View class="absolute left-[84] top-[62] w-[2] h-[2] bg-white" />
          <View class="absolute left-[142] top-[20] w-[2] h-[2] bg-white" />
          <View class="absolute left-[168] top-[46] w-[3] h-[3] bg-white" />
          <View class="absolute left-[214] top-[22] w-[2] h-[2] bg-white" />
          <View class="absolute left-[262] top-[58] w-[2] h-[2] bg-white" />
          <View class="absolute left-[304] top-[16] w-[3] h-[3] bg-white" />
          <View class="absolute left-[352] top-[48] w-[2] h-[2] bg-white" />
          <View class="absolute left-[398] top-[26] w-[2] h-[2] bg-white" />
          <View class="absolute left-[442] top-[60] w-[3] h-[3] bg-white" />
          <Text class="absolute left-[24] top-[8] text-sm text-white">{props.phaseText}</Text>
        </Show>
        <View class="absolute left-[-64] top-[-64] w-[128] h-[128]" style={{ translateX: props.orbX, translateY: props.orbY }}>
          <Show when={props.night} fallback={<Image class="w-[128] h-[128]" src="art/sun.png" />}>
            <MoonView phase={props.phase} />
          </Show>
        </View>
        <View class="absolute left-[-16] top-[8] w-[512] h-[256]">
          <Image class="w-[512] h-[256]" src={props.night ? "art/hills-night.png" : "art/hills-day.png"} />
        </View>
        <View class="absolute left-[326] top-[54] w-[128] h-[128]">
          <Image class="w-[128] h-[128]" src={props.cat === 0 ? "art/cat-sit.png" : props.cat === 1 ? "art/cat-happy.png" : "art/cat-sleep.png"} />
          <Show when={props.cat === 0}>
            <View class="absolute left-[48] top-[35] w-[8] h-[8] rounded-full bg-black" style={{ translateX: props.lookX, translateY: props.lookY }} />
            <View class="absolute left-[72] top-[35] w-[8] h-[8] rounded-full bg-black" style={{ translateX: props.lookX, translateY: props.lookY }} />
          </Show>
        </View>
        <Show when={props.catSpeaks}>
          <View class="absolute left-[252] top-[66] w-[76] h-[28] rounded-[14] border-2 border-black bg-white items-center justify-center">
            <Text class="text-sm font-bold text-black">{props.night ? "z z z" : "prrrr"}</Text>
          </View>
        </Show>
      </View>
      <View class="absolute left-0 top-[566] w-[480] h-[3] bg-black" />

      <EntryView x={24} y={578} folio="2" title="Pond" note="koi that follow you" />
      <EntryView x={24} y={621} folio="3" title="Labyrinth" note="tilt to roll" />
      <EntryView x={24} y={664} folio="4" title="Hourglass" note="turn it over" />
      <EntryView x={24} y={707} folio="5" title="Music Box" note="punch a tune" />
      <EntryView x={248} y={578} folio="6" title="Echo" note="sound paints hills" />
      <EntryView x={248} y={621} folio="7" title="Anthology" note="poems and a lamp" />
      <EntryView x={248} y={664} folio="8" title="Night Sky" note="Wi-Fi as stars" />
      <EntryView x={248} y={707} folio="9" title="Colophon" note="parts and switches" />
    </View>
  );
}
