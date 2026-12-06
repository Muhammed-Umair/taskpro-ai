@echo off
title TaskPro AI Launcher
echo ===================================================
echo           Starting TaskPro AI (TaskPrio)
echo ===================================================
echo [1/2] Launching Backend Server (port 5000)...
start "TaskPro Backend" cmd /k "cd /d %~dp0backend && npm run dev"

echo [2/2] Launching Frontend React App (port 3000)...
start "TaskPro Frontend" cmd /k "cd /d %~dp0task3 && npm start"

echo.
echo Both servers are starting up!
echo Frontend will open automatically at: http://localhost:3000
echo ===================================================
