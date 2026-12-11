import { Text, View } from "@pocketjs/framework/solid/components";
import { onMount } from "@pocketjs/framework/solid/lifecycle";
import KitImages from "./KitImages.tsx";
import { detail, farGames, farPoints, hint, kitIndex, message, nearGames, nearPoints, nearServing, run, showMessage } from "./app";

// 466 × 466 panel with rounded corners and a notch at the top centre. The
// diorama engine draws the court, the net, the ball and the rackets in its
// stage under this view; the view holds the HUD only: the score beside the
// notch (each value in a box of fixed size, so a new score repaints that box
// without moving anything else), the call between points under the notch,
// and a hint line above the bottom edge.
//
// The call card stays mounted: hidden, it is drawn at alpha 1/255. Removing
// it would change the number of draw operations, and the damage tracker
// repaints the whole screen when that number changes; recoloured, it
// repaints its own box.
export default function App() {
  onMount(run);
  return (
    <View class="w-[466] h-[466] overflow-hidden">
      <KitImages index={kitIndex()} />
      <View class="absolute left-[62] top-[12] w-[128] h-[46] rounded-[12] bg-[#16202BB0] flex-row items-center">
        <View class="w-[60] h-[46] flex-col justify-center items-center">
          <Text class={nearServing() ? "text-2xs font-bold text-[#FFD35C]" : "text-2xs font-bold text-[#B9C6D2]"}>{nearServing() ? "YOU •" : "YOU"}</Text>
          <Text class="text-sm font-bold text-white">{`${nearGames()}`}</Text>
        </View>
        <View class="w-[64] h-[46] flex-col justify-center items-center">
          <Text class="text-xl font-bold text-white">{nearPoints()}</Text>
        </View>
      </View>
      <View class="absolute left-[276] top-[12] w-[128] h-[46] rounded-[12] bg-[#2B1A16B0] flex-row items-center">
        <View class="w-[64] h-[46] flex-col justify-center items-center">
          <Text class="text-xl font-bold text-white">{farPoints()}</Text>
        </View>
        <View class="w-[60] h-[46] flex-col justify-center items-center">
          <Text class={nearServing() ? "text-2xs font-bold text-[#D9C2B8]" : "text-2xs font-bold text-[#FFD35C]"}>{nearServing() ? "CPU" : "• CPU"}</Text>
          <Text class="text-sm font-bold text-white">{`${farGames()}`}</Text>
        </View>
      </View>
      <View class={showMessage() ? "absolute left-[93] top-[70] w-[280] h-[78] rounded-[18] bg-[#12161CD0] flex-col items-center justify-center" : "absolute left-[93] top-[70] w-[280] h-[78] rounded-[18] bg-[#12161C01] flex-col items-center justify-center"}>
        <Text class={showMessage() ? "text-2xl font-bold text-[#FFFFFF]" : "text-2xl font-bold text-[#FFFFFF01]"}>{message()}</Text>
        <Text class={showMessage() ? "text-sm text-[#F3DCC2]" : "text-sm text-[#F3DCC201]"}>{detail()}</Text>
      </View>
      <View class="absolute left-[103] top-[432] w-[260] h-[20] flex-row items-center justify-center">
        <Text class="text-xs font-bold text-[#FFF4E3]">{hint()}</Text>
      </View>
    </View>
  );
}
