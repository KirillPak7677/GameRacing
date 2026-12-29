@echo off
rem Run this after replacing .glb files in the assets folder.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0build\update_models.ps1"
pause
