// Generated from kit/kit.json (bake/README.md). One hidden <Image> whose
// source is a balanced ternary over every kit image, so the JS bundle and the
// AOT build embed each picture the scene names by path (scene.ts); the
// diorama engine draws them, this node never shows.
import { Image } from "@pocketjs/framework/solid/components";
import type { i32 } from "@pocketjs/framework/solid/std";
export default function KitImages(props: { index: i32 }) {
  return (
    <Image
      class="absolute left-[-64] top-[-64] w-[1] h-[1]"
      src={
        props.index < 18
        ? props.index < 9
        ? props.index < 4
        ? props.index < 2
        ? props.index < 1
        ? "kit/ball_albedo.png"
        : "kit/ball_diffuse.png"
        : props.index < 3
        ? "kit/ball_normal.png"
        : "kit/ball_shadow.png"
        : props.index < 6
        ? props.index < 5
        ? "kit/ball_spec.png"
        : "kit/gem_00.png"
        : props.index < 7
        ? "kit/gem_01.png"
        : props.index < 8
        ? "kit/gem_02.png"
        : "kit/gem_03.png"
        : props.index < 13
        ? props.index < 11
        ? props.index < 10
        ? "kit/gem_04.png"
        : "kit/gem_05.png"
        : props.index < 12
        ? "kit/gem_06.png"
        : "kit/gem_07.png"
        : props.index < 15
        ? props.index < 14
        ? "kit/gem_08.png"
        : "kit/gem_09.png"
        : props.index < 16
        ? "kit/gem_10.png"
        : props.index < 17
        ? "kit/gem_11.png"
        : "kit/gem_12.png"
        : props.index < 27
        ? props.index < 22
        ? props.index < 20
        ? props.index < 19
        ? "kit/gem_13.png"
        : "kit/gem_14.png"
        : props.index < 21
        ? "kit/gem_15.png"
        : "kit/glass.png"
        : props.index < 24
        ? props.index < 23
        ? "kit/goal.png"
        : "kit/hole.png"
        : props.index < 25
        ? "kit/hole_rim.png"
        : props.index < 26
        ? "kit/post_shadow.png"
        : "kit/post_top.png"
        : props.index < 31
        ? props.index < 29
        ? props.index < 28
        ? "kit/spark_gold.png"
        : "kit/spark_teal.png"
        : props.index < 30
        ? "kit/spark_white.png"
        : "kit/start.png"
        : props.index < 33
        ? props.index < 32
        ? "kit/tray.png"
        : "kit/wall_h_shadow.png"
        : props.index < 34
        ? "kit/wall_h_top.png"
        : props.index < 35
        ? "kit/wall_v_shadow.png"
        : "kit/wall_v_top.png"
      }
    />
  );
}
