import { Text, View } from "@pocketjs/framework/solid/components";
import type { i32 } from "@pocketjs/framework/solid/std";

/** One line of the cover's table of contents. */
export default function EntryView(props: { x: i32; y: i32; folio: string; title: string; note: string }) {
  return (
    <View class="absolute left-0 top-0 w-[208] h-[43]" style={{ translateX: props.x, translateY: props.y }}>
      <Text class="absolute left-0 top-[4] text-[26px] font-display text-black">{props.folio}</Text>
      <Text class="absolute left-[28] top-[2] text-base font-bold text-black">{props.title}</Text>
      <Text class="absolute left-[28] top-[21] text-sm text-[#555555]">{props.note}</Text>
      <View class="absolute left-0 top-[42] w-[208] h-[1] bg-[#999999]" />
    </View>
  );
}
