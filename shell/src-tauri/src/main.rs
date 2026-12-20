// Nova IDE 桌面壳：仅负责窗口与系统集成，业务逻辑在 @nova/core（TS）
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::fs;
use std::path::Path;

#[derive(serde::Serialize)]
struct DirEntryInfo {
    name: String,
    path: String,
    is_dir: bool,
    size: u64,
}

/// 系统目录选择器（打开工作区）
#[tauri::command]
fn pick_folder() -> Option<String> {
    rfd::FileDialog::new().pick_folder().map(|p| p.to_string_lossy().to_string())
}

/// 定位 Nova 根目录（含 plugins/ 的祖先目录；NOVA_ROOT 可覆盖，打包后由安装器设置）
#[tauri::command]
fn nova_root() -> Option<String> {
    if let Ok(v) = std::env::var("NOVA_ROOT") {
        if !v.is_empty() {
            return Some(v);
        }
    }
    let mut dir = std::env::current_dir().ok()?;
    loop {
        if dir.join("plugins").is_dir() {
            return Some(dir.to_string_lossy().replace('\\', "/"));
        }
        if !dir.pop() {
            return None;
        }
    }
}

/// 列目录（目录在前，按名称排序）
#[tauri::command]
fn read_dir(path: String) -> Result<Vec<DirEntryInfo>, String> {
    let rd = fs::read_dir(&path).map_err(|e| e.to_string())?;
    let mut entries: Vec<DirEntryInfo> = Vec::new();
    for item in rd {
        let item = item.map_err(|e| e.to_string())?;
        let meta = item.metadata().map_err(|e| e.to_string())?;
        entries.push(DirEntryInfo {
            name: item.file_name().to_string_lossy().to_string(),
            path: item.path().to_string_lossy().to_string(),
            is_dir: meta.is_dir(),
            size: if meta.is_file() { meta.len() } else { 0 },
        });
    }
    entries.sort_by(|a, b| b.is_dir.cmp(&a.is_dir).then(a.name.to_lowercase().cmp(&b.name.to_lowercase())));
    Ok(entries)
}

/// 读文件（UTF-8 lossy；二进制文件由前端按 \u{FFFD} 判断）
#[tauri::command]
fn read_file(path: String) -> Result<String, String> {
    let bytes = fs::read(&path).map_err(|e| e.to_string())?;
    if bytes.len() > 4 * 1024 * 1024 {
        return Err(format!("文件过大（{} MB），T3 暂限 4MB", bytes.len() / 1024 / 1024));
    }
    Ok(String::from_utf8_lossy(&bytes).to_string())
}

/// 写文件（保存）
#[tauri::command]
fn write_file(path: String, content: String) -> Result<(), String> {
    if let Some(parent) = Path::new(&path).parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    fs::write(&path, content).map_err(|e| e.to_string())
}

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            pick_folder,
            nova_root,
            read_dir,
            read_file,
            write_file
        ])
        .run(tauri::generate_context!())
        .expect("error while running Nova IDE");
}
