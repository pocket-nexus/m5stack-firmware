import { Text, View } from "@pocketjs/framework/solid/components";

/** The foot of every page: the neighbours and the page number. */
export default function FolioView(props: { before: string; folio: string; after: string; night: boolean }) {
  return (
    <View class={props.night ? "absolute left-0 top-[756] w-[480] h-[44] bg-black" : "absolute left-0 top-[756] w-[480] h-[44] bg-white"}>
      <View class={props.night ? "absolute left-[24] top-0 w-[432] h-[1] bg-white" : "absolute left-[24] top-0 w-[432] h-[1] bg-black"} />
      <View class="absolute left-[24] top-[6] w-[432] h-[32] flex-row items-center justify-between">
        <View class="w-[160] flex-row">
          <Text class={props.night ? "text-sm text-white" : "text-sm text-black"}>← {props.before}</Text>
        </View>
        <Text class={props.night ? "text-[26px] font-display text-white" : "text-[26px] font-display text-black"}>{props.folio}</Text>
        <View class="w-[160] flex-row justify-end">
          <Text class={props.night ? "text-sm text-white" : "text-sm text-black"}>{props.after} →</Text>
        </View>
      </View>
    </View>
  );
}
