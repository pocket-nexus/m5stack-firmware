import { Show } from "solid-js";
import { Text, View } from "@pocketjs/framework/solid/components";
import { onMount } from "@pocketjs/framework/solid/lifecycle";
import KitImages from "./KitImages.tsx";
import { ballText, detail, kitIndex, message, multText, notice, run, showMessage } from "./app";

// 466 × 466 panel with rounded corners and a notch at the top centre. The
// diorama engine draws the table, the ball, the flippers, the lamps and the
// score readout in its stage under this view; the view holds the few texts
// that change at events only: one row on the apron (the ball number, a
// notice or the ramp count, the multiplier) and the title or game-over card.
//
// The apron row's texts are never empty: the board's presenter diffs the
// draw list operation by operation and repaints the whole screen when
// operations appear or vanish, so during play only text content changes,
// which repaints the row's box. The card mounts and unmounts at the start
// and the end of a game only.
export default function App() {
  onMount(run);
  return (
    <View class="w-[466] h-[466] overflow-hidden">
      <KitImages index={kitIndex()} />
      <View class="absolute left-[112] top-[446] w-[242] h-[14] flex-row items-center justify-between">
        <Text class="text-2xs font-bold text-[#5B4A7A]">{ballText()}</Text>
        <Text class="text-2xs font-bold text-[#B0507A]">{notice()}</Text>
        <Text class="text-2xs font-bold text-[#5B4A7A]">{multText()}</Text>
      </View>
      <Show when={showMessage()}>
        <View class="absolute left-[103] top-[188] w-[260] h-[84] rounded-[18] bg-[#2A1E3CE0] flex-col items-center justify-center">
          <Text class="text-2xl font-bold text-[#FFD9EC]">{message()}</Text>
          <Text class="text-sm text-[#E6DDF7]">{detail()}</Text>
        </View>
      </Show>
    </View>
  );
}
