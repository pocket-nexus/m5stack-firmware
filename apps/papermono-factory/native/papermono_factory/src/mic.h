/* SPDX-License-Identifier: MIT */
/* Loudness of the PDM microphone (clock GPIO45, data GPIO46, I2S0). */
#pragma once

#include "esp_err.h"

/* Starts or stops the capture; a task of its own publishes `micDb` (the RMS
 * level of each 32 ms, dBFS) while it runs. The microphone's supply is the
 * caller's (expander_mic_power). */
esp_err_t mic_start(void);
void mic_stop(void);
