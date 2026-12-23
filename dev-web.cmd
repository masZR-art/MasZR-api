@echo off
setlocal
cd /d "%~dp0web"
set "VITE_REACT_APP_SERVER_URL=http://127.0.0.1:3000"
bun install --frozen-lockfile
if errorlevel 1 goto failed
bun run dev --host 127.0.0.1 --port 5173
if not errorlevel 1 exit /b 0
:failed
pause
exit /b 1
