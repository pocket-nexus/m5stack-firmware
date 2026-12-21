/* SPDX-License-Identifier: MIT */
#pragma once

#include "pocket_app/app.h"
#include "pocket_app/bridge.h"
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

void stopwatch_factory_plugin_init(void);
void stopwatch_factory_plugin_on_app_start(pocket_app *app);
void stopwatch_factory_plugin_before_frame(void *context);
void stopwatch_factory_plugin_on_request(void *context,
                                         const pocket_app_request *request);
uint32_t stopwatch_factory_plugin_buttons(void *context);

#ifdef __cplusplus
}
#endif
