/* SPDX-License-Identifier: MIT */
/* The Wi-Fi scan behind the night sky page. */
#pragma once

/* Scans every channel, publishes `wifiNames` and `wifiRssi` (strongest first,
 * one entry per name) and counts `wifiScans` up. Blocks for two to four
 * seconds. The radio is off before and after. */
void stars_scan(void);
