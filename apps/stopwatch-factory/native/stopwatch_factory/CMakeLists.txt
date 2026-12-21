idf_component_register(
    SRCS "src/services.c" "src/spectrum.c" "src/badge.c" "src/plugin.c"
    INCLUDE_DIRS "include"
    PRIV_INCLUDE_DIRS "src"
    REQUIRES m5_bsp_stopwatch pocket_app
    PRIV_REQUIRES
        nvs_flash
        esp_timer
        freertos
        log
        heap
        esp_wifi
        esp_netif
        esp_event
        esp_http_server
        fatfs
        wear_levelling
        vfs
        lwip
    EMBED_FILES "assets/boot_sfx.bin"
    EMBED_TXTFILES "assets/badge_config_ap.html"
    REQUIRED_IDF_TARGETS esp32s3
)
target_compile_options(${COMPONENT_LIB} PRIVATE -Wall -Wextra -Werror)
if(COMMAND pocket_strict_warnings)
    pocket_strict_warnings(${COMPONENT_LIB})
endif()
