@echo off
title Remoto
chcp 65001 >nul
cd /d "%~dp0"
curl.exe -s -o nul --max-time 2 http://localhost:4853/ && (start "" http://localhost:4853 & exit /b)
where node >nul 2>nul || (echo Falta o Node. Baixe em https://nodejs.org e abra de novo. & pause & exit /b)
if not exist node_modules call npm ci --no-audit --no-fund
start "" /b cmd /c "timeout /t 2 /nobreak >nul & start http://localhost:4853"
node servidor\index.js
pause
