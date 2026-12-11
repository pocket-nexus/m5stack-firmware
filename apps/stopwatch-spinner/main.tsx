import { mount } from "@pocketjs/framework/solid";
import { connectDevice } from "../../platforms/esp-idf/m5_pocket_app/js/m5-bridge.ts";
import App from "./app.tsx";
import * as host from "./app.ts";

// JS mode only: the bridge delivers the board values and takes the requests.
mount(() => {
  connectDevice(host);
  return <App />;
});
