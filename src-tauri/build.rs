fn main() {
    tauri_build::build();
    println!("cargo:rerun-if-changed=migrations");
    println!("cargo:rerun-if-env-changed=XYLORAQ_UPDATER_PUBLIC_KEY");
    println!("cargo:rerun-if-env-changed=XYLORAQ_UPDATER_ENDPOINT");
    println!("cargo:rerun-if-env-changed=XYLORAQ_UPDATER_TARGET");
    println!("cargo:rerun-if-env-changed=XYLORAQ_RELEASE_CHANNEL");
}
