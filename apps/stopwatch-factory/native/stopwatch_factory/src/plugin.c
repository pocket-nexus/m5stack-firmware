/* SPDX-License-Identifier: MIT */
#include "services.h"
#include "stopwatch_factory_plugin.h"

void stopwatch_factory_plugin_init(void) {
  ESP_ERROR_CHECK(stopwatch_services_start());
}

void stopwatch_factory_plugin_on_app_start(m5_pocket_app *app) {
  stopwatch_services_set_app(app);
}

void stopwatch_factory_plugin_before_frame(void *context) {
  (void)context;
  stopwatch_services_before_frame();
}

void stopwatch_factory_plugin_on_request(void *context,
                                         const m5_pocket_request *request) {
  (void)context;
  stopwatch_services_request(request);
}

uint32_t stopwatch_factory_plugin_buttons(void *context) {
  (void)context;
  return stopwatch_services_buttons();
}
