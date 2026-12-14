@echo off
setlocal enabledelayedexpansion

echo ================================================================
echo   AutoTube Studio — Automated Setup (Windows)
echo ================================================================

echo.
echo [1/5] Memeriksa FFmpeg ^& FFprobe...
where ffmpeg >nul 2>&1
if errorlevel 1 (
  echo [PERINGATAN] FFmpeg belum ditemukan di PATH!
  echo   Solusi: jalankan "winget install Gyan.FFmpeg" lalu buka ulang Command Prompt.
  exit /b 1
)
ffmpeg -version | findstr /B "ffmpeg version"

echo.
echo [2/5] Memeriksa Python ^& Node.js...
where python >nul 2>&1 || (echo [ERROR] Python 3.10+ belum terpasang. & exit /b 1)
where npm >nul 2>&1 || (echo [ERROR] Node.js / npm belum terpasang. & exit /b 1)

echo.
echo [3/5] Memasang dependensi Python backend...
cd /d "%~dp0backend"
if not exist ".venv" (
  python -m venv .venv
)
.venv\Scripts\python.exe -m pip install --upgrade pip -q
.venv\Scripts\pip.exe install -r requirements.txt -q

if not exist ".env" (
  copy .env.example .env >nul
  echo   -^> Membuat backend\.env dari .env.example
)

echo.
echo [4/5] Menyiapkan musik latar bawaan bebas hak cipta...
cd /d "%~dp0"
backend\.venv\Scripts\python.exe -c "from backend.engine.bgm_library import ensure_builtin_bgm, BUILTIN_BGM_TRACKS; [ensure_builtin_bgm(t['id']) for t in BUILTIN_BGM_TRACKS if t['id'] != 'none']; print('  -> Semua track BGM bawaan siap.')"

echo.
echo [5/5] Memasang dependensi Frontend...
cd /d "%~dp0frontend"
call npm install --no-audit --no-fund

echo.
echo ================================================================
echo   SETUP SELESAI! Jalankan AutoTube Studio dengan 2 terminal:
echo   Terminal 1 (Backend):  cd backend ^&^& .venv\Scripts\uvicorn.exe app.main:app --reload --port 8000
echo   Terminal 2 (Frontend): cd frontend ^&^& npm run dev
echo   Buka browser: http://localhost:5173
echo ================================================================
endlocal
