idf_component_register(
    SRCS
        "src/plugin.c"
        "src/expander.c"
        "src/mic.c"
        "src/stars.c"
        "src/bmi270.c"
        "src/bmi270_config.c"
        "src/rx8130.c"
    INCLUDE_DIRS "include"
    PRIV_INCLUDE_DIRS "src"
    REQUIRES m5_bsp_papermono pocket_app
    PRIV_REQUIRES
        nvs_flash
        esp_timer
        freertos
        log
        esp_wifi
        esp_netif
        esp_event
        esp_driver_i2c
        esp_driver_i2s
        esp_hw_support
    REQUIRED_IDF_TARGETS esp32s3
)
target_compile_options(${COMPONENT_LIB} PRIVATE -Wall -Wextra -Werror)
if(COMMAND pocket_strict_warnings)
    pocket_strict_warnings(${COMPONENT_LIB})
endif()
