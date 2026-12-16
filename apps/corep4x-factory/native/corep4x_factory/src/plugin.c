/* SPDX-License-Identifier: MIT */
#include "corep4x_factory_plugin.h"
#include "m5_target/corep4x.h"
#include "services.h"

void corep4x_factory_plugin_init(void) {
  services_start(m5_target_corep4x_touch(), m5_target_corep4x_display());
}

void corep4x_factory_plugin_on_app_start(m5_pocket_app *app) {
  services_set_app(app);
}

void corep4x_factory_plugin_before_frame(void *context) {
  services_publish(context);
}

void corep4x_factory_plugin_on_request(void *context,
                                       const m5_pocket_request *request) {
  services_request(context, request);
}
