import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Cloud,
  Copy,
  HardDrive,
  KeyRound,
  Loader2,
  RefreshCw,
  Save,
  ShieldCheck,
  Youtube,
} from "lucide-react";
import { PUBLISH_CHANNELS } from "../lib/constants";
import { getLocalApiBase, setLocalApiBase } from "../lib/api";
import { getSupabaseConfig, saveSupabaseConfig } from "../lib/supabase";

const APPS_SCRIPT_SNIPPET = `function doPost(e) {
  var data = JSON.parse(e.postData.contents);
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName("PublishQueue") || ss.getSheets()[0];
  sheet.appendRow([
    data.project_id, data.title, data.description,
    data.tags_csv, data.category_id, data.visibility,
    data.video_url, data.thumbnail_url, "QUEUED_FOR_ZAPIER", data.requested_at
  ]);
  return ContentService.createTextOutput(JSON.stringify({ ok: true }))
    .setMimeType(ContentService.MimeType.JSON);
}`;

export default function SettingsPanel({
  api,
  mode,
  health,
  onChangeMode,
  onSettingsUpdated,
}) {
  const sbCfg = getSupabaseConfig();
  const [supabaseUrl, setSupabaseUrl] = useState(sbCfg.url);
  const [supabaseKey, setSupabaseKey] = useState(sbCfg.key);
  const [localUrl, setLocalUrl] = useState(getLocalApiBase());

  const [defaultChannel, setDefaultChannel] = useState("zapier_sheets");
  const [sheetsBridgeUrl, setSheetsBridgeUrl] = useState("");
  const [zapierWebhookUrl, setZapierWebhookUrl] = useState("");
  const [webhookAuthHeader, setWebhookAuthHeader] = useState("");
  const [channelName, setChannelName] = useState("");
  const [channelHandle, setChannelHandle] = useState("");

  // Local-mode API keys (saved safely to backend/.env)
  const [geminiKey, setGeminiKey] = useState("");
  const [pexelsKey, setPexelsKey] = useState("");
  const [maskedKeys, setMaskedKeys] = useState({ gemini: "", pexels: "" });

  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResults, setTestResults] = useState([]);
  const [copiedScript, setCopiedScript] = useState(false);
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
        setMaskedKeys({
          gemini: s.gemini_api_key_masked || "",
          pexels: s.pexels_api_key_masked || "",
        });
      } catch {
        // Ignore until backend/supabase connected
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
      if (mode === "local") {
        if (geminiKey.trim()) payload.gemini_api_key = geminiKey.trim();
        if (pexelsKey.trim()) payload.pexels_api_key = pexelsKey.trim();
        if (webhookAuthHeader.trim()) payload.zapier_webhook_auth_header = webhookAuthHeader.trim();
      }
      const res = await api.saveSettings(payload);
      setGeminiKey("");
      setPexelsKey("");
      setWebhookAuthHeader("");
      if (res?.settings) {
        setMaskedKeys({
          gemini: res.settings.gemini_api_key_masked || maskedKeys.gemini,
          pexels: res.settings.pexels_api_key_masked || maskedKeys.pexels,
        });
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
    saveSupabaseConfig(supabaseUrl, supabaseKey);
    setLocalApiBase(localUrl);
    setStatusMsg({
      type: "success",
      text: "Konfigurasi koneksi infrastruktur diperbarui. Memuat ulang koneksi...",
    });
    setTimeout(() => window.location.reload(), 600);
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

  function handleCopyAppsScript() {
    navigator.clipboard?.writeText(APPS_SCRIPT_SNIPPET);
    setCopiedScript(true);
    setTimeout(() => setCopiedScript(false), 2000);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            Pengaturan & Koneksi API (Tanpa Google Cloud)
          </h1>
          <p className="text-sm text-[#9AA3B2] mt-1">
            Atur mode Cloud Gratis / Lokal, jalur publish YouTube via Zapier tanpa Google Cloud, dan uji seluruh koneksi.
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

      {/* 1. Infrastructure Mode (Zero VPS Cloud vs Local) */}
      <section className="studio-panel rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-white">Mode Infrastruktur (Tanpa VPS)</h2>
            <p className="text-xs text-[#8C95A6] mt-0.5">
              Pilih Full Cloud Gratis (bisa dibuka dari HP 24/7) atau Studio Lokal (jalan di PC Anda).
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => onChangeMode("cloud")}
            className={`p-4 rounded-xl border text-left transition-colors ${
              mode === "cloud"
                ? "bg-[#1C222D] border-emerald-500/60"
                : "bg-[#0D1016] border-white/[0.08] hover:border-white/[0.16]"
            }`}
          >
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <Cloud className="w-4 h-4 text-emerald-400" />
              <span>Full Cloud Gratis</span>
            </div>
            <p className="text-xs text-[#8C95A6] mt-1 leading-relaxed">
              GitHub Pages + GitHub Actions (FFmpeg) + Supabase Storage & Realtime. Tidak butuh VPS maupun PC menyala.
            </p>
          </button>

          <button
            type="button"
            onClick={() => onChangeMode("local")}
            className={`p-4 rounded-xl border text-left transition-colors ${
              mode === "local"
                ? "bg-[#1C222D] border-amber-500/60"
                : "bg-[#0D1016] border-white/[0.08] hover:border-white/[0.16]"
            }`}
          >
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <HardDrive className="w-4 h-4 text-amber-400" />
              <span>Studio Lokal (FastAPI + SQLite)</span>
            </div>
            <p className="text-xs text-[#8C95A6] mt-1 leading-relaxed">
              Backend FastAPI & FFmpeg berjalan di komputer Anda (localhost:8000). Render cepat tanpa antre cloud.
            </p>
          </button>
        </div>

        {mode === "cloud" ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-white/[0.06]">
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
              <label className="text-xs font-medium text-[#CBD2DC]">Supabase Publishable / Anon Key</label>
              <input
                type="text"
                value={supabaseKey}
                onChange={(e) => setSupabaseKey(e.target.value)}
                placeholder="sb_publishable_... atau eyJhbGci..."
                className="studio-input w-full rounded-lg px-3 py-2 text-xs font-mono"
              />
            </div>
            <div className="md:col-span-2 flex justify-end">
              <button
                type="button"
                onClick={handleSaveInfrastructureConfig}
                className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#1E2430] hover:bg-[#293142] text-white border border-white/[0.09]"
              >
                Simpan Koneksi Supabase
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col sm:flex-row sm:items-end gap-3 pt-2 border-t border-white/[0.06]">
            <div className="flex-1 space-y-1">
              <label className="text-xs font-medium text-[#CBD2DC]">
                URL Backend Lokal FastAPI (kosongkan untuk proxy default Vite)
              </label>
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
              className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#1E2430] hover:bg-[#293142] text-white border border-white/[0.09]"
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
                Koneksi Publish YouTube — 100% Tanpa Google Cloud Console
              </h2>
              <p className="text-xs text-[#8C95A6] mt-0.5 leading-relaxed">
                Tidak perlu membuat project Google Cloud atau file client_secret.json. Pilih salah satu jalur
                berbasis Zapier / Agent di bawah ini:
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

          {/* Channel Profile Label */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-white/[0.06]">
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#CBD2DC]">Nama Channel YouTube Anda</label>
              <input
                type="text"
                value={channelName}
                onChange={(e) => setChannelName(e.target.value)}
                placeholder="Contoh: Edukasi Nusantara"
                className="studio-input w-full rounded-lg px-3 py-2 text-xs"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#CBD2DC]">Handle Channel (opsional)</label>
              <input
                type="text"
                value={channelHandle}
                onChange={(e) => setChannelHandle(e.target.value)}
                placeholder="@edukasinusantara"
                className="studio-input w-full rounded-lg px-3 py-2 text-xs font-mono"
              />
            </div>
          </div>

          {/* Zapier Free Sheets Bridge Input */}
          <div className="space-y-2 pt-2 border-t border-white/[0.06]">
            <label className="text-xs font-semibold text-white block">
              URL Google Sheets Bridge (Untuk Zapier Free — 100% Gratis)
            </label>
            <input
              type="url"
              value={sheetsBridgeUrl}
              onChange={(e) => setSheetsBridgeUrl(e.target.value)}
              placeholder="https://script.google.com/macros/s/AKfycb.../exec"
              className="studio-input w-full rounded-lg px-3 py-2.5 text-xs font-mono"
            />
            <details className="rounded-lg bg-[#0B0E13] border border-white/[0.07] p-3 text-xs">
              <summary className="cursor-pointer font-medium text-[#CBD2DC] select-none">
                Lihat kode 1-file Google Apps Script (copy-paste 2 menit, tanpa Google Cloud)
              </summary>
              <div className="mt-3 space-y-2">
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleCopyAppsScript}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#1E2430] text-[11px] text-white"
                  >
                    <Copy className="w-3 h-3" />
                    <span>{copiedScript ? "Tersalin!" : "Salin Kode"}</span>
                  </button>
                </div>
                <pre className="overflow-x-auto text-[11px] text-[#9AA3B2] font-mono p-2.5 rounded bg-black/50">
                  {APPS_SCRIPT_SNIPPET}
                </pre>
              </div>
            </details>
          </div>

          {/* Instant Webhook URL Input */}
          <div className="space-y-2 pt-2 border-t border-white/[0.06]">
            <label className="text-xs font-semibold text-white block">
              URL Webhook Instan (Zapier Catch Hook / Upload-Post / Blotato / Custom — Opsional)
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
            <h2 className="text-sm font-semibold text-white">Manajemen API Key (Gemini & Pexels)</h2>
          </div>

          {mode === "local" ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <label className="font-medium text-white">Gemini API Key (Disimpan ke backend/.env)</label>
                  {maskedKeys.gemini && (
                    <span className="font-mono text-emerald-400">{maskedKeys.gemini}</span>
                  )}
                </div>
                <input
                  type="password"
                  value={geminiKey}
                  onChange={(e) => setGeminiKey(e.target.value)}
                  placeholder="AIzaSy... (kosongkan jika tidak mengubah)"
                  className="studio-input w-full rounded-lg px-3 py-2.5 text-xs font-mono"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <label className="font-medium text-white">Pexels API Key (Opsional)</label>
                  {maskedKeys.pexels && (
                    <span className="font-mono text-emerald-400">{maskedKeys.pexels}</span>
                  )}
                </div>
                <input
                  type="password"
                  value={pexelsKey}
                  onChange={(e) => setPexelsKey(e.target.value)}
                  placeholder="Masukkan Pexels API Key (opsional)"
                  className="studio-input w-full rounded-lg px-3 py-2.5 text-xs font-mono"
                />
              </div>
            </div>
          ) : (
            <div className="rounded-xl bg-[#0D1016] border border-white/[0.08] p-4 space-y-2.5 text-xs text-[#CBD2DC]">
              <div className="flex items-center gap-2 font-semibold text-emerald-400">
                <ShieldCheck className="w-4 h-4" />
                <span>Keamanan Cloud Aktif — API Key Tidak Disimpan di Browser</span>
              </div>
              <p className="text-[#9AA3B2] leading-relaxed">
                Pada Mode Full Cloud Gratis (repo publik GitHub), seluruh secret disimpan aman di{" "}
                <span className="font-mono text-white">GitHub Repository Secrets</span> &{" "}
                <span className="font-mono text-white">Supabase Edge Function Secrets</span>:
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 font-mono text-[11px] pt-1">
                <div className="p-2.5 rounded bg-black/40 border border-white/[0.06]">
                  <div className="text-white font-semibold mb-1">GitHub Repo Secrets:</div>
                  <div>• GEMINI_API_KEY</div>
                  <div>• PEXELS_API_KEY (opsional)</div>
                  <div>• SUPABASE_URL</div>
                  <div>• SUPABASE_SERVICE_ROLE_KEY</div>
                </div>
                <div className="p-2.5 rounded bg-black/40 border border-white/[0.06]">
                  <div className="text-white font-semibold mb-1">Supabase Edge Secrets:</div>
                  <div>• GEMINI_API_KEY</div>
                  <div>• GITHUB_PAT (scope Actions)</div>
                  <div>• GITHUB_OWNER / GITHUB_REPO</div>
                </div>
              </div>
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
