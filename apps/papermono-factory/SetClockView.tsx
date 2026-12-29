import { View } from "@pocketjs/framework/solid/components";
import ButtonView from "./ButtonView.tsx";
import FieldView from "./FieldView.tsx";

/** The clock setting that covers the colophon's switches. */
export default function SetClockView(props: { fields: string[] }) {
  return (
    <View class="absolute left-0 top-[484] w-[480] h-[270] bg-white">
      <View class="absolute left-[24] top-0 w-[432] h-[2] bg-black" />
      <FieldView x={28} label="Year" value={props.fields[0] ?? ""} />
      <FieldView x={114} label="Month" value={props.fields[1] ?? ""} />
      <FieldView x={200} label="Day" value={props.fields[2] ?? ""} />
      <FieldView x={286} label="Hour" value={props.fields[3] ?? ""} />
      <FieldView x={372} label="Minute" value={props.fields[4] ?? ""} />
      <ButtonView x={24} y={212} w={204} h={50} label="Cancel" solid={false} />
      <ButtonView x={252} y={212} w={204} h={50} label="Set the clock" solid={true} />
    </View>
  );
}
