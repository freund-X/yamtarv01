@echo off
setlocal
title Naditantra local preview
cd /d "%~dp0" || exit /b 1
if not exist ".venv\Scripts\python.exe" (
  echo The project Python environment is missing.
  pause
  exit /b 1
)
if not exist "web\index.html" (
  echo Keep this launcher in the Naditantra project folder.
  pause
  exit /b 1
)
".venv\Scripts\python.exe" -B -u -c "import os, webbrowser, http.server as http; os.chdir('web'); server = http.ThreadingHTTPServer(('127.0.0.1', 8000), http.SimpleHTTPRequestHandler); url = 'http://127.0.0.1:8000/'; print('Naditantra', url, '\nClose this window to stop the preview.'); webbrowser.open_new_tab(url); server.serve_forever()"
if errorlevel 1 pause
