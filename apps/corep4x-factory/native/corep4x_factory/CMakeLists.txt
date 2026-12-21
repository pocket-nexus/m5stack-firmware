idf_component_register(
    SRCS
        "src/audio_draw.c"
        "src/audio_dsp.c"
        "src/audio_music.c"
        "src/audio_player.c"
        "src/audio_rec.c"
        "src/imu_view.c"
        "src/ir_nec.c"
        "src/net_ping.c"
        "src/plugin.c"
        "src/services.c"
        "src/svc_audio.c"
        "src/svc_canvas.c"
        "src/svc_i2c.c"
        "src/svc_imu.c"
        "src/svc_ir.c"
        "src/svc_net.c"
        "src/svc_power.c"
        "src/svc_rtc.c"
        "src/svc_storage.c"
    INCLUDE_DIRS "include"
    PRIV_INCLUDE_DIRS "src"
    REQUIRES m5_bsp_corep4x m5_target_corep4x pocket_app
    PRIV_REQUIRES
        esp_app_format
        esp_driver_dma
        esp_driver_gpio
        esp_driver_rmt
        esp_driver_sdspi
        esp_driver_spi
        esp_eth
        esp_event
        esp_lcd
        esp_mm
        esp_netif
        esp_timer
        fatfs
        heap
        log
        lwip
        nvs_flash
        sdmmc
        spiffs
    REQUIRED_IDF_TARGETS esp32p4
)
if(COMMAND pocket_strict_warnings)
    pocket_strict_warnings(${COMPONENT_LIB})
endif()

if(NOT CMAKE_BUILD_EARLY_EXPANSION)
    # Face textures of the IMU window's device model (RGB565, 4-byte aligned).
    foreach(face front back top bottom left right)
        target_add_binary_data(${COMPONENT_LIB}
            "${CMAKE_CURRENT_LIST_DIR}/assets/imu/corep4x_${face}.rgb565"
            BINARY ALIGN 4)
    endforeach()

    # Embedded PCM tracks (16-bit, 4-byte aligned).
    target_add_binary_data(${COMPONENT_LIB}
        "${CMAKE_CURRENT_LIST_DIR}/assets/audio/candy_wind_pcm_1ch_44.1k_16bit_45s.pcm"
        BINARY ALIGN 4 RENAME_TO candy_wind_wav)
    target_add_binary_data(${COMPONENT_LIB}
        "${CMAKE_CURRENT_LIST_DIR}/assets/audio/startup_pcm_2ch_16k_16bit_4s.pcm"
        BINARY ALIGN 4 RENAME_TO startup_wav)

    # Empty SPIFFS image for the "storage" partition so REC never formats at runtime.
    set(storage_dir "${CMAKE_BINARY_DIR}/storage_empty")
    file(MAKE_DIRECTORY "${storage_dir}")
    spiffs_create_partition_image(storage "${storage_dir}" FLASH_IN_PROJECT)
endif()
