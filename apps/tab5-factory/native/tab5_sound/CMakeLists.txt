idf_component_register(
    SRCS "src/sound.c" "src/plugin.c"
    INCLUDE_DIRS "include"
    PRIV_INCLUDE_DIRS "src"
    REQUIRES m5_bsp_tab5 pocket_app
    PRIV_REQUIRES freertos heap log
    EMBED_FILES
        "audio/startup_sfx.mp3"
        "audio/shutdown_sfx.mp3"
        "audio/canon_in_d.mp3"
    REQUIRED_IDF_TARGETS esp32p4
)
if(COMMAND pocket_strict_warnings)
    pocket_strict_warnings(${COMPONENT_LIB})
endif()
