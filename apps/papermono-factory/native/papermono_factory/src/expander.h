/* SPDX-License-Identifier: MIT */
/*
 * The pins behind the PM1 (0x6E) and the IOE1 (0x4F) that the board support
 * component does not drive: the RGB LED, the supply of the microphone, the TF
 * card's detect switch and the supply of the NFC reader. Called from the
 * plugin's task only.
 */
#pragma once

#include "esp_err.h"
#include <stdbool.h>
#include <stdint.h>

/* Outputs push-pull, microphone and card supply off, LED off. */
esp_err_t expander_init(void);
esp_err_t expander_mic_power(bool on);
/* Red is on above 127, green and blue are dimmed. */
esp_err_t expander_led(uint8_t red, uint8_t green, uint8_t blue);
/* 1: power comes in through USB or the 5 V port, 0: from the battery only, -1:
 * no answer. */
int expander_external(void);
/* 1: a card is in the slot, 0: none, -1: no answer. */
int expander_card(void);
/* 1: the NFC reader answers (PaperMono), 0: it does not (PaperMono Lite). */
int expander_probe_nfc(void);
