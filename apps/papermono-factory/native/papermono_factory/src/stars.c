/* SPDX-License-Identifier: MIT */
#include "stars.h"

#include "esp_check.h"
#include "esp_event.h"
#include "esp_netif.h"
#include "esp_wifi.h"
#include "pocket_app/bridge.h"
#include <stdbool.h>
#include <stdlib.h>
#include <string.h>

static const char *TAG = "papermono_wifi";

#define RECORDS 32
#define SHOWN 14
#define NAME_BYTES 32
_Static_assert(CONFIG_POCKET_BRIDGE_TEXT_MAX >= SHOWN * (NAME_BYTES + 1),
               "the names do not fit in one bridge text");

static unsigned s_scans;

static esp_err_t radio_on(void) {
  static bool ready;
  if (!ready) {
    ESP_RETURN_ON_ERROR(esp_netif_init(), TAG, "netif");
    const esp_err_t loop = esp_event_loop_create_default();
    if (loop != ESP_ERR_INVALID_STATE)
      ESP_RETURN_ON_ERROR(loop, TAG, "event loop");
    ESP_RETURN_ON_FALSE(esp_netif_create_default_wifi_sta() != NULL, ESP_FAIL,
                        TAG, "station");
    ready = true;
  }
  const wifi_init_config_t config = WIFI_INIT_CONFIG_DEFAULT();
  ESP_RETURN_ON_ERROR(esp_wifi_init(&config), TAG, "init");
  esp_err_t err = esp_wifi_set_storage(WIFI_STORAGE_RAM);
  if (err == ESP_OK)
    err = esp_wifi_set_mode(WIFI_MODE_STA);
  if (err == ESP_OK)
    err = esp_wifi_start();
  if (err != ESP_OK)
    (void)esp_wifi_deinit();
  return err;
}

static void radio_off(void) {
  (void)esp_wifi_stop();
  (void)esp_wifi_deinit();
}

static int by_strength(const void *a, const void *b) {
  return ((const wifi_ap_record_t *)b)->rssi -
         ((const wifi_ap_record_t *)a)->rssi;
}

/* The font has ASCII: every other character becomes one `*`. */
static size_t printable(const uint8_t *ssid, char *out) {
  size_t length = 0;
  for (size_t i = 0; i < NAME_BYTES && ssid[i] != 0; ++i) {
    if (ssid[i] >= 0x20 && ssid[i] < 0x7f)
      out[length++] = (char)ssid[i];
    else if ((ssid[i] & 0xc0) != 0x80)
      out[length++] = '*';
  }
  out[length] = 0;
  return length;
}

static void publish(wifi_ap_record_t *records, uint16_t count) {
  char names[SHOWN * (NAME_BYTES + 1) + 1] = "";
  char shown[SHOWN][NAME_BYTES + 1];
  float rssi[SHOWN];
  size_t n = 0, at = 0;
  qsort(records, count, sizeof(records[0]), by_strength);
  for (uint16_t i = 0; i < count && n < SHOWN; ++i) {
    const size_t length = printable(records[i].ssid, shown[n]);
    bool known = length == 0; /* hidden networks have no name */
    for (size_t k = 0; k < n && !known; ++k)
      known = strcmp(shown[k], shown[n]) == 0;
    if (known)
      continue;
    if (n > 0)
      names[at++] = '\n';
    memcpy(names + at, shown[n], length + 1);
    at += length;
    rssi[n++] = records[i].rssi;
  }
  (void)pocket_bridge_set_text("wifiNames", names);
  (void)pocket_bridge_set_array("wifiRssi", rssi, n);
  ESP_LOGI(TAG, "%u access points, %u names", (unsigned)count, (unsigned)n);
}

void stars_scan(void) {
  uint16_t count = RECORDS;
  wifi_ap_record_t *records = calloc(RECORDS, sizeof(records[0]));
  if (records == NULL)
    return;
  esp_err_t err = radio_on();
  if (err == ESP_OK) {
    err = esp_wifi_scan_start(NULL, true);
    if (err == ESP_OK)
      err = esp_wifi_scan_get_ap_records(&count, records);
    radio_off();
  }
  if (err == ESP_OK)
    publish(records, count);
  else
    ESP_LOGE(TAG, "scan: %s", esp_err_to_name(err));
  free(records);
  (void)pocket_bridge_set_number("wifiScans", ++s_scans);
}
