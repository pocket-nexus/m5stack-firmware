/* SPDX-License-Identifier: MIT */
/* Hooks of the PaperMono factory application's plugin; the fields and the
 * requests are listed in apps/papermono-factory/device.ts. */
#pragma once

#include "pocket_app/bridge.h"

#ifdef __cplusplus
extern "C" {
#endif

void papermono_factory_plugin_init(void);
void papermono_factory_plugin_before_frame(void *context);
void papermono_factory_plugin_on_request(void *context,
                                         const pocket_app_request *request);

#ifdef __cplusplus
}
#endif
