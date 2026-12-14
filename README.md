# AutoTube Studio — AI Video Automation & 1-Click YouTube Publisher
### **100% Tanpa Google Cloud Console • 100% Tanpa VPS • 100% Tanpa Supabase (Pakai Google Sheets!)**

**AutoTube Studio** adalah aplikasi web *Dark Creator Studio* untuk mengubah 1 kalimat topik (atau daftar antrean massal) menjadi video YouTube siap tayang (naskah SEO, voiceover natural `edge-tts`, visual AI/stok, animasi kamera *Smooth Ken Burns 30 FPS* atau *Stopmotion 10 FPS*, musik latar *auto-ducking*, serta *hardcoded subtitle* modern) — lalu mem-publish-nya ke YouTube dalam **1 klik tanpa Google Cloud Console, tanpa VPS, dan tanpa Supabase**.

---

## Arsitektur 3-Mode (Google Sheets Cloud + Supabase + Studio Lokal)

| Komponen | Mode Utama: Google Sheets Cloud *(0 Supabase, 0 VPS, 0 GCP)* | Mode Studio Lokal *(PC/Laptop)* |
| :--- | :--- | :--- |
| **Frontend Dashboard** | **GitHub Pages** (`https://pendidikan-kesetaraan.github.io/automakevideo/`) | React (Vite) di `http://localhost:5173` |
| **Database & API** | **Google Sheets** (`Projects`, `PublishQueue`, `Settings`) + 1 file **Apps Script** ([`scripts/autotube-sheets-backend.gs`](scripts/autotube-sheets-backend.gs)) | SQLite (`aiosqlite`) + FastAPI di `http://localhost:8000` |
| **Video Engine & Storage** | **GitHub Actions** (Ubuntu + FFmpeg + `edge-tts` + AI gratis tanpa batas) + **GitHub Releases** (gratis hingga 2 GB/video!) | FFmpeg lokal + disk lokal |
| **1-Click Publish YouTube** | Tab **`PublishQueue`** → **Zapier Free 2-langkah** • **Webhook Instan** • **Agent Zapier MCP** *(0 Google Cloud!)* | Sama — mendukung seluruh 3 jalur tanpa Google Cloud |

---

## Struktur Proyek

```text
automakevideo/
├── .github/workflows/
│   ├── render-video.yml           # Cloud FFmpeg render worker (GitHub Actions)
│   └── deploy-pages.yml           # Auto-deploy frontend ke GitHub Pages
├── supabase/
│   ├── migrations/
│   │   └── 20261214000001_autotube_init.sql
│   └── functions/
│       ├── dispatch-render/       # Memicu GitHub Actions dari dashboard dengan aman
│       ├── viral-ideas/           # Generator 5 ide topik viral via Gemini API
│       ├── publish-youtube/       # 1-Click Publish YouTube (tanpa Google Cloud)
│       └── test-connections/      # Diagnostik seluruh koneksi cloud
├── scripts/
│   └── google-apps-script-sheets-bridge.gs   # Jembatan gratis Google Sheets -> Zapier Free
├── backend/
│   ├── engine/                    # Core AI script, edge-tts, 4-tier visual, FFmpeg renderer, publisher
│   ├── app/                       # FastAPI server + SQLite + async render queue
│   ├── worker/                    # GitHub Actions cloud_runner.py & standalone CLI cli.py
│   ├── requirements.txt
│   └── .env.example
├── frontend/                      # React + Vite + Tailwind CSS + Lucide Dark Creator Studio
├── setup.sh                       # Installer otomatis Linux/macOS
└── setup.bat                      # Installer otomatis Windows
```

---

## Panduan Langkah demi Langkah (Dari 0 Sampai Publish)

### Langkah 1: Dapatkan Gemini API Key (Gratis)
1. Buka **[Google AI Studio](https://aistudio.google.com/apikey)** dan login dengan akun Google.
2. Klik **Create API Key** lalu salin kunci (`AIzaSy...`).
3. *(Opsional)* Jika ingin tambahan foto stok HD, buat juga **Pexels API Key** gratis di [pexels.com/api](https://www.pexels.com/api/).
4. Tanpa API key gambar pun, sistem otomatis menggunakan **Pollinations.ai** gratis sebagai fallback visual.

---

### Langkah 2: Aktifkan 1-Click Publish YouTube **TANPA Google Cloud Console**

Anda memiliki **3 pilihan jalur gratis/instan** (bisa diaktifkan bersamaan, **tidak perlu Google Cloud Console maupun `client_secret.json`**):

#### Jalur A — Zapier Free via Google Sheets *(100% Gratis, Otomatis dari Web App)*
1. Buat **Google Sheet** baru (mis. `AutoTube Publish Queue`), beri nama tab pertama **`PublishQueue`**.
2. Klik menu **Extensions → Apps Script**.
3. Salin seluruh isi file [`scripts/google-apps-script-sheets-bridge.gs`](scripts/google-apps-script-sheets-bridge.gs) ke editor Apps Script lalu klik **Save**.
4. Klik **Deploy → New deployment → Web app**:
   - *Execute as:* **Me**
   - *Who has access:* **Anyone**
5. Salin **Web App URL** (`https://script.google.com/macros/s/.../exec`) lalu tempel ke menu **Pengaturan API** di AutoTube Studio.
6. Buka **[Zapier.com](https://zapier.com/)** (akun **Free** cukup!) → klik **Create Zap**:
   - **Trigger:** `Google Sheets` → *New Spreadsheet Row* → pilih file & tab `PublishQueue`.
   - **Action:** `YouTube` → *Upload Video* → klik **Sign in with Google** (1 klik, tanpa Google Cloud!) lalu petakan:
     - *Title* → kolom `title`
     - *Description* → kolom `description`
     - *Video* → kolom `video_url`
     - *Privacy Status* → kolom `visibility`
     - *Tags* → kolom `tags`
   - Klik **Publish Zap**. Selesai! Setiap kali Anda klik **"Publish to YouTube (1-Click)"**, video otomatis terunggah ke YouTube!

#### Jalur B — Publish Langsung oleh Agent (Zapier MCP)
1. Hubungkan akun YouTube Anda sekali lewat link otorisasi **Zapier** yang diberikan Agent di chat (cukup *Sign in with Google*, 0 Google Cloud).
2. Di Web App, klik **"Publish to YouTube (1-Click)"** dengan jalur **Agent MCP** (atau minta Agent langsung membuat & mem-publish topik dari chat).
3. Agent akan langsung mengeksekusi upload ke channel YouTube Anda dan menyimpan link video live kembali ke dashboard.

#### Jalur C — Webhook Instan *(Opsional untuk Zapier Paid / Upload-Post / Blotato / Late)*
- Tempel URL Webhook di menu **Pengaturan API → URL Webhook Instan**. Tombol **1-Click Publish** akan langsung menembak JSON payload ke URL tersebut.

---

### Langkah 3: Aktivasi Mode Full Cloud Gratis *(GitHub Pages + GitHub Actions + Supabase)*

1. **Siapkan Supabase (Gratis \$0/bulan):**
   - Jalankan migrasi SQL `supabase/migrations/20261214000001_autotube_init.sql` pada project Supabase Anda.
   - Deploy 4 Edge Functions di `supabase/functions/` (`dispatch-render`, `viral-ideas`, `publish-youtube`, `test-connections`).
   - Pasang **Supabase Edge Function Secrets**:
     - `GEMINI_API_KEY`
     - `GITHUB_PAT` (Personal Access Token GitHub dengan izin `Actions: Read and write`)
     - `GITHUB_OWNER` (mis. `pendidikan-kesetaraan`)
     - `GITHUB_REPO` (mis. `automakevideo`)
2. **Pasang GitHub Repository Secrets** (*Settings → Secrets and variables → Actions*):
   - `SUPABASE_URL`
   - `SUPABASE_PUBLISHABLE_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `GEMINI_API_KEY`
   - *(Opsional)* `PEXELS_API_KEY`, `GOOGLE_SHEETS_BRIDGE_URL`, `ZAPIER_WEBHOOK_URL`
3. **Aktifkan GitHub Pages:**
   - Di repo GitHub buka *Settings → Pages → Build and deployment → Source:* pilih **GitHub Actions**.
   - Setiap push ke `main` akan otomatis men-deploy dashboard ke `https://<owner>.github.io/<repo>/` yang bisa diakses dari HP maupun desktop!

---

### Langkah 4: Menjalankan Secara Lokal di Komputer (Opsional)

```bash
# 1. Jalankan installer otomatis (mengecek FFmpeg, pasang Python venv & npm)
chmod +x setup.sh && ./setup.sh
# (Di Windows cukup jalankan: setup.bat)

# 2. Isi GEMINI_API_KEY di backend/.env (atau langsung lewat menu Settings di UI)

# 3. Terminal 1 — Jalankan Backend FastAPI
cd backend && .venv/bin/uvicorn app.main:app --reload --port 8000

# 4. Terminal 2 — Jalankan Frontend React Vite
cd frontend && npm run dev
```

Buka **`http://localhost:5173`** di browser.

### Mode CLI Cepat (Render Langsung dari Terminal / Agent)
```bash
backend/.venv/bin/python -m backend.worker.cli \
  --topic "5 Fakta Psikologi yang Bikin Fokus Naik Drastis" \
  --aspect-ratio 9:16 \
  --style cinematic \
  --voice id-ID-ArdiNeural \
  --duration 30
```
