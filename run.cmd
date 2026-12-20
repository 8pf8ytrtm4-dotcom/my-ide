@echo off
REM Nova IDE run entry: shell (from T2) or core demo
setlocal
cd /d "%~dp0"
call "%~dp0build.cmd" || exit /b 1
if exist "%~dp0packages\shell\start.cmd" (
  call "%~dp0packages\shell\start.cmd"
) else (
  echo [run] shell not ready (T2), running core demo:
  call npm run demo -w @nova/core
)
endlocal
