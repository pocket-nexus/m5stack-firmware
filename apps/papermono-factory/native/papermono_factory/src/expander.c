/*
 * SPDX-FileCopyrightText: 2026 M5Stack Technology CO LTD
 * SPDX-FileCopyrightText: 2026 m5stack-firmware contributors
 *
 * SPDX-License-Identifier: MIT
 */
/*
 * Pin numbers, the card's detect level and the NFC identity check are those of
 * M5PaperMono-UserDemo (main/hal/hal_board.cpp, hal_tf_card.cpp); the
 * registers are those of m5stack/M5IOE1 and m5stack/M5PM1.
 */
#include "expander.h"

#include "driver/i2c_master.h"
#include "esp_check.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "m5_papermono/bsp.h"

static const char *TAG = "papermono_ioe";

#define PM1_ADDRESS 0x6e
/* One bit per valid supply; the battery's, bit 2, is set beside USB as well. */
#define PM1_PWR_SRC 0x04
#define PM1_SRC_USB 0x01
#define PM1_SRC_5V_PORT 0x02
#define PM1_PWR_CFG 0x06
#define PM1_LED_EN 0x10 /* the red LED */
#define PM1_GPIO_DRV 0x13
#define PM1_LED_OPEN_DRAIN 0x20

/* 16-bit registers, low byte first; pin n is bit n - 1. */
#define IOE1_ADDRESS 0x4f
#define IOE1_MODE 0x03 /* 1: output */
#define IOE1_OUT 0x05
#define IOE1_IN 0x07
#define IOE1_PULL_UP 0x09
#define IOE1_DRV 0x13          /* 0: push-pull */
#define IOE1_PWM_BLUE 0x1b     /* channel 1: 12 bits of duty */
#define IOE1_PWM_GREEN 0x1d    /* channel 2 */
#define IOE1_PWM_ENABLE 0x8000 /* in the duty register */
#define IOE1_PWM_HZ 0x25
#define PIN_CARD_DETECT (1u << 0) /* low: a card is in the slot */
#define PIN_NFC_POWER (1u << 3)
#define PIN_GREEN (1u << 7)
#define PIN_BLUE (1u << 8)
#define PIN_MIC_POWER (1u << 11)
#define PIN_CARD_POWER (1u << 13)
#define OUTPUTS                                                                \
  (PIN_NFC_POWER | PIN_GREEN | PIN_BLUE | PIN_MIC_POWER | PIN_CARD_POWER)
#define LED_HZ 5000

#define NFC_ADDRESS 0x50
#define NFC_IDENTITY 0x7f /* read register 0x3F */
#define NFC_TYPE 0x05     /* ST25R3916 */

#define ATTEMPTS 3
#define TIMEOUT_MS 50

static i2c_master_dev_handle_t s_pm1, s_ioe1;

static esp_err_t add(uint8_t address, uint32_t hz,
                     i2c_master_dev_handle_t *out) {
  const i2c_device_config_t config = {
      .dev_addr_length = I2C_ADDR_BIT_LEN_7,
      .device_address = address,
      .scl_speed_hz = hz,
  };
  return i2c_master_bus_add_device(m5_papermono_i2c(), &config, out);
}

/* Both chips may miss the access that wakes them, so a transfer is repeated. */
static esp_err_t read_bytes(i2c_master_dev_handle_t device, uint8_t reg,
                            uint8_t *data, size_t length) {
  esp_err_t err = ESP_ERR_INVALID_STATE;
  for (int i = 0; i < ATTEMPTS && device != NULL && err != ESP_OK; ++i) {
    if (i > 0)
      vTaskDelay(pdMS_TO_TICKS(5));
    err =
        i2c_master_transmit_receive(device, &reg, 1, data, length, TIMEOUT_MS);
  }
  return err;
}

static esp_err_t write_bytes(i2c_master_dev_handle_t device,
                             const uint8_t *data, size_t length) {
  esp_err_t err = ESP_ERR_INVALID_STATE;
  for (int i = 0; i < ATTEMPTS && device != NULL && err != ESP_OK; ++i) {
    if (i > 0)
      vTaskDelay(pdMS_TO_TICKS(5));
    err = i2c_master_transmit(device, data, length, TIMEOUT_MS);
  }
  return err;
}

static esp_err_t pm1_update(uint8_t reg, uint8_t mask, uint8_t value) {
  uint8_t now;
  ESP_RETURN_ON_ERROR(read_bytes(s_pm1, reg, &now, 1), TAG, "PM1 read");
  const uint8_t bytes[2] = {reg, (uint8_t)((now & ~mask) | value)};
  return write_bytes(s_pm1, bytes, sizeof(bytes));
}

static esp_err_t ioe1_write(uint8_t reg, uint16_t value) {
  const uint8_t bytes[3] = {reg, (uint8_t)value, (uint8_t)(value >> 8)};
  return write_bytes(s_ioe1, bytes, sizeof(bytes));
}

static esp_err_t ioe1_update(uint8_t reg, uint16_t mask, uint16_t value) {
  uint8_t now[2];
  ESP_RETURN_ON_ERROR(read_bytes(s_ioe1, reg, now, sizeof(now)), TAG,
                      "IOE1 read");
  const uint16_t word = (uint16_t)(now[0] | now[1] << 8);
  return ioe1_write(reg, (uint16_t)((word & ~mask) | value));
}

esp_err_t expander_init(void) {
  ESP_RETURN_ON_ERROR(add(PM1_ADDRESS, 100000, &s_pm1), TAG, "PM1");
  ESP_RETURN_ON_ERROR(add(IOE1_ADDRESS, 100000, &s_ioe1), TAG, "IOE1");
  ESP_RETURN_ON_ERROR(ioe1_update(IOE1_OUT, OUTPUTS, 0), TAG, "IOE1");
  ESP_RETURN_ON_ERROR(ioe1_update(IOE1_DRV, OUTPUTS, 0), TAG, "IOE1");
  ESP_RETURN_ON_ERROR(
      ioe1_update(IOE1_PULL_UP, PIN_CARD_DETECT, PIN_CARD_DETECT), TAG, "IOE1");
  ESP_RETURN_ON_ERROR(
      ioe1_update(IOE1_MODE, OUTPUTS | PIN_CARD_DETECT, OUTPUTS), TAG, "IOE1");
  ESP_RETURN_ON_ERROR(ioe1_write(IOE1_PWM_HZ, LED_HZ), TAG, "IOE1");
  ESP_RETURN_ON_ERROR(pm1_update(PM1_GPIO_DRV, PM1_LED_OPEN_DRAIN, 0), TAG,
                      "PM1");
  return expander_led(0, 0, 0);
}

esp_err_t expander_mic_power(bool on) {
  return ioe1_update(IOE1_OUT, PIN_MIC_POWER, on ? PIN_MIC_POWER : 0);
}

/* The square of the value, so that equal steps look equal. */
static uint16_t led_duty(uint8_t value) {
  const uint32_t duty = (uint32_t)value * value * 4095u / (255u * 255u);
  return value == 0 ? 0 : (uint16_t)(IOE1_PWM_ENABLE | (duty == 0 ? 1u : duty));
}

esp_err_t expander_led(uint8_t red, uint8_t green, uint8_t blue) {
  ESP_RETURN_ON_ERROR(
      pm1_update(PM1_PWR_CFG, PM1_LED_EN, red > 127 ? PM1_LED_EN : 0), TAG,
      "LED");
  ESP_RETURN_ON_ERROR(ioe1_write(IOE1_PWM_GREEN, led_duty(green)), TAG, "LED");
  return ioe1_write(IOE1_PWM_BLUE, led_duty(blue));
}

int expander_external(void) {
  uint8_t source;
  if (read_bytes(s_pm1, PM1_PWR_SRC, &source, 1) != ESP_OK)
    return -1;
  return (source & (PM1_SRC_USB | PM1_SRC_5V_PORT)) != 0 ? 1 : 0;
}

int expander_card(void) {
  uint8_t in[2];
  if (read_bytes(s_ioe1, IOE1_IN, in, sizeof(in)) != ESP_OK)
    return -1;
  return (in[0] & PIN_CARD_DETECT) == 0 ? 1 : 0;
}

int expander_probe_nfc(void) {
  i2c_master_dev_handle_t nfc;
  if (add(NFC_ADDRESS, 400000, &nfc) != ESP_OK)
    return 0;
  int found = 0;
  if (ioe1_update(IOE1_OUT, PIN_NFC_POWER, PIN_NFC_POWER) == ESP_OK) {
    vTaskDelay(pdMS_TO_TICKS(50));
    /* An absent reader is not an error: ask the bus before the register. */
    for (int i = 0; i < 5 && found == 0; ++i) {
      uint8_t identity = 0;
      if (i2c_master_probe(m5_papermono_i2c(), NFC_ADDRESS, 20) == ESP_OK &&
          read_bytes(nfc, NFC_IDENTITY, &identity, 1) == ESP_OK &&
          (identity >> 3 & 0x1f) == NFC_TYPE && (identity & 7) != 0)
        found = 1;
      else
        vTaskDelay(pdMS_TO_TICKS(20));
    }
    (void)ioe1_update(IOE1_OUT, PIN_NFC_POWER, 0);
  }
  (void)i2c_master_bus_rm_device(nfc);
  return found;
}
