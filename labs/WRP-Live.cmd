@echo off
cd /d "%~dp0"
python -B tools\live.py --open --port 0 --profile "%LOCALAPPDATA%\WRP-Live\profile1"
if errorlevel 1 pause
