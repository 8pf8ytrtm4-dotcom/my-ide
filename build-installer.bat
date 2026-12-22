@echo off
rem ============================================================
rem  Nova IDE - Windows installer build (T17)
rem  Output: shell\src-tauri\target\release\bundle\nsis\*.exe
rem ============================================================
setlocal
cd /d "%~dp0"

echo [1/3] Frontend typecheck + build...
call build.cmd
if errorlevel 1 (
  echo [FAIL] typecheck failed, aborted.
  exit /b 1
)

echo [2/3] Rust release build + NSIS packaging (first run downloads NSIS)...
npx tauri build
if errorlevel 1 (
  echo [FAIL] tauri build failed.
  exit /b 1
)

echo [3/3] Done. Installers:
dir /b "shell\src-tauri\target\release\bundle\nsis\*.exe"
endlocal
