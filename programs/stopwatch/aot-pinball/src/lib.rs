//! AOT glue of the pinball table (apps/stopwatch-pinball): mount, board
//! values into device.ts, the request queue out, and the diorama pump: the
//! compiled `@pocketjs/framework/diorama` module's tape to the engine after
//! each frame and the engine's events into its inbox before it. Everything
//! else comes from m5_pocket_aot, which installs the diorama engine (feature
//! `diorama`) and forwards the board's accelerometer samples to it; the
//! runtime sends the held keys to the engine before each frame's ticks, so
//! the flippers and the plunger move without the model.
#![no_std]

extern crate alloc;

use alloc::{boxed::Box, string::String, vec::Vec};
use m5_pocket_aot::{bridge::Value, device_fields, pocket_diorama::pump::Pump, DeviceApp, M5Host};
use microts::{Input, Ui};
use pocket_runtime::{GuestEnvironment, RuntimeError};

#[allow(dead_code)]
mod profile {
    include!(concat!(env!("OUT_DIR"), "/pocket_profile.rs"));
}
include!(concat!(env!("POCKETJS_AOT_DIR"), "/include.rs"));

type App = generated::AppApp<generated::AppModel, M5Host>;

pub struct Pinball {
    app: Box<App>,
    pump: Pump,
    /// Texture handles of the module's image names, in order.
    handles: Vec<i32>,
}

impl DeviceApp for Pinball {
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
        // The kit pictures stay in flash; the diorama decodes the table
        // picture once to compose the plate and the layers it draws stay
        // resident.
        load_images_in_place(&mut ui);
        ui.core_mut().set_texture_budget(TEXTURE_BUDGET);
        let mut app = Box::new(App::new(
            M5Host(ui),
            generated::AppProps {},
            generated::AppModel::default(),
        ));
        let first = app.ui().initial_focus();
        app.ui_mut().set_focus(first);
        Ok(Self { app, pump: Pump::new(), handles: Vec::new() })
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

    fn diorama_receive(&mut self) {
        let mut inbox = core::mem::take(self.app.model.diorama_inbox_mut());
        self.pump.receive(&mut self.app.ui_mut().core_mut(), &mut inbox);
        *self.app.model.diorama_inbox_mut() = inbox;
    }

    fn diorama_send(&mut self) {
        // Resolve the image names the frame added, then send the tape.
        let names = self.app.model.diorama_images().len();
        while self.handles.len() < names {
            let name = self.app.model.diorama_images()[self.handles.len()].clone();
            self.handles.push(self.app.ui().image_texture(&name).unwrap_or(-1));
        }
        let mut tape = core::mem::take(self.app.model.diorama_tape_mut());
        self.pump.send_resolved(&mut self.app.ui_mut().core_mut(), &mut tape, &self.handles);
        *self.app.model.diorama_tape_mut() = tape;
    }
}

/// Decoded package textures kept past a frame: the kit's layers (the 512 px
/// table is decoded once to compose the plate; the flipper frames, lamps,
/// ramp tiles and apron are drawn every frame).
const TEXTURE_BUDGET: usize = 2 * 1024 * 1024;

m5_pocket_aot::export_app!(Pinball, profile, TICK_HZ);
