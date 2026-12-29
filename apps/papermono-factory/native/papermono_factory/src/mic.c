/* SPDX-License-Identifier: MIT */
#include "mic.h"

#include "driver/i2s_pdm.h"
#include "esp_check.h"
#include "freertos/FreeRTOS.h"
#include "freertos/semphr.h"
#include "freertos/task.h"
#include "pocket_app/bridge.h"
#include <math.h>
#include <stdatomic.h>
#include <stdint.h>

static const char *TAG = "papermono_mic";

#define PIN_CLOCK GPIO_NUM_45
#define PIN_DATA GPIO_NUM_46
#define SAMPLE_HZ 16000
#define BLOCK 512
/* The microphone and the decimation filter settle in this many blocks. */
#define SETTLE_BLOCKS 8
#define SILENCE_DB -96.0f

static i2s_chan_handle_t s_channel;
static SemaphoreHandle_t s_ended;
static atomic_bool s_run;

/* RMS around the block's mean, in dB below full scale. */
static float loudness(const int16_t *samples, size_t count) {
  int64_t sum = 0;
  for (size_t i = 0; i < count; ++i)
    sum += samples[i];
  const float mean = (float)sum / (float)count;
  float power = 0.0f;
  for (size_t i = 0; i < count; ++i) {
    const float value = (float)samples[i] - mean;
    power += value * value;
  }
  const float rms = sqrtf(power / (float)count) / 32768.0f;
  return rms < 1.6e-5f ? SILENCE_DB : 20.0f * log10f(rms);
}

static void capture(void *arg) {
  (void)arg;
  static int16_t samples[BLOCK];
  unsigned blocks = 0;
  while (atomic_load(&s_run)) {
    size_t bytes = 0;
    if (i2s_channel_read(s_channel, samples, sizeof(samples), &bytes, 200) !=
            ESP_OK ||
        bytes < sizeof(int16_t))
      continue;
    if (++blocks > SETTLE_BLOCKS)
      (void)pocket_bridge_set_number(
          "micDb", loudness(samples, bytes / sizeof(int16_t)));
  }
  xSemaphoreGive(s_ended);
  vTaskDelete(NULL);
}

static void release(void) {
  (void)i2s_del_channel(s_channel);
  s_channel = NULL;
}

esp_err_t mic_start(void) {
  if (s_channel != NULL)
    return ESP_OK;
  if (s_ended == NULL)
    s_ended = xSemaphoreCreateBinary();
  ESP_RETURN_ON_FALSE(s_ended != NULL, ESP_ERR_NO_MEM, TAG, "no semaphore");
  const i2s_chan_config_t channel =
      I2S_CHANNEL_DEFAULT_CONFIG(I2S_NUM_0, I2S_ROLE_MASTER);
  ESP_RETURN_ON_ERROR(i2s_new_channel(&channel, NULL, &s_channel), TAG,
                      "I2S channel");
  i2s_pdm_rx_config_t config = {
      .clk_cfg = I2S_PDM_RX_CLK_DEFAULT_CONFIG(SAMPLE_HZ),
      .slot_cfg = I2S_PDM_RX_SLOT_PCM_FMT_DEFAULT_CONFIG(
          I2S_DATA_BIT_WIDTH_16BIT, I2S_SLOT_MODE_MONO),
      .gpio_cfg = {.clk = PIN_CLOCK, .din = PIN_DATA},
  };
  config.slot_cfg.slot_mask = I2S_PDM_SLOT_RIGHT;
  esp_err_t err = i2s_channel_init_pdm_rx_mode(s_channel, &config);
  if (err == ESP_OK)
    err = i2s_channel_enable(s_channel);
  if (err != ESP_OK) {
    release();
    ESP_RETURN_ON_ERROR(err, TAG, "PDM");
  }
  atomic_store(&s_run, true);
  if (xTaskCreatePinnedToCore(capture, "papermono_mic", 3072, NULL, 3, NULL,
                              0) != pdPASS) {
    atomic_store(&s_run, false);
    (void)i2s_channel_disable(s_channel);
    release();
    return ESP_ERR_NO_MEM;
  }
  return ESP_OK;
}

void mic_stop(void) {
  if (s_channel == NULL)
    return;
  atomic_store(&s_run, false);
  xSemaphoreTake(s_ended, portMAX_DELAY);
  (void)i2s_channel_disable(s_channel);
  release();
}
