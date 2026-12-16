import { ActionHandler, Text, View } from "@pocketjs/framework/solid/components";
import { BTN } from "@pocketjs/framework/input";
import { count, increment } from "./app";

export default function App() {
  return (
    <View class="w-full h-full bg-slate-950 flex-col items-center justify-center gap-2">
      <ActionHandler button={BTN.CROSS} onPress={() => increment()} />
      <Text class="text-sm text-white font-bold">Count {count()}</Text>
      <Text class="text-xs text-slate-300">Default font fixture</Text>
    </View>
  );
}
