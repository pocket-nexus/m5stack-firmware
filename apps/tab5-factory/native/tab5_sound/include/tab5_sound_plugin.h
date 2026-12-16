/* SPDX-License-Identifier: MIT */
#pragma once

#include "m5_pocket/bridge.h"

#ifdef __cplusplus
extern "C" {
#endif

void tab5_sound_plugin_init(void);
void tab5_sound_plugin_before_frame(void *context);
void tab5_sound_plugin_on_request(void *context,
                                  const m5_pocket_request *request);

#ifdef __cplusplus
}
#endif
