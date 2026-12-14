import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Cloud,
  ExternalLink,
  HardDrive,
  KeyRound,
  Loader2,
  RefreshCw,
  Save,
  ShieldCheck,
  Table2,
  Youtube,
} from "lucide-react";
import { PUBLISH_CHANNELS } from "../lib/constants";
import {
  getLocalApiBase,
  getSheetsAccessKey,
  getSheetsApiUrl,
  setLocalApiBase,
  setSheetsAccessKey,
  setSheetsApiUrl,
} from "../lib/api";
import { getSupabaseConfig, saveSupabaseConfig } from "../lib/supabase";

const DEFAULT_SPREADSHEET_URL =
  "https://docs.google.com/spreadsheets/d/1bSSWvZHnjrir5cBqJ0EzDWbxeo6xPKumZ5o1ZIV4MdQ/edit";

export default function SettingsPanel({
  api,
  mode,
  health,
  onChangeMode,
  onSettingsUpdated,
}) {
  const sbCfg = getSupabaseConfig();
  const [sheetsApiUrl, setSheetsUrlInput] = useState(getSheetsApiUrl());
  const [sheetsPin, setSheetsPinInput] = useState(getSheetsAccessKey());
  const [supabaseUrl, setSupabaseUrl] = useState(sbCfg.url);
  const [supabaseKey, setSupabaseKey] = useState(sbCfg.key);
  const [localUrl, setLocalUrl] = useState(getLocalApiBase());

  const [defaultChannel, setDefaultChannel] = useState("zapier_sheets");
  const [sheetsBridgeUrl, setSheetsBridgeUrl] = useState("");
  const [zapierWebhookUrl, setZapierWebhookUrl] = useState("");
  const [webhookAuthHeader, setWebhookAuthHeader] = useState("");
  const [channelName, setChannelName] = useState("");
  const [channelHandle, setChannelHandle] = useState("");
  const [spreadsheetUrl, setSpreadsheetUrl] = useState(DEFAULT_SPREADSHEET_URL);

  // API keys (Local .env OR Google Apps Script Properties)
  const [geminiKey, setGeminiKey] = useState("");
  const [pexelsKey, setPexelsKey] = useState("");
  const [githubPat, setGithubPat] = useState("");
  const [keyStatus, setKeyStatus] = useState({ gemini: "", pexels: "", hasGemini: false, hasGhPat: false });

  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResults, setTestResults] = useState([]);
  const [statusMsg, setStatusMsg] = useState({ type: "", text: "" });

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const s = await api.getSettings();
        if (!active || !s) return;
        setDefaultChannel(s.default_publish_channel || "zapier_sheets");
        setSheetsBridgeUrl(s.google_sheets_bridge_url || "");
        setZapierWebhookUrl(s.zapier_webhook_url || "");
        setChannelName(s.youtube_channel_name || "");
        setChannelHandle(s.youtube_channel_handle || "");
        if (s.spreadsheet_url) setSpreadsheetUrl(s.spreadsheet_url);
        setKeyStatus({
          gemini: s.gemini_api_key_masked || "",
          pexels: s.pexels_api_key_masked || "",
          hasGemini: Boolean(s.has_gemini_key),
          hasGhPat: Boolean(s.has_github_pat),
        });
      } catch {
        // Ignore until backend URL is connected
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [api, mode]);

  async function handleSaveSettings(e) {
    e.preventDefault();
    setSaving(true);
    setStatusMsg({ type: "", text: "" });

    try {
      const payload = {
        default_publish_channel: defaultChannel,
        google_sheets_bridge_url: sheetsBridgeUrl.trim(),
        zapier_webhook_url: zapierWebhookUrl.trim(),
        youtube_channel_name: channelName.trim(),
        youtube_channel_handle: channelHandle.trim(),
      };
      if (mode === "sheets") {
        if (geminiKey.trim()) payload.gemini_api_key = geminiKey.trim();
        if (githubPat.trim()) payload.github_pat = githubPat.trim();
      } else if (mode === "local") {
        if (geminiKey.trim()) payload.gemini_api_key = geminiKey.trim();
        if (pexelsKey.trim()) payload.pexels_api_key = pexelsKey.trim();
        if (webhookAuthHeader.trim()) payload.zapier_webhook_auth_header = webhookAuthHeader.trim();
      }
      const res = await api.saveSettings(payload);
      setGeminiKey("");
      setPexelsKey("");
      setGithubPat("");
      setWebhookAuthHeader("");
      if (res?.settings) {
        onSettingsUpdated?.(res.settings);
      }
      setStatusMsg({ type: "success", text: "Pengaturan berhasil disimpan." });
    } catch (err) {
      setStatusMsg({ type: "error", text: err.message || "Gagal menyimpan pengaturan." });
    } finally {
      setSaving(false);
    }
  }

  function handleSaveInfrastructureConfig() {
    setSheetsApiUrl(sheetsApiUrl);
    setSheetsAccessKey(sheetsPin);
    saveSupabaseConfig(supabaseUrl, supabaseKey);
    setLocalApiBase(localUrl);
    setStatusMsg({
      type: "success",
      text: "Konfigurasi koneksi disimpan. Menyinkronkan dashboard...",
    });
    setTimeout(() => window.location.reload(), 500);
  }

  async function handleTestConnections() {
    setTesting(true);
    setStatusMsg({ type: "", text: "" });
    try {
      const res = await api.testConnections();
      setTestResults(res.checks || []);
    } catch (err) {
      setStatusMsg({ type: "error", text: `Test koneksi gagal: ${err.message}` });
    } finally {
      setTesting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            Pengaturan & Koneksi API (Tanpa Google Cloud & VPS)
          </h1>
          <p className="text-sm text-[#9AA3B2] mt-1">
            Hubungkan Google Spreadsheet Database, jalur publish YouTube via Zapier, dan uji semua koneksi.
          </p>
        </div>

        <button
          id="btn-test-connections"
          type="button"
          onClick={handleTestConnections}
          disabled={testing}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold bg-[#1E2430] hover:bg-[#283040] text-white border border-white/[0.1] self-start sm:self-auto"
        >
          {testing ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4 text-emerald-400" />}
          <span>Test Koneksi API</span>
        </button>
      </div>

      {statusMsg.text && (
        <div
          className={`flex items-start gap-2.5 p-3.5 rounded-lg text-sm border ${
            statusMsg.type === "error"
              ? "bg-red-500/10 border-red-500/30 text-red-200"
              : "bg-emerald-500/10 border-emerald-500/30 text-emerald-200"
          }`}
        >
          {statusMsg.type === "error" ? (
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          )}
          <span>{statusMsg.text}</span>
        </div>
      )}

      {/* Diagnostic Results */}
      {testResults.length > 0 && (
        <section className="studio-panel rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-semibold text-white">Hasil Diagnostik Koneksi</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {testResults.map((item, idx) => (
              <div
                key={idx}
                className={`p-3.5 rounded-lg border flex items-start gap-3 ${
                  item.ok
                    ? "bg-emerald-500/10 border-emerald-500/25"
                    : "bg-amber-500/10 border-amber-500/25"
                }`}
              >
                {item.ok ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-white">{item.service}</div>
                  <div className="text-[11px] text-[#CBD2DC] mt-0.5 break-words">{item.detail}</div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 1. Infrastructure Mode Selector */}
      <section className="studio-panel rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-white">Mode Infrastruktur (100% Gratis, Tanpa VPS)</h2>
            <p className="text-xs text-[#8C95A6] mt-0.5">
              Rekomendasi utama: Google Sheets + GitHub Actions (0 Supabase, 0 VPS, 0 Google Cloud).
            </p>
          </div>
          <a
            href={spreadsheetUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400 hover:text-emerald-300"
          >
            <Table2 className="w-3.5 h-3.5" />
            <span>Buka Google Sheet Database</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <button
            type="button"
            onClick={() => onChangeMode("sheets")}
            className={`p-4 rounded-xl border text-left transition-colors ${
              mode === "sheets"
                ? "bg-[#1C222D] border-emerald-500/70"
                : "bg-[#0D1016] border-white/[0.08] hover:border-white/[0.16]"
            }`}
          >
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <Table2 className="w-4 h-4 text-emerald-400" />
              <span>Google Sheets Cloud</span>
            </div>
            <p className="text-xs text-[#8C95A6] mt-1 leading-relaxed">
              100% Gratis permanen! Database di Google Sheets, render via GitHub Actions, video MP4 di GitHub Releases.
            </p>
          </button>

          <button
            type="button"
            onClick={() => onChangeMode("cloud")}
            className={`p-4 rounded-xl border text-left transition-colors ${
              mode === "cloud"
                ? "bg-[#1C222D] border-sky-500/70"
                : "bg-[#0D1016] border-white/[0.08] hover:border-white/[0.16]"
            }`}
          >
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <Cloud className="w-4 h-4 text-sky-400" />
              <span>Supabase Cloud</span>
            </div>
            <p className="text-xs text-[#8C95A6] mt-1 leading-relaxed">
              Alternatif Postgres + Realtime + Storage jika Anda memakai project Supabase.
            </p>
          </button>

          <button
            type="button"
            onClick={() => onChangeMode("local")}
            className={`p-4 rounded-xl border text-left transition-colors ${
              mode === "local"
                ? "bg-[#1C222D] border-amber-500/70"
                : "bg-[#0D1016] border-white/[0.08] hover:border-white/[0.16]"
            }`}
          >
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <HardDrive className="w-4 h-4 text-amber-400" />
              <span>Studio Lokal (FastAPI)</span>
            </div>
            <p className="text-xs text-[#8C95A6] mt-1 leading-relaxed">
              FFmpeg & SQLite langsung di komputer Anda (localhost:8000).
            </p>
          </button>
        </div>

        {mode === "sheets" && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-3 border-t border-white/[0.06]">
            <div className="md:col-span-2 space-y-1">
              <label className="text-xs font-medium text-[#CBD2DC]">
                URL Web App Google Apps Script (dari Spreadsheet AutoTube Studio Database)
              </label>
              <input
                type="url"
                value={sheetsApiUrl}
                onChange={(e) => setSheetsUrlInput(e.target.value)}
                placeholder="https://script.google.com/macros/s/AKfycb.../exec"
                className="studio-input w-full rounded-lg px-3 py-2 text-xs font-mono"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#CBD2DC]">PIN Studio (opsional)</label>
              <input
                type="password"
                value={sheetsPin}
                onChange={(e) => setSheetsPinInput(e.target.value)}
                placeholder="Jika disetel di Apps Script"
                className="studio-input w-full rounded-lg px-3 py-2 text-xs font-mono"
              />
            </div>
            <div className="md:col-span-3 flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] text-[#8C95A6]">
                Kode Apps Script lengkap tersedia di file repo:{" "}
                <span className="font-mono text-white">scripts/autotube-sheets-backend.gs</span>
              </span>
              <button
                type="button"
                onClick={handleSaveInfrastructureConfig}
                className="px-4 py-2 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white"
              >
                Hubungkan Google Sheets API
              </button>
            </div>
          </div>
        )}

        {mode === "cloud" && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-3 border-t border-white/[0.06]">
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#CBD2DC]">Supabase Project URL</label>
              <input
                type="url"
                value={supabaseUrl}
                onChange={(e) => setSupabaseUrl(e.target.value)}
                placeholder="https://xxxxx.supabase.co"
                className="studio-input w-full rounded-lg px-3 py-2 text-xs font-mono"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#CBD2DC]">Supabase Publishable Key</label>
              <input
                type="text"
                value={supabaseKey}
                onChange={(e) => setSupabaseKey(e.target.value)}
                placeholder="sb_publishable_..."
                className="studio-input w-full rounded-lg px-3 py-2 text-xs font-mono"
              />
            </div>
            <div className="md:col-span-2 flex justify-end">
              <button
                type="button"
                onClick={handleSaveInfrastructureConfig}
                className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#1E2430] hover:bg-[#293142] text-white border border-white/[0.09]"
              >
                Simpan Koneksi Supabase
              </button>
            </div>
          </div>
        )}

        {mode === "local" && (
          <div className="flex flex-col sm:flex-row sm:items-end gap-3 pt-3 border-t border-white/[0.06]">
            <div className="flex-1 space-y-1">
              <label className="text-xs font-medium text-[#CBD2DC]">URL Backend Lokal FastAPI</label>
              <input
                type="url"
                value={localUrl}
                onChange={(e) => setLocalUrl(e.target.value)}
                placeholder="http://127.0.0.1:8000"
                className="studio-input w-full rounded-lg px-3 py-2 text-xs font-mono"
              />
            </div>
            <button
              type="button"
              onClick={handleSaveInfrastructureConfig}
              className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#1E2430] hover:bg-[#293142] text-white border border-white/[0.09]"
            >
              Terapkan URL Lokal
            </button>
          </div>
        )}

        {health?.ffmpeg && (
          <div className="text-xs font-mono text-[#9AA3B2] bg-[#0B0E13] px-3 py-2 rounded-lg border border-white/[0.06]">
            FFmpeg Engine:{" "}
            <span className={health.ffmpeg.available ? "text-emerald-400" : "text-red-400"}>
              {health.ffmpeg.available ? health.ffmpeg.version : "TIDAK TERDETEKSI"}
            </span>
          </div>
        )}
      </section>

      {/* 2. Zero-Google-Cloud YouTube Publish Configuration */}
      <form onSubmit={handleSaveSettings} className="space-y-6">
        <section className="studio-panel rounded-xl p-5 space-y-5">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#E53935]/15 border border-[#E53935]/30 flex items-center justify-center shrink-0">
              <Youtube className="w-5 h-5 text-[#E53935]" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-white">
                Publish YouTube 1-Klik — Tanpa Google Cloud Console
              </h2>
              <p className="text-xs text-[#8C95A6] mt-0.5 leading-relaxed">
                Pada Mode Google Sheets, tombol Publish otomatis menulis ke tab{" "}
                <span className="font-mono text-white">PublishQueue</span> di Spreadsheet Anda untuk langsung diunggah
                oleh Zapier Free — atau pilih Agent Zapier MCP / Webhook Instan.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {PUBLISH_CHANNELS.map((ch) => (
              <button
                key={ch.id}
                type="button"
                onClick={() => setDefaultChannel(ch.id)}
                className={`p-3.5 rounded-xl border text-left transition-colors ${
                  defaultChannel === ch.id
                    ? "bg-[#1C222D] border-[#E53935]/70"
                    : "bg-[#0D1016] border-white/[0.08] hover:border-white/[0.16]"
                }`}
              >
                <div className="font-mono text-[10px] uppercase text-emerald-400">{ch.badge}</div>
                <div className="text-sm font-semibold text-white mt-1">{ch.shortLabel}</div>
                <p className="text-xs text-[#8C95A6] mt-1 leading-relaxed">{ch.desc}</p>
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-white/[0.06]">
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#CBD2DC]">Nama Channel YouTube Anda</label>
              <input
                type="text"
                value={channelName}
                onChange={(e) => setChannelName(e.target.value)}
                placeholder="Contoh: Pendidikan Kesetaraan TV"
                className="studio-input w-full rounded-lg px-3 py-2 text-xs"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#CBD2DC]">Handle Channel (opsional)</label>
              <input
                type="text"
                value={channelHandle}
                onChange={(e) => setChannelHandle(e.target.value)}
                placeholder="@pendidikankesetaraan"
                className="studio-input w-full rounded-lg px-3 py-2 text-xs font-mono"
              />
            </div>
          </div>

          {mode !== "sheets" && (
            <div className="space-y-1.5 pt-2 border-t border-white/[0.06]">
              <label className="text-xs font-semibold text-white block">
                URL Google Sheets Bridge (Untuk Mode Lokal / Supabase)
              </label>
              <input
                type="url"
                value={sheetsBridgeUrl}
                onChange={(e) => setSheetsBridgeUrl(e.target.value)}
                placeholder="https://script.google.com/macros/s/.../exec"
                className="studio-input w-full rounded-lg px-3 py-2.5 text-xs font-mono"
              />
            </div>
          )}

          <div className="space-y-1.5 pt-2 border-t border-white/[0.06]">
            <label className="text-xs font-semibold text-white block">
              URL Webhook Instan (Zapier Catch Hook / Upload-Post / Blotato — Opsional)
            </label>
            <input
              type="url"
              value={zapierWebhookUrl}
              onChange={(e) => setZapierWebhookUrl(e.target.value)}
              placeholder="https://hooks.zapier.com/hooks/catch/..."
              className="studio-input w-full rounded-lg px-3 py-2.5 text-xs font-mono"
            />
            {mode === "local" && (
              <input
                type="password"
                value={webhookAuthHeader}
                onChange={(e) => setWebhookAuthHeader(e.target.value)}
                placeholder="Header Auth opsional (mis. Authorization: Bearer ...)"
                className="studio-input w-full rounded-lg px-3 py-2 text-xs font-mono"
              />
            )}
          </div>
        </section>

        {/* 3. API Keys Management */}
        <section className="studio-panel rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-2.5">
            <KeyRound className="w-4 h-4 text-amber-400" />
            <h2 className="text-sm font-semibold text-white">Manajemen API Key & Otomasi GitHub Actions</h2>
          </div>

          {mode === "sheets" ? (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <label className="font-medium text-white">Gemini API Key (Disimpan di Apps Script Properties)</label>
                    {keyStatus.hasGemini && <span className="font-mono text-emerald-400">Terpasang</span>}
                  </div>
                  <input
                    type="password"
                    value={geminiKey}
                    onChange={(e) => setGeminiKey(e.target.value)}
                    placeholder="AIzaSy... (gratis di Google AI Studio)"
                    className="studio-input w-full rounded-lg px-3 py-2.5 text-xs font-mono"
                  />
                </div>
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <label className="font-medium text-white">GitHub PAT (izin Actions: Read & Write)</label>
                    {keyStatus.hasGhPat && <span className="font-mono text-emerald-400">Terpasang</span>}
                  </div>
                  <input
                    type="password"
                    value={githubPat}
                    onChange={(e) => setGithubPat(e.target.value)}
                    placeholder="github_pat_... (untuk pemicu render otomatis)"
                    className="studio-input w-full rounded-lg px-3 py-2.5 text-xs font-mono"
                  />
                </div>
              </div>
              <div className="rounded-lg bg-[#0D1016] border border-white/[0.07] p-3 text-xs text-[#9AA3B2] flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>
                  Tambahkan juga secret <span className="font-mono text-white">SHEETS_API_URL</span> &{" "}
                  <span className="font-mono text-white">GEMINI_API_KEY</span> di{" "}
                  <span className="font-mono text-white">GitHub Repo Settings → Secrets → Actions</span> agar worker
                  FFmpeg cloud bisa membaca antrean & memperbarui status video secara otomatis.
                </span>
              </div>
            </div>
          ) : mode === "local" ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <label className="font-medium text-white">Gemini API Key (backend/.env)</label>
                  {keyStatus.gemini && <span className="font-mono text-emerald-400">{keyStatus.gemini}</span>}
                </div>
                <input
                  type="password"
                  value={geminiKey}
                  onChange={(e) => setGeminiKey(e.target.value)}
                  placeholder="AIzaSy..."
                  className="studio-input w-full rounded-lg px-3 py-2.5 text-xs font-mono"
                />
              </div>
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <label className="font-medium text-white">Pexels API Key (Opsional)</label>
                  {keyStatus.pexels && <span className="font-mono text-emerald-400">{keyStatus.pexels}</span>}
                </div>
                <input
                  type="password"
                  value={pexelsKey}
                  onChange={(e) => setPexelsKey(e.target.value)}
                  placeholder="Masukkan Pexels API Key"
                  className="studio-input w-full rounded-lg px-3 py-2.5 text-xs font-mono"
                />
              </div>
            </div>
          ) : (
            <div className="rounded-xl bg-[#0D1016] border border-white/[0.08] p-4 text-xs text-[#9AA3B2]">
              Pada Mode Supabase Cloud, API key dikelola melalui GitHub Repository Secrets dan Supabase Edge Function
              Secrets.
            </div>
          )}

          <div className="flex justify-end pt-2">
            <button
              id="btn-save-settings"
              type="submit"
              disabled={saving}
              className="studio-btn-primary inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-xs"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              <span>Simpan Pengaturan</span>
            </button>
          </div>
        </section>
      </form>
    </div>
  );
}
