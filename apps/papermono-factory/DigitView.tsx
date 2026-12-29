import { Image, View } from "@pocketjs/framework/solid/components";
import type { i32 } from "@pocketjs/framework/solid/std";

/** One digit of the cover's clock, 128 px square. */
export default function DigitView(props: { x: i32; value: i32 }) {
  return (
    <View class="absolute left-0 top-[162] w-[128] h-[128]" style={{ translateX: props.x }}>
      <Image
        class="w-[128] h-[128]"
        src={
          props.value === 0
            ? "art/digit-0.png"
            : props.value === 1
              ? "art/digit-1.png"
              : props.value === 2
                ? "art/digit-2.png"
                : props.value === 3
                  ? "art/digit-3.png"
                  : props.value === 4
                    ? "art/digit-4.png"
                    : props.value === 5
                      ? "art/digit-5.png"
                      : props.value === 6
                        ? "art/digit-6.png"
                        : props.value === 7
                          ? "art/digit-7.png"
                          : props.value === 8
                            ? "art/digit-8.png"
                            : "art/digit-9.png"
        }
      />
    </View>
  );
}
