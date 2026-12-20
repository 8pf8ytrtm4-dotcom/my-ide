// Nova IDE 桌面壳：仅负责窗口与系统集成，业务逻辑在 @nova/core（TS）
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("error while running Nova IDE");
}
