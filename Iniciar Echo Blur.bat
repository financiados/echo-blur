@echo off
cd /d "%~dp0"
start "" /B "%~dp0node_modules\electron\dist\electron.exe" "%~dp0."
