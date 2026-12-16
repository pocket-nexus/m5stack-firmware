/* SPDX-License-Identifier: MIT */
#pragma once

#include "m5_pocket/app.h"
#include "m5_pocket/bridge.h"
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

void stopwatch_factory_plugin_init(void);
void stopwatch_factory_plugin_on_app_start(m5_pocket_app *app);
void stopwatch_factory_plugin_before_frame(void *context);
void stopwatch_factory_plugin_on_request(void *context,
                                         const m5_pocket_request *request);
uint32_t stopwatch_factory_plugin_buttons(void *context);

#ifdef __cplusplus
}
#endif
