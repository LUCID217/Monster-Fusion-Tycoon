@echo off
rem Brief 025: start (or resume) the Pouncer overnight chain. Safe to run again: finished creatures are skipped,
rem and a second copy exits if a chain is already running. Needs ComfyUI running (COMFY_URL or configs/mft_style_v2.json comfy_url).
cd /d "%~dp0..\.."
set HF_HUB_OFFLINE=1
set PYTHONUNBUFFERED=1
if not exist "output\monster-fusion\brief025" mkdir "output\monster-fusion\brief025"
"%LOCALAPPDATA%\Comfy-Desktop\ComfyUI-Installs\ComfyUI\ComfyUI\.venv\Scripts\python.exe" tools\art\brief_025.py gpu >> "output\monster-fusion\brief025\console.log" 2>&1
