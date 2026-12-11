idf_component_register(
    SRCS "main.c" "services.c" "spectrum.c" "badge.c"
    INCLUDE_DIRS "."
    REQUIRES m5_pocket_app m5_bsp_stopwatch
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
        espressif__esp_jpeg
    EMBED_FILES "assets/boot_sfx.bin"
    EMBED_TXTFILES "assets/badge_config_ap.html")
target_compile_options(${COMPONENT_LIB} PRIVATE -Wall -Wextra -Werror)
m5_strict_warnings(${COMPONENT_LIB})

# The application this firmware embeds: the factory demo recreation
# (default), the fidget spinner (idf.py -DSTOPWATCH_APP=spinner), the tilt
# maze (-DSTOPWATCH_APP=maze), the pinball table (-DSTOPWATCH_APP=pinball)
# or the tennis game (-DSTOPWATCH_APP=tennis). All read the same board
# values and send the same requests (main/services.c).
set(STOPWATCH_APP "factory" CACHE STRING "StopWatch application: factory, spinner, maze, pinball or tennis")
set_property(CACHE STOPWATCH_APP PROPERTY STRINGS factory spinner maze pinball tennis)
if(STOPWATCH_APP STREQUAL "pinball")
    m5_pocket_app(
        TARGET ${COMPONENT_LIB}
        NAME stopwatch
        HOST_CONFIG "../../../apps/stopwatch-pinball/pocket.host.config.ts"
        AOT_CRATE "${CMAKE_CURRENT_LIST_DIR}/../aot-pinball")
    target_compile_definitions(${COMPONENT_LIB} PRIVATE STOPWATCH_APP_PINBALL=1)
elseif(STOPWATCH_APP STREQUAL "tennis")
    m5_pocket_app(
        TARGET ${COMPONENT_LIB}
        NAME stopwatch
        HOST_CONFIG "../../../apps/stopwatch-tennis/pocket.host.config.ts"
        AOT_CRATE "${CMAKE_CURRENT_LIST_DIR}/../aot-tennis")
    target_compile_definitions(${COMPONENT_LIB} PRIVATE STOPWATCH_APP_TENNIS=1)
elseif(STOPWATCH_APP STREQUAL "maze")
    m5_pocket_app(
        TARGET ${COMPONENT_LIB}
        NAME stopwatch
        HOST_CONFIG "../../../apps/stopwatch-maze/pocket.host.config.ts"
        AOT_CRATE "${CMAKE_CURRENT_LIST_DIR}/../aot-maze")
    target_compile_definitions(${COMPONENT_LIB} PRIVATE STOPWATCH_APP_MAZE=1)
elseif(STOPWATCH_APP STREQUAL "spinner")
    m5_pocket_app(
        TARGET ${COMPONENT_LIB}
        NAME stopwatch
        HOST_CONFIG "../../../apps/stopwatch-spinner/pocket.host.config.ts"
        AOT_CRATE "${CMAKE_CURRENT_LIST_DIR}/../aot-spinner")
    target_compile_definitions(${COMPONENT_LIB} PRIVATE STOPWATCH_APP_SPINNER=1)
elseif(STOPWATCH_APP STREQUAL "factory")
    m5_pocket_app(
        TARGET ${COMPONENT_LIB}
        NAME stopwatch
        HOST_CONFIG "../../../apps/stopwatch-factory/pocket.host.config.ts")
else()
    message(FATAL_ERROR "STOPWATCH_APP must be factory, spinner, maze, pinball or tennis, not ${STOPWATCH_APP}")
endif()
