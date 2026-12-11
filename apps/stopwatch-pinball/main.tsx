import { mount } from "@pocketjs/framework/solid";
import { connectDiorama } from "@pocketjs/framework/diorama/host";
import { connectDevice } from "../../platforms/esp-idf/m5_pocket_app/js/m5-bridge.ts";
import App from "./app.tsx";
import * as host from "./app.ts";

// JS mode only: the bridge delivers the board values and takes the requests,
// and the diorama pump carries the table's tape to the native engine and its
// events back. AOT builds do both in Rust (programs/stopwatch/aot-pinball).
mount(() => {
  connectDevice(host);
  connectDiorama();
  return <App />;
});
