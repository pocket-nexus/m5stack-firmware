import { Text, View } from "@pocketjs/framework/solid/components";
import { onMount } from "@pocketjs/framework/solid/lifecycle";
import KitImages from "./KitImages.tsx";
import { bestText, cleared, detail, falls, kitIndex, levelText, message, nameText, run, showMessage, timeText } from "./app";

// 466 × 466 panel with rounded corners and a notch at the top centre. The
// diorama engine draws the tray, maze, ball, glass and sparkles in its stage
// under this view; the view holds the HUD only: level and time in the walnut
// band beside the notch, the level's name and best time below the board, and
// a message over the board between runs. The message card stays mounted: a
// hidden card draws at alpha 1/255, because mounting or removing it would
// change the draw list, which the board's presenter repaints whole.
export default function App() {
  onMount(run);
  return (
    <View class="w-[466] h-[466] overflow-hidden">
      <KitImages index={kitIndex()} />
      <View class="absolute left-[70] top-[16] w-[110] h-[36] flex-col justify-center">
        <Text class="text-2xs font-bold text-[#C9A877]">LEVEL</Text>
        <Text class="text-lg font-bold text-white">{levelText()}</Text>
      </View>
      <View class="absolute left-[286] top-[16] w-[110] h-[36] flex-col items-end justify-center">
        <Text class="text-2xs font-bold text-[#C9A877]">TIME</Text>
        <Text class="text-lg font-bold text-white">{timeText()}</Text>
      </View>
      <View class="absolute left-[83] top-[441] w-[300] h-[20] flex-row items-center justify-center">
        <Text class="text-xs font-bold text-[#E8D9BC]">{nameText()}</Text>
        <Text class="text-xs text-[#C9A877]">{`   best ${bestText()}   falls ${falls()}`}</Text>
      </View>
      <View class={showMessage() ? "absolute left-[103] top-[197] w-[260] h-[100] rounded-[18] bg-[#1A120CD8] flex-col items-center justify-center" : "absolute left-[103] top-[197] w-[260] h-[100] rounded-[18] bg-[#1A120C01] flex-col items-center justify-center"}>
        <Text class={showMessage() ? (cleared() ? "text-2xl font-bold text-[#7FE0B2]" : "text-2xl font-bold text-white") : "text-2xl font-bold text-[#FFFFFF01]"}>{message()}</Text>
        <Text class={showMessage() ? "text-sm text-[#E8D9BC]" : "text-sm text-[#E8D9BC01]"}>{detail()}</Text>
      </View>
    </View>
  );
}
