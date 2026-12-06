Write-Host "===================================================" -ForegroundColor Magenta
Write-Host "          Starting TaskPro AI (TaskPrio)          " -ForegroundColor Cyan
Write-Host "===================================================" -ForegroundColor Magenta

$backendDir = Join-Path $PSScriptRoot "backend"
$frontendDir = Join-Path $PSScriptRoot "task3"

Write-Host "[1/2] Launching Backend Server (port 5000)..." -ForegroundColor Green
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$backendDir'; Write-Host '--- TaskPro Backend Server (Port 5000) ---' -ForegroundColor Green; npm run dev"

Write-Host "[2/2] Launching Frontend React App (port 3000)..." -ForegroundColor Yellow
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$frontendDir'; Write-Host '--- TaskPro React Frontend (Port 3000) ---' -ForegroundColor Yellow; npm start"

Write-Host "`nBoth servers have launched in dedicated windows!" -ForegroundColor Green
Write-Host "Open your browser at: http://localhost:3000" -ForegroundColor Cyan
