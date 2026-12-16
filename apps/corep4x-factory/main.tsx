import { mount } from "@pocketjs/framework/solid";
import { connectDevice } from "@pocketjs/targets/bridge";
import App from "./app.tsx";
import * as host from "./app.ts";

mount(() => {
  connectDevice(host);
  return <App />;
});
