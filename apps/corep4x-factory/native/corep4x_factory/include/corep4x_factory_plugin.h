/* SPDX-License-Identifier: MIT */
#pragma once

#include "pocket_app/app.h"
#include "pocket_app/bridge.h"

#ifdef __cplusplus
extern "C" {
#endif

void corep4x_factory_plugin_init(void);
void corep4x_factory_plugin_on_app_start(pocket_app *app);
void corep4x_factory_plugin_before_frame(void *context);
void corep4x_factory_plugin_on_request(void *context,
                                       const pocket_app_request *request);

#ifdef __cplusplus
}
#endif
