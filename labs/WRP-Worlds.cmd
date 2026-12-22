@echo off
cd /d "%~dp0"
python -B tools\worlds.py --profile "%LOCALAPPDATA%\WRP-Live\federation1" --open
if errorlevel 1 pause
