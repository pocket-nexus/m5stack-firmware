/*
 * SPDX-FileCopyrightText: 2026 m5stack-firmware contributors
 *
 * SPDX-License-Identifier: MIT
 */
/*
 * M5Stack StopWatch firmware. The BSP powers the board and returns the
 * CO5300 panel and CST820 touch handles; m5_pocket_app runs the
 * stopwatch-factory application on them (JS mode by default, AOT with
 * CONFIG_M5_POCKET_APP_MODE_AOT) and services.c connects the board to the
 * application's device bridge.
 */
#include "esp_heap_caps.h"
#include "esp_log.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "m5_pocket/app.h"
#include "m5_stopwatch/bsp.h"
#include "nvs_flash.h"
#include "services.h"

static const char *TAG = "stopwatch";

/* 32 full-width RGB565 rows per transfer keep one QSPI transfer under the
 * ESP32-S3 SPI DMA limit of 32 KiB. */
#define TRANSFER_ROWS 32

static m5_stopwatch_handles_t board;

/* The panel's TE edge as the display driver's refresh report. */
static bool wait_refresh(void *context, uint32_t timeout_ms,
                         pocket_display_esp_lcd_refresh *out) {
  (void)context;
  return m5_stopwatch_display_wait_refresh(timeout_ms, &out->start_us,
                                           &out->period_us);
}

/* The latest TE edge, for a frame the presenter starts after its refresh
 * began. */
static bool last_refresh(void *context, pocket_display_esp_lcd_refresh *out) {
  (void)context;
  return m5_stopwatch_display_last_refresh(&out->start_us, &out->period_us);
}

/* The app's frames start this long after a TE edge, one per refresh (16.88
 * ms, 59.3 Hz). A frame flushed before the next edge is shown by the scan
 * after it, and its render buffer is the one the presenter released after
 * the edge before: the presenter copies a frame's last rows at most an
 * eighth of a period after the next edge, and a frame acquires its buffer
 * after its model, view and draw stages. A free-running 60 Hz timer drifts
 * against the panel, and the frames that finished just after an edge
 * waited up to a refresh for a buffer. */
#define FRAME_AFTER_REFRESH_US 1000
/* Edge periods outside this range (a missed or a spurious edge) leave the
 * frame to the app's timer. */
#define REFRESH_PERIOD_MIN_US 10000
#define REFRESH_PERIOD_MAX_US 40000

static int64_t frame_slot_us;

/* m5_pocket_app's wait_refresh: sleeps until the next frame slot and
 * returns the refreshes since the previous slot. */
static uint32_t pace_frames(void *context) {
  (void)context;
  int64_t edge_us = 0;
  uint32_t period_us = 0;
  if (!m5_stopwatch_display_last_refresh(&edge_us, &period_us) ||
      period_us < REFRESH_PERIOD_MIN_US || period_us > REFRESH_PERIOD_MAX_US)
    return 0;
  const int64_t now = esp_timer_get_time();
  int64_t slot = edge_us + FRAME_AFTER_REFRESH_US;
  if (slot <= now)
    slot += ((now - slot) / period_us + 1) * period_us;
  uint32_t refreshes = 1;
  if (frame_slot_us && slot > frame_slot_us) {
    refreshes = (uint32_t)((slot - frame_slot_us + period_us / 2) / period_us);
    if (!refreshes)
      refreshes = 1;
  }
  frame_slot_us = slot;
  const int64_t wait_us = slot - esp_timer_get_time();
  if (wait_us > 0)
    vTaskDelay(pdMS_TO_TICKS((wait_us + 999) / 1000));
  return refreshes;
}

static uint32_t buttons(void *context) {
  (void)context;
  return stopwatch_services_buttons();
}

/* One read of the CST820: an I2C transaction at 100 kHz, about 1 ms. */
static bool touch_read(float *x, float *y) {
  if (!board.touch || esp_lcd_touch_read_data(board.touch) != ESP_OK) {
    return false;
  }
  esp_lcd_touch_point_data_t point;
  uint8_t count = 0;
  if (esp_lcd_touch_get_data(board.touch, &point, &count, 1) != ESP_OK ||
      count == 0) {
    return false;
  }
  *x = point.x;
  *y = point.y;
  return true;
}

/* The contact is read on a task of core 0, a sample per frame at 60 Hz, so
 * that the app task's input poll does not wait for the I2C transaction. The
 * poll takes the latest sample. */
#define TOUCH_PERIOD_MS 16

static portMUX_TYPE touch_lock = portMUX_INITIALIZER_UNLOCKED;
static struct {
  bool down;
  float x, y;
} touch_latest;

static void touch_task(void *arg) {
  (void)arg;
  TickType_t wake = xTaskGetTickCount();
  for (;;) {
    float x = 0, y = 0;
    const bool down = touch_read(&x, &y);
    portENTER_CRITICAL(&touch_lock);
    touch_latest.down = down;
    touch_latest.x = x;
    touch_latest.y = y;
    portEXIT_CRITICAL(&touch_lock);
    vTaskDelayUntil(&wake, pdMS_TO_TICKS(TOUCH_PERIOD_MS));
  }
}

static bool touch(void *context, float *x, float *y) {
  (void)context;
  portENTER_CRITICAL(&touch_lock);
  const bool down = touch_latest.down;
  *x = touch_latest.x;
  *y = touch_latest.y;
  portEXIT_CRITICAL(&touch_lock);
  return down;
}

static void before_frame(void *context) {
  (void)context;
  stopwatch_services_before_frame();
}

static void on_request(void *context, const m5_pocket_request *request) {
  (void)context;
  stopwatch_services_request(request);
}

static void init_nvs(void) {
  esp_err_t err = nvs_flash_init();
  if (err == ESP_ERR_NVS_NO_FREE_PAGES ||
      err == ESP_ERR_NVS_NEW_VERSION_FOUND) {
    ESP_ERROR_CHECK(nvs_flash_erase());
    err = nvs_flash_init();
  }
  ESP_ERROR_CHECK(err);
}

void app_main(void) {
  init_nvs();
  const m5_stopwatch_config_t board_config = M5_STOPWATCH_CONFIG_DEFAULT();
  ESP_ERROR_CHECK(m5_stopwatch_init(&board_config, &board));
  ESP_ERROR_CHECK(stopwatch_services_start());

  m5_pocket_app_config config;
  m5_pocket_app_config_defaults(&config);
  config.display.kind = M5_POCKET_DISPLAY_ESP_LCD;
  config.display.lcd = (pocket_display_esp_lcd_config){
      .panel = board.lcd,
      .io = board.lcd_io,
      .width = M5_STOPWATCH_LCD_H_RES,
      .height = M5_STOPWATCH_LCD_V_RES,
      /* Two frames in PSRAM. The presenter sends the windows a frame changed
       * behind the panel's scan, so a refresh shows one frame. */
      .strip_rows = M5_STOPWATCH_LCD_V_RES,
      .buffer_count = 2,
      .frame_buffer_budget =
          2 * M5_STOPWATCH_LCD_H_RES * M5_STOPWATCH_LCD_V_RES * 2,
      .byte_swap = true,
      .transfer_rows = TRANSFER_ROWS,
      .buffer_caps = MALLOC_CAP_SPIRAM,
      .wait_refresh = wait_refresh,
      .last_refresh = last_refresh,
      .presenter_core = 0,
      /* The CO5300 takes a window whose first column and width are even. */
      .column_alignment = 2,
  };
  config.input.buttons = buttons;
  config.input.touch = touch;
  config.before_frame = before_frame;
  config.on_request = on_request;
  config.wait_refresh = pace_frames;
#if CONFIG_M5_POCKET_APP_MODE_AOT
  config.heap_limit = 4 * 1024 * 1024;
  /* The compiled application used 68,048 bytes of stack while it mounted
   * (measured). Internal RAM has no free block of 80 KiB at this point, so
   * the stack is in PSRAM; the host runs the request hook, which writes NVS
   * and starts Wi-Fi, on its internal-stack helper task. */
  config.task_stack_bytes = 256 * 1024;
  config.task_stack_caps = MALLOC_CAP_SPIRAM;
#else
  /* The bundle stays in flash: the limit is the app partition's size. */
  config.heap_limit = 12 * 1024 * 1024;
  config.js_heap_limit = 6 * 1024 * 1024;
  config.js_prefer_psram = true;
#if STOPWATCH_APP_SPINNER
  /* The spinner draws another 64 KiB frame almost every frame. 4 MiB holds
   * every frame of the blur level of a steady speed (at most 48 frames,
   * 3 MiB), so a frame is copied from flash once per level change. */
  config.js_texture_budget = 4 * 1024 * 1024;
#elif STOPWATCH_APP_PINBALL
  /* The pinball table decodes its 512 KiB table picture once to compose the
   * plate; per frame it draws the flipper frames, the lamps, the ramp tiles
   * and the apron, about 0.4 MiB together. */
  config.js_texture_budget = 2 * 1024 * 1024;
#elif STOPWATCH_APP_MAZE
  /* The maze decodes the plate's pieces, the tray (512 KiB) and the glass
   * cover (256 KiB) among them, once per level to compose the plate, and
   * draws the gem frames every frame. */
  config.js_texture_budget = 2 * 1024 * 1024;
#elif STOPWATCH_APP_TENNIS
  /* The tennis court (512 KiB) stays decoded; a racket swing draws up to
   * six 16 KiB frames of one size level, the net and the ball frames are
   * smaller. */
  config.js_texture_budget = 2 * 1024 * 1024;
#else
  config.js_texture_budget = 1024 * 1024;
#endif
  config.js_gc_growth = 512 * 1024;
  /* The app task used 60,112 bytes of stack (measured). Internal RAM has
   * about that much in one block at this point, so the stack is in PSRAM, as
   * in AOT mode. */
  config.js_stack_limit = 96 * 1024;
  config.task_stack_bytes = 128 * 1024;
  config.task_stack_caps = MALLOC_CAP_SPIRAM;
#endif
  config.task_core = 1;

  ESP_ERROR_CHECK(xTaskCreatePinnedToCore(touch_task, "touch", 4096, NULL, 4,
                                          NULL, 0) == pdPASS
                      ? ESP_OK
                      : ESP_ERR_NO_MEM);
  m5_pocket_app *app = NULL;
  ESP_ERROR_CHECK(m5_pocket_app_start(&config, &app));
  stopwatch_services_set_app(app);
  ESP_LOGI(TAG, "running, free internal=%u psram=%u",
           (unsigned)heap_caps_get_free_size(MALLOC_CAP_INTERNAL),
           (unsigned)heap_caps_get_free_size(MALLOC_CAP_SPIRAM));
}
