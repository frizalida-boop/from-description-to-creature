@echo off
cd /d "%~dp0"
start "" /min cmd /c "timeout /t 2 /nobreak >nul & start http://localhost:8765/"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0server.ps1"
