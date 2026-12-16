/* SPDX-License-Identifier: MIT */
/* Tab5 factory sound plugin: plays the factory MP3 clips, tone sequences, and
 * 3 s microphone record-and-playback test over `m5_bsp_tab5` codecs. */
#include "esp_log.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "m5/tab5.h"
#include "sound.h"
#include "tab5_sound_plugin.h"
#include <string.h>

static const char *TAG = "tab5_sound_plugin";

static bool named(const m5_pocket_request *request, const char *name) {
  return request->name_length == strlen(name) &&
         memcmp(request->name, name, request->name_length) == 0;
}

static int arg(const m5_pocket_request *request, size_t index) {
  return index < request->argc ? (int)request->args[index] : 0;
}

void tab5_sound_plugin_init(void) {
  if (tab5_sound_start() != ESP_OK)
    ESP_LOGE(TAG, "audio codecs");
  tab5_sound_set_volume(60);
}

void tab5_sound_plugin_before_frame(void *context) {
  (void)context;
  m5_pocket_bridge_set_number("recordTestState", tab5_sound_record_state());
  m5_pocket_bridge_set_bool("musicPlaying", tab5_sound_music_playing());
  float left[TAB5_SOUND_COLUMNS], right[TAB5_SOUND_COLUMNS];
  if (tab5_sound_columns(left, right)) {
    m5_pocket_bridge_set_array("captureLeft", left, TAB5_SOUND_COLUMNS);
    m5_pocket_bridge_set_array("captureRight", right, TAB5_SOUND_COLUMNS);
  }
}

void tab5_sound_plugin_on_request(void *context,
                                  const m5_pocket_request *request) {
  (void)context;
  if (named(request, "volume")) {
    tab5_sound_set_volume(arg(request, 0));
  } else if (named(request, "tone")) {
    int notes[8];
    size_t count = 0;
    for (size_t i = 1; i < request->argc && count < 8; i++)
      notes[count++] = arg(request, i);
    tab5_sound_tones(notes, count, arg(request, 0));
  } else if (named(request, "sound")) {
    tab5_sound_clip(TAB5_CLIP_STARTUP);
  } else if (named(request, "capture")) {
    tab5_sound_capture(arg(request, 0));
  } else if (named(request, "recordTest")) {
    tab5_sound_record_test(arg(request, 0));
  } else if (named(request, "music")) {
    if (arg(request, 0))
      tab5_sound_clip(TAB5_CLIP_MUSIC);
    else
      tab5_sound_stop_music();
  } else if (named(request, "power") && arg(request, 0) != 2) {
    tab5_sound_clip(TAB5_CLIP_SHUTDOWN);
    m5_tab5_backlight_set(0);
    vTaskDelay(pdMS_TO_TICKS(100));
    while (tab5_sound_busy())
      vTaskDelay(pdMS_TO_TICKS(100));
  }
}
