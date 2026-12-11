//! AOT glue of the fidget spinner (apps/stopwatch-spinner): mount, board
//! values into device.ts, the request queue out. Everything else comes from
//! m5_pocket_aot. Derived from ../aot.
#![no_std]

extern crate alloc;

use alloc::{boxed::Box, string::String, vec::Vec};
use m5_pocket_aot::{bridge::Value, device_fields, DeviceApp, M5Host};
use microts::{Input, Ui};
use pocket_runtime::{GuestEnvironment, RuntimeError};

#[allow(dead_code)]
mod profile {
    include!(concat!(env!("OUT_DIR"), "/pocket_profile.rs"));
}
include!(concat!(env!("POCKETJS_AOT_DIR"), "/include.rs"));

type App = generated::AppApp<generated::AppModel, M5Host>;

pub struct Spinner {
    app: Box<App>,
}

impl DeviceApp for Spinner {
    fn mount(mut ui: Ui, environment: &GuestEnvironment<'_>) -> Result<Self, RuntimeError> {
        if environment.tick_hz != TICK_HZ
            || !ui.load_styles(include_bytes!(concat!(
                env!("POCKETJS_AOT_DIR"),
                "/styles.bin"
            )))
        {
            return Err(RuntimeError::InvalidConfiguration);
        }
        load_fonts_in_place(&mut ui);
        // The baked frames stay in flash as T8 IMG entries; a drawn frame is
        // copied into the heap and released beyond the budget when the
        // previous frame did not draw it.
        load_images_in_place(&mut ui);
        ui.core_mut().set_texture_budget(TEXTURE_BUDGET);
        let mut app = Box::new(App::new(
            M5Host(ui),
            generated::AppProps {},
            generated::AppModel::default(),
        ));
        let first = app.ui().initial_focus();
        app.ui_mut().set_focus(first);
        Ok(Self { app })
    }

    fn frame(&mut self, input: &Input) {
        self.app.frame(input);
    }

    fn invalidate(&mut self) {
        self.app.invalidate();
    }

    fn ui_mut(&mut self) -> &mut Ui {
        self.app.ui_mut()
    }

    /// The AOT counterpart of hostNumber in device.ts.
    fn value(&mut self, value: &Value<'_>) -> bool {
        let model = &mut self.app.model;
        if value.name == "uptimeMs" {
            *model.device_uptimeMs_mut() = value.number();
            *model.device_bridged_mut() = true;
            return true;
        }
        device_fields!(model, value, {
            "pointerDown" => device_pointerDown_mut,
            "pointerX" => device_pointerX_mut,
            "pointerY" => device_pointerY_mut,
            "keyA" => device_keyA_mut,
            "keyB" => device_keyB_mut,
            "gyroZ" => device_gyroZ_mut,
            "buttonSfx" => device_buttonSfx_mut,
            "buttonVibrate" => device_buttonVibrate_mut,
        })
    }

    fn event(&mut self, _event: &Value<'_>) -> bool {
        false
    }

    fn requests(&mut self) -> Option<&mut Vec<String>> {
        Some(self.app.model.device_requests_mut())
    }
}

/// Holds every frame of the blur level of a steady speed (at most 48
/// frames of 64 KiB), as main.c does in JS mode.
const TEXTURE_BUDGET: usize = 4 * 1024 * 1024;

m5_pocket_aot::export_app!(Spinner, profile, TICK_HZ);
