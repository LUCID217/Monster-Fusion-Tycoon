@echo off
rem Brief 015: start (or resume) the overnight auto-pick chain. Safe to run again: finished work is skipped,
rem and a second copy exits if one is already running. Needs ComfyUI running (address: COMFY_URL or configs/mft_style_v2.json comfy_url).
cd /d "%~dp0..\.."
set HF_HUB_OFFLINE=1
set PYTHONUNBUFFERED=1
if not exist "output\monster-fusion\brief015" mkdir "output\monster-fusion\brief015"
"%LOCALAPPDATA%\Comfy-Desktop\ComfyUI-Installs\ComfyUI\ComfyUI\.venv\Scripts\python.exe" tools\art\overnight_015.py >> "output\monster-fusion\brief015\console.log" 2>&1
