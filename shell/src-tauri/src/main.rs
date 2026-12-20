// Nova IDE 桌面壳：仅负责窗口与系统集成，业务逻辑在 @nova/core（TS）
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use base64::Engine as _;
use std::collections::HashMap;
use std::fs;
use std::io::{Read, Write};
use std::path::Path;
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::Mutex;
use std::thread;
use tauri::Emitter;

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

/// 自动打开的工作区（NOVA_WORKSPACE 环境变量，供 E2E 冒烟/开发用）
#[tauri::command]
fn nova_workspace() -> Option<String> {
    std::env::var("NOVA_WORKSPACE").ok().filter(|v| !v.is_empty())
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

/* ============ 子进程字节桥（LSP/DAP 复用）============ */

struct ProcHandle {
    child: Child,
    stdin: ChildStdin,
}

static PROCS: Mutex<Option<HashMap<u32, ProcHandle>>> = Mutex::new(None);
static NEXT_PROC_ID: AtomicU32 = AtomicU32::new(1);

fn b64(bytes: &[u8]) -> String {
    base64::engine::general_purpose::STANDARD.encode(bytes)
}

/// 启动子进程（LSP/DAP 服务器等），stdout/stderr 以 base64 分块经事件转发
#[tauri::command]
fn proc_start(
    app: tauri::AppHandle,
    cmd: String,
    args: Vec<String>,
    cwd: Option<String>,
) -> Result<u32, String> {
    let mut child = Command::new(&cmd)
        .args(&args)
        .current_dir(cwd.as_deref().unwrap_or("."))
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("启动失败 {cmd}: {e}"))?;
    let id = NEXT_PROC_ID.fetch_add(1, Ordering::SeqCst);
    let stdin = child.stdin.take().ok_or("缺少 stdin")?;
    let stdout = child.stdout.take().ok_or("缺少 stdout")?;
    let stderr = child.stderr.take().ok_or("缺少 stderr")?;

    let streams: Vec<(&str, Box<dyn Read + Send>)> =
        vec![("stdout", Box::new(stdout)), ("stderr", Box::new(stderr))];
    for (stream, mut src) in streams {
        let app = app.clone();
        thread::spawn(move || {
            let mut buf = [0u8; 16384];
            loop {
                match src.read(&mut buf) {
                    Ok(0) | Err(_) => break,
                    Ok(n) => {
                        let _ = app.emit(
                            "proc-data",
                            serde_json::json!({ "id": id, "stream": stream, "data": b64(&buf[..n]) }),
                        );
                    }
                }
            }
            let _ = app.emit("proc-eof", serde_json::json!({ "id": id, "stream": stream }));
        });
    }

    PROCS.lock().unwrap().get_or_insert_with(HashMap::new).insert(id, ProcHandle { child, stdin });
    Ok(id)
}

/// 向子进程 stdin 写入（base64）
#[tauri::command]
fn proc_write(id: u32, data: String) -> Result<(), String> {
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(data.as_bytes())
        .map_err(|e| e.to_string())?;
    let mut guard = PROCS.lock().unwrap();
    let map = guard.as_mut().ok_or("无运行中的进程")?;
    let p = map.get_mut(&id).ok_or(format!("进程不存在: {id}"))?;
    p.stdin.write_all(&bytes).map_err(|e| e.to_string())?;
    p.stdin.flush().map_err(|e| e.to_string())
}

/// 终止子进程
#[tauri::command]
fn proc_stop(id: u32) -> Result<(), String> {
    let mut guard = PROCS.lock().unwrap();
    if let Some(map) = guard.as_mut() {
        if let Some(mut p) = map.remove(&id) {
            let _ = p.child.kill();
            let _ = p.child.wait();
        }
    }
    Ok(())
}

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            pick_folder,
            nova_root,
            nova_workspace,
            read_dir,
            read_file,
            write_file,
            proc_start,
            proc_write,
            proc_stop
        ])
        .run(tauri::generate_context!())
        .expect("error while running Nova IDE");
}
