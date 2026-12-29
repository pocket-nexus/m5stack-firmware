import { Text, View } from "@pocketjs/framework/solid/components";

/** Running head of an inner page: its title over a double rule, and one line
 * on the right. */
export default function HeadView(props: { title: string; aside: string }) {
  return (
    <View class="absolute left-[24] top-[24] w-[432] h-[84]">
      <Text class="absolute left-0 top-[14] text-[40px] font-display text-black">{props.title}</Text>
      <View class="absolute left-[200] top-[40] w-[232] h-[24] flex-row justify-end">
        <Text class="text-sm text-black">{props.aside}</Text>
      </View>
      <View class="absolute left-0 top-0 w-[432] h-[4] bg-black" />
      <View class="absolute left-0 top-[74] w-[432] h-[1] bg-black" />
      <View class="absolute left-0 top-[77] w-[432] h-[1] bg-black" />
    </View>
  );
}
