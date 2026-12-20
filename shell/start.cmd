@echo off
REM Start Nova IDE shell in Tauri dev mode
setlocal
cd /d "%~dp0"
if not exist "..\node_modules" (
  echo [shell] installing dependencies ...
  call npm install --no-audit --no-fund || exit /b 1
)
call npm run tauri dev
endlocal
