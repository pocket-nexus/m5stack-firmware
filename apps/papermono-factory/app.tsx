import { Match, Show, Switch } from "solid-js";
import { View } from "@pocketjs/framework/solid/components";
import { onMount } from "@pocketjs/framework/solid/lifecycle";
import BoxView from "./BoxView.tsx";
import ColophonView from "./ColophonView.tsx";
import CoverView from "./CoverView.tsx";
import EchoView from "./EchoView.tsx";
import FolioView from "./FolioView.tsx";
import GlassView from "./GlassView.tsx";
import MazeView from "./MazeView.tsx";
import NightView from "./NightView.tsx";
import PondView from "./PondView.tsx";
import SkyView from "./SkyView.tsx";
import VerseView from "./VerseView.tsx";
import {
  after,
  ballScale,
  ballSize,
  ballX,
  ballY,
  battery,
  before,
  birds,
  cat,
  catSpeaks,
  choice,
  date,
  digits,
  dots,
  dust,
  echoCaption,
  facts,
  fields,
  folio,
  frogShown,
  frogX,
  frogY,
  goalX,
  goalY,
  goodNight,
  grains,
  issue,
  knobX,
  knobY,
  koi,
  ledName,
  lit,
  looking,
  lookX,
  lookY,
  mazeBest,
  mazeCleared,
  mazeRecord,
  mazeSize,
  mazeTime,
  night,
  orbX,
  orbY,
  page,
  phase,
  phaseText,
  playing,
  poem,
  pull,
  remaining,
  ridge0,
  ridge1,
  ridge2,
  ridge3,
  rings,
  sand,
  setting,
  shift0,
  shift1,
  shift2,
  shift3,
  shutterW,
  shutterX,
  skyCaption,
  soundOn,
  starNames,
  stars,
  start,
  strip,
  stripY,
  teeth,
  timeUp,
  tuneName,
  tuneSource,
  unset,
  walls,
} from "./app";

// Touches and keys reach the model through device.ts, so the views bind no
// handlers. The black shutter covers a page while it is replaced.
export default function App() {
  onMount(start);
  return (
    <View debugName="PaperMono" class="w-full h-full bg-white overflow-hidden">
      <Switch>
        <Match when={page() === "cover"}>
          <CoverView
            issue={issue()}
            date={unset() ? "Set the clock on page 9" : date()}
            battery={battery()}
            digits={digits()}
            night={night()}
            orbX={orbX()}
            orbY={orbY()}
            phase={phase()}
            phaseText={phaseText()}
            cat={cat()}
            lookX={lookX()}
            lookY={lookY()}
            catSpeaks={catSpeaks()}
          />
        </Match>
        <Match when={page() === "pond"}>
          <PondView koi={koi()} rings={rings()} frogX={frogX()} frogY={frogY()} frogShown={frogShown()} />
        </Match>
        <Match when={page() === "maze"}>
          <MazeView
            walls={walls()}
            dots={dots()}
            ballX={ballX()}
            ballY={ballY()}
            ballSize={ballSize()}
            ballScale={ballScale()}
            goalX={goalX()}
            goalY={goalY()}
            time={mazeTime()}
            best={mazeBest()}
            size={mazeSize()}
            cleared={mazeCleared()}
            record={mazeRecord()}
          />
        </Match>
        <Match when={page() === "glass"}>
          <GlassView sand={sand()} grains={grains()} remaining={remaining()} choice={choice()} done={timeUp()} />
        </Match>
        <Match when={page() === "box"}>
          <BoxView
            strip={strip()}
            stripY={stripY()}
            teeth={teeth()}
            name={tuneName()}
            source={tuneSource()}
            playing={playing()}
            knobX={knobX()}
            knobY={knobY()}
          />
        </Match>
        <Match when={page() === "echo"}>
          <EchoView
            ridge0={ridge0()}
            ridge1={ridge1()}
            ridge2={ridge2()}
            ridge3={ridge3()}
            shift0={shift0()}
            shift1={shift1()}
            shift2={shift2()}
            shift3={shift3()}
            birds={birds()}
            caption={echoCaption()}
          />
        </Match>
        <Match when={page() === "verse"}>
          <VerseView poem={poem()} pull={pull()} lit={lit()} />
        </Match>
        <Match when={page() === "sky"}>
          <SkyView dust={dust()} stars={stars()} names={starNames()} caption={skyCaption()} looking={looking()} />
        </Match>
        <Match when={page() === "colophon"}>
          <ColophonView facts={facts()} light={lit()} led={ledName()} sound={soundOn()} setting={setting()} fields={fields()} />
        </Match>
      </Switch>
      <FolioView before={before()} folio={folio()} after={after()} night={page() === "sky"} />
      <View class="absolute left-0 top-0 h-[800] bg-black" style={{ translateX: shutterX(), width: shutterW() }} />
      <Show when={goodNight()}>
        <NightView phase={phase()} date={date()} />
      </Show>
    </View>
  );
}
