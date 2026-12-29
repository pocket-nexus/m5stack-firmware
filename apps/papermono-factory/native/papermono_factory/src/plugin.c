/* SPDX-License-Identifier: MIT */
/*
 * Peripherals of the PaperMono factory application.
 *
 * One task on core 0 owns every slow device: it samples the accelerometer (20
 * ms, while a page asks for it), the clock (260 ms), the supply and the card
 * switch (1 s), and carries out the application's requests, which arrive
 * through a queue. The frame hook reads the keys and the time only.
 */
#include "papermono_factory_plugin.h"

#include "bmi270.h"
#include "esp_log.h"
#include "esp_random.h"
#include "esp_timer.h"
#include "expander.h"
#include "freertos/FreeRTOS.h"
#include "freertos/queue.h"
#include "freertos/task.h"
#include "m5_papermono/bsp.h"
#include "mic.h"
#include "nvs.h"
#include "rx8130.h"
#include "stars.h"
#include <string.h>

static const char *TAG = "papermono_factory";

#define NVS_NAMESPACE "papermono"
#define NVS_KEY "store"
#define STORE_SLOTS 8
#define SAMPLE_MS 20
#define CLOCK_SAMPLES 13 /* 260 ms */
#define SLOW_SAMPLES 50  /* 1 s */
/* BMI270 at +-4 g. */
#define COUNTS_PER_G 8192.0

typedef enum { DO_IMU, DO_MIC, DO_LED, DO_CLOCK, DO_SCAN, DO_STORE } action;

typedef struct {
  action what;
  int32_t args[6];
} order;

static QueueHandle_t s_orders;
static int32_t s_store[STORE_SLOTS];
static bool s_imu_found, s_imu_on;

/* ---- NVS --------------------------------------------------------------------
 */

static void store_publish(void) {
  float values[STORE_SLOTS];
  for (size_t i = 0; i < STORE_SLOTS; ++i)
    values[i] = (float)s_store[i];
  (void)pocket_bridge_set_array("store", values, STORE_SLOTS);
}

static void store_load(void) {
  nvs_handle_t nvs;
  if (nvs_open(NVS_NAMESPACE, NVS_READONLY, &nvs) != ESP_OK)
    return;
  size_t bytes = sizeof(s_store);
  if (nvs_get_blob(nvs, NVS_KEY, s_store, &bytes) != ESP_OK ||
      bytes != sizeof(s_store))
    memset(s_store, 0, sizeof(s_store));
  nvs_close(nvs);
}

static void store_set(int32_t slot, int32_t value) {
  if (slot < 0 || slot >= STORE_SLOTS || s_store[slot] == value)
    return;
  s_store[slot] = value;
  nvs_handle_t nvs;
  esp_err_t err = nvs_open(NVS_NAMESPACE, NVS_READWRITE, &nvs);
  if (err == ESP_OK) {
    err = nvs_set_blob(nvs, NVS_KEY, s_store, sizeof(s_store));
    if (err == ESP_OK)
      err = nvs_commit(nvs);
    nvs_close(nvs);
  }
  if (err != ESP_OK)
    ESP_LOGE(TAG, "store: %s", esp_err_to_name(err));
}

/* ---- Clock ------------------------------------------------------------------
 */

static void clock_publish(void) {
  struct tm now;
  if (papermono_rx8130_get(&now) != ESP_OK)
    return;
  (void)pocket_bridge_set_number("year", now.tm_year + 1900);
  (void)pocket_bridge_set_number("month", now.tm_mon + 1);
  (void)pocket_bridge_set_number("day", now.tm_mday);
  (void)pocket_bridge_set_number("hour", now.tm_hour);
  (void)pocket_bridge_set_number("minute", now.tm_min);
  (void)pocket_bridge_set_number("second", now.tm_sec);
}

static void clock_set(const int32_t *args) {
  const struct tm time = {
      .tm_year = (int)args[0] - 1900,
      .tm_mon = (int)args[1] - 1,
      .tm_mday = (int)args[2],
      .tm_hour = (int)args[3],
      .tm_min = (int)args[4],
      .tm_wday = (int)args[5],
  };
  const esp_err_t err = papermono_rx8130_set(&time);
  if (err != ESP_OK) {
    ESP_LOGE(TAG, "clock: %s", esp_err_to_name(err));
    return;
  }
  (void)pocket_bridge_set_bool("rtcOk", true);
  clock_publish();
}

/* A clock that lost its supply starts on a date of its own; it counts as not
 * set until the application sets it. */
static void clock_begin(void) {
  if (papermono_rx8130_begin(m5_papermono_i2c()) != ESP_OK) {
    ESP_LOGE(TAG, "the clock does not answer");
    return;
  }
  const bool lost = papermono_rx8130_lost();
  if (lost)
    ESP_LOGW(TAG, "the clock is not set");
  (void)pocket_bridge_set_bool("rtcOk", !lost);
  clock_publish();
}

/* ---- Accelerometer ----------------------------------------------------------
 */

/* Board frame: +X right edge, +Y top edge, +Z out of the screen. The sensor
 * reads X = -1 g with the USB port down and Y = +1 g with it to the right. */
static void imu_publish(void) {
  papermono_bmi270_raw_t raw;
  if (papermono_bmi270_read(&raw) != ESP_OK)
    return;
  (void)pocket_bridge_set_number("accelX", raw.acc[1] / COUNTS_PER_G);
  (void)pocket_bridge_set_number("accelY", -raw.acc[0] / COUNTS_PER_G);
  (void)pocket_bridge_set_number("accelZ", raw.acc[2] / COUNTS_PER_G);
}

/* ---- The task ---------------------------------------------------------------
 */

static void mic_switch(bool on) {
  if (on) {
    esp_err_t err = expander_mic_power(true);
    if (err == ESP_OK)
      err = mic_start();
    if (err != ESP_OK)
      ESP_LOGE(TAG, "microphone: %s", esp_err_to_name(err));
    (void)pocket_bridge_set_bool("micOn", err == ESP_OK);
    if (err == ESP_OK)
      return;
  }
  mic_stop();
  (void)expander_mic_power(false);
  (void)pocket_bridge_set_bool("micOn", false);
  (void)pocket_bridge_set_number("micDb", -96);
}

static void carry_out(const order *next) {
  const int32_t *args = next->args;
  switch (next->what) {
  case DO_IMU:
    s_imu_on = s_imu_found && args[0] != 0;
    break;
  case DO_MIC:
    mic_switch(args[0] != 0);
    break;
  case DO_LED:
    if (expander_led((uint8_t)args[0], (uint8_t)args[1], (uint8_t)args[2]) !=
        ESP_OK)
      ESP_LOGE(TAG, "the LED does not answer");
    break;
  case DO_CLOCK:
    clock_set(args);
    break;
  case DO_SCAN:
    stars_scan();
    break;
  case DO_STORE:
    store_set(args[0], args[1]);
    break;
  }
}

static void peripherals(void *arg) {
  (void)arg;
  const esp_err_t expander = expander_init();
  if (expander != ESP_OK)
    ESP_LOGE(TAG, "expander: %s", esp_err_to_name(expander));
  clock_begin();
  const esp_err_t imu = papermono_bmi270_begin(m5_papermono_i2c());
  s_imu_found = imu == ESP_OK;
  if (!s_imu_found)
    ESP_LOGE(TAG, "accelerometer: %s", esp_err_to_name(imu));
  (void)pocket_bridge_set_bool("imuOk", s_imu_found);
  (void)pocket_bridge_set_number(
      "variant", expander == ESP_OK ? expander_probe_nfc() : -1);

  TickType_t due = xTaskGetTickCount();
  for (unsigned sample = 0;; ++sample) {
    /* Orders are carried out while the task waits for the next sample. */
    due += pdMS_TO_TICKS(SAMPLE_MS);
    for (;;) {
      const TickType_t left = due - xTaskGetTickCount();
      order next;
      if (xQueueReceive(s_orders, &next,
                        left > pdMS_TO_TICKS(SAMPLE_MS) ? 0 : left) != pdTRUE)
        break;
      carry_out(&next);
    }
    if (xTaskGetTickCount() - due > pdMS_TO_TICKS(SAMPLE_MS))
      due = xTaskGetTickCount(); /* an order took long: do not catch up */
    if (s_imu_on)
      imu_publish();
    if (sample % CLOCK_SAMPLES == 0)
      clock_publish();
    if (sample % SLOW_SAMPLES == 0) {
      (void)pocket_bridge_set_number("sdCard", expander_card());
      const int external = expander_external();
      if (external >= 0)
        (void)pocket_bridge_set_bool("external", external != 0);
    }
  }
}

/* ---- Hooks
 * ------------------------------------------------------------------- */

void papermono_factory_plugin_init(void) {
  store_load();
  store_publish();
  (void)pocket_bridge_set_number("seed", esp_random());
  (void)pocket_bridge_set_bool("bridged", true);
  s_orders = xQueueCreate(16, sizeof(order));
  if (s_orders == NULL ||
      xTaskCreatePinnedToCore(peripherals, "papermono_io", 8192, NULL, 3, NULL,
                              0) != pdPASS)
    ESP_LOGE(TAG, "the peripheral task did not start");
}

void papermono_factory_plugin_before_frame(void *context) {
  (void)context;
  (void)pocket_bridge_set_number("uptimeMs",
                                 (double)esp_timer_get_time() / 1000.0);
  (void)pocket_bridge_set_bool("key1", m5_papermono_key(1));
  (void)pocket_bridge_set_bool("key2", m5_papermono_key(2));
}

void papermono_factory_plugin_on_request(void *context,
                                         const pocket_app_request *request) {
  (void)context;
  static const struct {
    const char *name;
    action what;
    size_t args;
  } known[] = {
      {"imu", DO_IMU, 1},     {"mic", DO_MIC, 1},   {"led", DO_LED, 3},
      {"clock", DO_CLOCK, 6}, {"scan", DO_SCAN, 0}, {"store", DO_STORE, 2},
  };
  for (size_t i = 0; i < sizeof(known) / sizeof(known[0]); ++i) {
    if (request->name_length != strlen(known[i].name) ||
        memcmp(request->name, known[i].name, request->name_length) != 0)
      continue;
    if (request->argc != known[i].args) {
      ESP_LOGE(TAG, "%s takes %u arguments", known[i].name,
               (unsigned)known[i].args);
      return;
    }
    order next = {.what = known[i].what};
    for (size_t k = 0; k < known[i].args; ++k)
      next.args[k] = (int32_t)request->args[k];
    if (s_orders == NULL || xQueueSend(s_orders, &next, 0) != pdTRUE)
      ESP_LOGE(TAG, "%s dropped", known[i].name);
    return;
  }
}
