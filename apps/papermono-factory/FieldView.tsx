import { Text, View } from "@pocketjs/framework/solid/components";
import type { i32 } from "@pocketjs/framework/solid/std";
import ButtonView from "./ButtonView.tsx";

/** One field of the clock with its steps up and down. */
export default function FieldView(props: { x: i32; label: string; value: string }) {
  return (
    <View class="absolute left-0 top-0 w-[80] h-[206]" style={{ translateX: props.x }}>
      <View class="absolute left-0 top-[10] w-[80] h-[20] flex-col items-center">
        <Text class="text-sm text-black">{props.label}</Text>
      </View>
      <ButtonView x={0} y={34} w={80} h={56} label="+" solid={false} />
      <View class="absolute left-0 top-[94] w-[80] h-[46] items-center justify-center">
        <Text class="text-[26px] font-display text-black">{props.value}</Text>
      </View>
      <ButtonView x={0} y={144} w={80} h={56} label="–" solid={false} />
    </View>
  );
}
