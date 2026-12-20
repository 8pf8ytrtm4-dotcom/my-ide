@echo off
REM Nova IDE unified build script (reuse from T1)
setlocal
cd /d "%~dp0"
if not exist node_modules (
  echo [build] npm install ...
  call npm install || exit /b 1
)
echo [build] tsc -b
call npx tsc -b || exit /b 1
echo [build] OK
endlocal
