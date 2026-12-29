import { Show } from "solid-js";
import { Text, View } from "@pocketjs/framework/solid/components";
import type { i32 } from "@pocketjs/framework/solid/std";

/** A flat button. The models test the touches, so it binds no handler. */
export default function ButtonView(props: { x: i32; y: i32; w: i32; h: i32; label: string; solid: boolean }) {
  return (
    <Show
      when={props.solid}
      fallback={
        <View
          class="absolute left-0 top-0 rounded-[6] border-2 border-black bg-white items-center justify-center"
          style={{ translateX: props.x, translateY: props.y, width: props.w, height: props.h }}
        >
          <Text class="text-base font-bold text-black">{props.label}</Text>
        </View>
      }
    >
      <View
        class="absolute left-0 top-0 rounded-[6] bg-black items-center justify-center"
        style={{ translateX: props.x, translateY: props.y, width: props.w, height: props.h }}
      >
        <Text class="text-base font-bold text-white">{props.label}</Text>
      </View>
    </Show>
  );
}
