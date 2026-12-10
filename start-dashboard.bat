@echo off
rem Double-click to open the GreenBench dashboard on this computer. Close this window to stop it.
cd /d "%~dp0"
if not exist ".venv\Scripts\greenbench.exe" (
  echo GreenBench is not installed here yet. See "Quick start" in README.md.
  pause
  exit /b 1
)
start "" /b cmd /c "timeout /t 4 /nobreak >nul & start http://127.0.0.1:8000/cnn"
".venv\Scripts\greenbench.exe" serve --port 8000
pause
