/*
 * SPDX-FileCopyrightText: 2026 M5Stack Technology CO LTD
 *
 * SPDX-License-Identifier: MIT
 */
/*
 * RX8130CE real-time clock, a copy of the driver in @pocketjs/targets
 * (m5_bsp_stopwatch/src/rx8130.c, from M5StopWatch-UserDemo
 * main/hal/drivers/rx8130) with the voltage-loss flag added.
 */
#pragma once

#include "driver/i2c_master.h"
#include "esp_err.h"
#include <stdbool.h>
#include <time.h>

#define PAPERMONO_RX8130_ADDR 0x32

esp_err_t papermono_rx8130_begin(i2c_master_bus_handle_t bus);
/* Reads the clock; repairs a day or month past the end of the calendar the
 * way RX8130_Class::getTime does. Fields follow struct tm. */
esp_err_t papermono_rx8130_get(struct tm *out);
/* True when the clock lost its supply since it was last set (VLF). */
bool papermono_rx8130_lost(void);
/* Clears VLF, stops the clock, writes the seven time registers and restarts it.
 * Years 2000..2099. */
esp_err_t papermono_rx8130_set(const struct tm *time);
