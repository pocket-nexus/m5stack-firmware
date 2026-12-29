import { For, View } from "@pocketjs/framework/solid/components";
import type { i32 } from "@pocketjs/framework/solid/std";
import type { Shape } from "./types";

/** One ridge of the scroll: bars that move left together. */
export default function RidgeView(props: { bars: Shape[]; shift: i32 }) {
  return (
    <View class="absolute left-0 top-0 w-[500] h-[640]" style={{ translateX: props.shift }}>
      <For each={props.bars} by={bar => bar.id}>
        {bar => (
          <View class="absolute left-0 top-0 w-[10]" style={{ translateX: bar().x, translateY: bar().y, height: bar().h, bgColor: bar().color }} />
        )}
      </For>
    </View>
  );
}
