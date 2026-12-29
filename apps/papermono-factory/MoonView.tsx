import { Image } from "@pocketjs/framework/solid/components";
import type { i32 } from "@pocketjs/framework/solid/std";

/** The moon in one of eight phases, 0 (new) to 7. */
export default function MoonView(props: { phase: i32 }) {
  return (
    <Image
      class="w-[128] h-[128]"
      src={
        props.phase === 0
          ? "art/moon-0.png"
          : props.phase === 1
            ? "art/moon-1.png"
            : props.phase === 2
              ? "art/moon-2.png"
              : props.phase === 3
                ? "art/moon-3.png"
                : props.phase === 4
                  ? "art/moon-4.png"
                  : props.phase === 5
                    ? "art/moon-5.png"
                    : props.phase === 6
                      ? "art/moon-6.png"
                      : "art/moon-7.png"
      }
    />
  );
}
