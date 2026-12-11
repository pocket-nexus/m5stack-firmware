//! Build script of the spinner's AOT crate: the exported host profile. The
//! generated `load_images_in_place` reads the baked frames in place
//! (docs/APP-HOST.md "Images").
fn main() {
    m5_pocket_aot_build::emit();
}
