#!/usr/bin/env bash
set -euo pipefail

echo "================================================================"
echo "  AutoTube Studio — Automated Setup (Linux / macOS)"
echo "================================================================"

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

echo ""
echo "[1/5] Memeriksa FFmpeg & FFprobe..."
if ! command -v ffmpeg >/dev/null 2>&1 || ! command -v ffprobe >/dev/null 2>&1; then
  echo "[PERINGATAN] FFmpeg tidak ditemukan di PATH!"
  if [[ "$OSTYPE" == "darwin"* ]]; then
    echo "  -> Pasang via Homebrew: brew install ffmpeg"
  else
    echo "  -> Pasang di Ubuntu/Debian: sudo apt-get update && sudo apt-get install -y ffmpeg fonts-dejavu-core"
  fi
  exit 1
else
  ffmpeg -version | head -n 1
fi

echo ""
echo "[2/5] Memeriksa Python 3 & Node.js..."
command -v python3 >/dev/null 2>&1 || { echo "[ERROR] python3 belum terpasang."; exit 1; }
command -v npm >/dev/null 2>&1 || { echo "[ERROR] Node.js / npm belum terpasang."; exit 1; }
python3 --version
node --version

echo ""
echo "[3/5] Memasang dependensi Python backend..."
cd "$ROOT_DIR/backend"
if [ ! -d ".venv" ]; then
  python3 -m venv .venv
fi
.venv/bin/pip install --upgrade pip -q
.venv/bin/pip install -r requirements.txt -q

if [ ! -f ".env" ]; then
  cp .env.example .env
  echo "  -> Membuat backend/.env dari .env.example"
fi

echo ""
echo "[4/5] Menyiapkan musik latar bawaan bebas hak cipta..."
cd "$ROOT_DIR"
backend/.venv/bin/python -c "
from backend.engine.bgm_library import ensure_builtin_bgm, BUILTIN_BGM_TRACKS
for t in BUILTIN_BGM_TRACKS:
    if t['id'] != 'none':
        ensure_builtin_bgm(t['id'])
print('  -> Semua track BGM bawaan siap.')
"

echo ""
echo "[5/5] Memasang dependensi Frontend (React + Vite + Tailwind)..."
cd "$ROOT_DIR/frontend"
npm install --no-audit --no-fund

echo ""
echo "================================================================"
echo "  SETUP SELESAI! Jalankan AutoTube Studio dengan 2 terminal:"
echo "  Terminal 1 (Backend):  cd backend && .venv/bin/uvicorn app.main:app --reload --port 8000"
echo "  Terminal 2 (Frontend): cd frontend && npm run dev"
echo "  Buka browser: http://localhost:5173"
echo "================================================================"
