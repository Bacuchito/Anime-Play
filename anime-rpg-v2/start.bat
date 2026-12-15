@echo off
echo ============================================
echo   AnimeRPG Local - Iniciando aplicacion
echo ============================================

echo.
echo [1/2] Iniciando backend (FastAPI)...
start "AnimeRPG Backend" cmd /k "cd /d %~dp0backend && uvicorn main:app --reload --port 8000"

echo [2/2] Iniciando frontend (React/Vite)...
timeout /t 2 /nobreak >nul
start "AnimeRPG Frontend" cmd /k "cd /d %~dp0frontend && npm run dev"

echo.
echo ============================================
echo  Backend:  http://localhost:8000
echo  Frontend: http://localhost:5173
echo  API Docs: http://localhost:8000/docs
echo ============================================
echo.
echo Abre http://localhost:5173 en tu navegador
echo Para detener: cierra las ventanas de terminal
pause
