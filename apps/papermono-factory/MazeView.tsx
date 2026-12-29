import { Show } from "solid-js";
import { Text, View } from "@pocketjs/framework/solid/components";
import type { f32, i32 } from "@pocketjs/framework/solid/std";
import ButtonView from "./ButtonView.tsx";
import HeadView from "./HeadView.tsx";
import ShapesView from "./ShapesView.tsx";
import type { Shape } from "./types";

export default function MazeView(props: {
  walls: Shape[];
  dots: Shape[];
  ballX: i32;
  ballY: i32;
  ballSize: i32;
  ballScale: f32;
  goalX: i32;
  goalY: i32;
  time: string;
  best: string;
  size: string;
  cleared: boolean;
  record: boolean;
}) {
  return (
    <View debugName="Labyrinth" class="absolute left-0 top-0 w-[480] h-[800] bg-white overflow-hidden">
      <HeadView title="Labyrinth" aside="tilt, or pull with a finger" />
      <ShapesView shapes={props.dots} />
      <View class="absolute left-[-14] top-[-14] w-[28] h-[28] rounded-full bg-black" style={{ translateX: props.goalX, translateY: props.goalY }} />
      <View class="absolute left-[-11] top-[-11] w-[22] h-[22] rounded-full bg-white" style={{ translateX: props.goalX, translateY: props.goalY }} />
      <View class="absolute left-[-7] top-[-7] w-[14] h-[14] rounded-full bg-black" style={{ translateX: props.goalX, translateY: props.goalY }} />
      <ShapesView shapes={props.walls} />
      <View class="absolute left-[-15] top-[-15] w-[30] h-[30] items-center justify-center" style={{ translateX: props.ballX, translateY: props.ballY, scale: props.ballScale }}>
        <View class="bg-black" style={{ width: props.ballSize, height: props.ballSize, radius: 15 }}>
          <View class="absolute left-[6] top-[5] w-[6] h-[6] rounded-full bg-white" />
        </View>
      </View>
      <View class="absolute left-[24] top-[670] w-[432] h-[20] flex-row justify-between items-center">
        <Text class="text-sm text-black">{props.size}</Text>
        <Text class="text-sm font-bold text-black">{props.time} s</Text>
        <Text class="text-sm text-black">{props.best}</Text>
      </View>
      <ButtonView x={24} y={696} w={132} h={48} label="Smaller" solid={false} />
      <ButtonView x={174} y={696} w={132} h={48} label="New" solid={true} />
      <ButtonView x={324} y={696} w={132} h={48} label="Larger" solid={false} />
      <Show when={props.cleared}>
        <View class="absolute left-[90] top-[290] w-[300] h-[196] bg-white border-[4] border-black flex-col items-center justify-center">
          <Text class="text-[40px] font-display text-black">{props.time} s</Text>
          <Text class="mt-[4] text-base font-bold text-black">{props.record ? "Your best so far" : props.best}</Text>
          <Text class="mt-[16] text-sm text-black">Tap for a larger one</Text>
        </View>
      </Show>
    </View>
  );
}
