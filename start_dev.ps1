$ErrorActionPreference = "Stop"

if (-not (Test-Path ".env")) {
    Copy-Item ".env.example" ".env"
    Write-Host "[OK] Se creo .env desde .env.example - completalo con tus credenciales." -ForegroundColor Yellow
}

if (-not (Test-Path ".venv")) {
    Write-Host "[..] Creando entorno virtual..."
    python -m venv .venv
}

Write-Host "[..] Instalando dependencias..."
& ".venv\Scripts\pip.exe" install -q -r requirements.txt

Write-Host "[OK] Backend en http://127.0.0.1:5000" -ForegroundColor Green
Write-Host "[OK] Frontend en http://127.0.0.1:8081" -ForegroundColor Green

Start-Process powershell -ArgumentList "-NoExit", "-Command", "& '.venv\Scripts\python.exe' 'backend\app.py'"
Start-Process powershell -ArgumentList "-NoExit", "-Command", "& '.venv\Scripts\python.exe' 'frontend_server.py'"
