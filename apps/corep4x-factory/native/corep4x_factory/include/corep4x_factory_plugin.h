/* SPDX-License-Identifier: MIT */
#pragma once

#include "m5_pocket/app.h"
#include "m5_pocket/bridge.h"

#ifdef __cplusplus
extern "C" {
#endif

void corep4x_factory_plugin_init(void);
void corep4x_factory_plugin_on_app_start(m5_pocket_app *app);
void corep4x_factory_plugin_before_frame(void *context);
void corep4x_factory_plugin_on_request(void *context,
                                       const m5_pocket_request *request);

#ifdef __cplusplus
}
#endif
