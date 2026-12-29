import { For, View } from "@pocketjs/framework/solid/components";
import type { Shape } from "./types";

/** Filled shapes at page positions, painted in list order. */
export default function ShapesView(props: { shapes: Shape[] }) {
  return (
    <View class="absolute left-0 top-0 w-[480] h-[800]">
      <For each={props.shapes} by={shape => shape.id}>
        {shape => (
          <View
            class="absolute left-0 top-0"
            style={{
              translateX: shape().x,
              translateY: shape().y,
              width: shape().w,
              height: shape().h,
              radius: shape().radius,
              rotate: shape().turn,
              bgColor: shape().color,
            }}
          />
        )}
      </For>
    </View>
  );
}
