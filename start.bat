@echo off
cd /d %~dp0
if exist node.exe (node.exe server\server.js) else (node server\server.js)
pause
