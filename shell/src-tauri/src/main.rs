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

/// 读文件原始字节（base64）——编码检测/转换用，不做 UTF-8 lossy
#[tauri::command]
fn read_file_b64(path: String) -> Result<String, String> {
    let bytes = fs::read(&path).map_err(|e| e.to_string())?;
    if bytes.len() > 4 * 1024 * 1024 {
        return Err(format!("文件过大（{} MB）", bytes.len() / 1024 / 1024));
    }
    Ok(b64(&bytes))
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

/// 用户配置目录（%APPDATA%/NovaIDE，AI 配置等持久化）
#[tauri::command]
fn nova_config_dir() -> Option<String> {
    let base = std::env::var("APPDATA").ok()?;
    let dir = Path::new(&base).join("NovaIDE");
    fs::create_dir_all(&dir).ok()?;
    Some(dir.to_string_lossy().to_string())
}

/// 用系统默认浏览器打开 URL
#[tauri::command]
fn open_url(url: String) -> Result<(), String> {
    if !(url.starts_with("https://") || url.starts_with("http://")) {
        return Err("仅允许 http(s) URL".to_string());
    }
    Command::new("cmd")
        .args(["/c", "start", "", &url])
        .spawn()
        .map(|_| ())
        .map_err(|e| e.to_string())
}

/* ============ 终端 PTY（T7 内置终端）============ */

struct TermHandle {
    master: Box<dyn portable_pty::MasterPty + Send>,
    writer: Box<dyn Write + Send>,
    child: Box<dyn portable_pty::Child + Send + Sync>,
}

static TERMS: Mutex<Option<HashMap<u32, TermHandle>>> = Mutex::new(None);
static NEXT_TERM_ID: AtomicU32 = AtomicU32::new(1);

/// 启动终端会话（ConPTY），输出经 `term-data` 事件以 base64 转发
#[tauri::command]
fn term_start(app: tauri::AppHandle, shell: Option<String>, cwd: Option<String>) -> Result<u32, String> {
    let program = match shell.as_deref() {
        Some("powershell") => "powershell.exe".to_string(),
        Some("pwsh") => "pwsh.exe".to_string(),
        Some("bash") => "bash.exe".to_string(),
        Some("cmd") | None => std::env::var("COMSPEC").unwrap_or_else(|_| "cmd.exe".to_string()),
        Some(other) => other.to_string(),
    };
    let pair = portable_pty::native_pty_system()
        .openpty(portable_pty::PtySize { rows: 30, cols: 100, pixel_width: 0, pixel_height: 0 })
        .map_err(|e| e.to_string())?;
    let mut cmd = portable_pty::CommandBuilder::new(&program);
    if let Some(dir) = cwd {
        cmd.cwd(dir);
    }
    let slave = pair.slave;
    let child = slave.spawn_command(cmd).map_err(|e| format!("启动终端失败 {program}: {e}"))?;
    drop(slave);
    let mut reader = pair.master.try_clone_reader().map_err(|e| e.to_string())?;
    let writer = pair.master.take_writer().map_err(|e| e.to_string())?;
    let id = NEXT_TERM_ID.fetch_add(1, Ordering::SeqCst);

    thread::spawn(move || {
        let mut buf = [0u8; 8192];
        loop {
            match reader.read(&mut buf) {
                Ok(0) | Err(_) => break,
                Ok(n) => {
                    let _ = app.emit("term-data", serde_json::json!({ "id": id, "data": b64(&buf[..n]) }));
                }
            }
        }
        let _ = app.emit("term-eof", serde_json::json!({ "id": id }));
    });

    TERMS
        .lock()
        .unwrap()
        .get_or_insert_with(HashMap::new)
        .insert(id, TermHandle { master: pair.master, writer, child });
    Ok(id)
}

/// 向终端写入按键/输入（base64）
#[tauri::command]
fn term_write(id: u32, data: String) -> Result<(), String> {
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(data.as_bytes())
        .map_err(|e| e.to_string())?;
    let mut guard = TERMS.lock().unwrap();
    let map = guard.as_mut().ok_or("无终端会话")?;
    let t = map.get_mut(&id).ok_or(format!("终端不存在: {id}"))?;
    t.writer.write_all(&bytes).map_err(|e| e.to_string())?;
    t.writer.flush().map_err(|e| e.to_string())
}

/// 终端窗口尺寸变化（ConPTY resize）
#[tauri::command]
fn term_resize(id: u32, cols: u16, rows: u16) -> Result<(), String> {
    let guard = TERMS.lock().unwrap();
    let map = guard.as_ref().ok_or("无终端会话")?;
    let t = map.get(&id).ok_or(format!("终端不存在: {id}"))?;
    t.master
        .resize(portable_pty::PtySize { rows, cols, pixel_width: 0, pixel_height: 0 })
        .map_err(|e| e.to_string())
}

/// 关闭终端会话（kill 子进程，master/drop 触发 EOF）
#[tauri::command]
fn term_kill(id: u32) -> Result<(), String> {
    let mut guard = TERMS.lock().unwrap();
    if let Some(map) = guard.as_mut() {
        if let Some(mut t) = map.remove(&id) {
            let _ = t.child.kill();
        }
    }
    Ok(())
}

/* ============ 工具链探测（T9）============ */

#[derive(serde::Serialize)]
struct ToolInfo {
    name: String,
    path: Option<String>,
    version: Option<String>,
    /// path=PATH 命中 / custom=用户自定义 / msys2=MSYS2 安装 / missing=未安装
    source: String,
}

#[derive(serde::Deserialize)]
struct CustomTool {
    name: String,
    path: String,
}

/// PATH 查找（含 PATHEXT 常见后缀）
fn which(name: &str) -> Option<String> {
    let path_var = std::env::var("PATH").ok()?;
    for dir in path_var.split(';') {
        if dir.is_empty() {
            continue;
        }
        // 优先带扩展名（npm.cmd 而非无后缀的 npm 脚本）
        for ext in [".exe", ".cmd", ".bat", ".com", ""] {
            let p = Path::new(dir).join(format!("{name}{ext}"));
            if p.is_file() {
                return Some(p.to_string_lossy().to_string());
            }
        }
    }
    None
}

/// 取工具版本（--version，空则试 -version），取首行
fn tool_version(exe: &str) -> Option<String> {
    for arg in ["--version", "-version"] {
        let Ok(out) = Command::new(exe).arg(arg).output() else { continue };
        let mut s = String::from_utf8_lossy(&out.stdout).to_string();
        if s.trim().is_empty() {
            s = String::from_utf8_lossy(&out.stderr).to_string();
        }
        if let Some(line) = s.lines().map(str::trim).find(|l| !l.is_empty()) {
            return Some(line.to_string());
        }
    }
    None
}

/// 探测已知工具链（PATH）+ 用户自定义 + MSYS2
#[tauri::command]
fn tool_detect(custom: Vec<CustomTool>) -> Vec<ToolInfo> {
    const KNOWN: &[&str] = &[
        "node", "npm", "python", "pip", "gcc", "g++", "clang", "rustc", "cargo", "go", "java",
        "git", "cmake", "make", "dotnet", "php", "ruby", "perl", "docker",
    ];
    let mut tools: Vec<ToolInfo> = KNOWN
        .iter()
        .map(|name| match which(name) {
            Some(p) => ToolInfo {
                name: name.to_string(),
                version: tool_version(&p),
                path: Some(p),
                source: "path".to_string(),
            },
            None => ToolInfo { name: name.to_string(), path: None, version: None, source: "missing".to_string() },
        })
        .collect();
    for c in &custom {
        tools.push(ToolInfo {
            name: c.name.clone(),
            version: tool_version(&c.path),
            path: Some(c.path.clone()),
            source: "custom".to_string(),
        });
    }
    for base in ["C:\\msys64", "D:\\msys64", "C:\\msys32"] {
        if Path::new(base).is_dir() {
            let pacman = Path::new(base).join("usr\\bin\\pacman.exe");
            tools.push(ToolInfo {
                name: "msys2".to_string(),
                version: if pacman.is_file() { Some("pacman 可用".to_string()) } else { None },
                path: Some(base.to_string()),
                source: "msys2".to_string(),
            });
            break;
        }
    }
    tools
}

/// T14: 容器/虚拟机/远程运行时探测
/// 注意：wsl.exe 始终存在于 System32，即使 WSL 功能未安装——
/// 必须用 `wsl --list --quiet` 的退出码判断（未安装时返回非0）。
#[tauri::command]
fn runtime_detect() -> RuntimeInfo {
    let wsl_ok = Command::new("wsl")
        .args(["--list", "--quiet"])
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .map(|s| s.success())
        .unwrap_or(false);
    RuntimeInfo {
        docker: which("docker").is_some(),
        podman: which("podman").is_some(),
        wsl: wsl_ok,
        ssh: which("ssh").is_some(),
    }
}

#[derive(serde::Serialize)]
struct RuntimeInfo {
    docker: bool,
    podman: bool,
    wsl: bool,
    ssh: bool,
}

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            pick_folder,
            nova_root,
            nova_workspace,
            nova_config_dir,
            read_dir,
            read_file,
            read_file_b64,
            write_file,
            proc_start,
            proc_write,
            proc_stop,
            term_start,
            term_write,
            term_resize,
            term_kill,
            tool_detect,
            open_url,
            runtime_detect
        ])
        .run(tauri::generate_context!())
        .expect("error while running Nova IDE");
}
