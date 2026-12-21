/* SPDX-License-Identifier: MIT */
#pragma once

#include "pocket_app/bridge.h"

#ifdef __cplusplus
extern "C" {
#endif

void tab5_sound_plugin_init(void);
void tab5_sound_plugin_before_frame(void *context);
void tab5_sound_plugin_on_request(void *context,
                                  const pocket_app_request *request);

#ifdef __cplusplus
}
#endif
