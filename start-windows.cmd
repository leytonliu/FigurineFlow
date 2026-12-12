@echo off
cd /d "%~dp0"
python -X utf8 flow.py serve
if errorlevel 1 pause
