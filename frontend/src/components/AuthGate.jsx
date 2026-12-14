import React, { useState } from "react";
import { AlertCircle, HardDrive, Loader2, Lock, Mail, Youtube } from "lucide-react";
import { getSupabaseClient, getSupabaseConfig, saveSupabaseConfig } from "../lib/supabase";

export default function AuthGate({ onAuthenticated, onSwitchToLocal }) {
  const cfg = getSupabaseConfig();
  const [sbUrl, setSbUrl] = useState(cfg.url);
  const [sbKey, setSbKey] = useState(cfg.key);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isSignUp, setIsSignUp] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [infoMsg, setInfoMsg] = useState("");

  const hasSupabaseConfig = Boolean(cfg.url && cfg.key);

  function handleSaveConfig(e) {
    e.preventDefault();
    if (!sbUrl.trim() || !sbKey.trim()) {
      setErrorMsg("Masukkan Supabase Project URL dan Publishable Key.");
      return;
    }
    saveSupabaseConfig(sbUrl, sbKey);
    window.location.reload();
  }

  async function handleAuthSubmit(e) {
    e.preventDefault();
    setErrorMsg("");
    setInfoMsg("");
    setLoading(true);
    try {
      const sb = getSupabaseClient();
      if (!sb) throw new Error("Konfigurasi Supabase belum lengkap.");

      if (isSignUp) {
        const { data, error } = await sb.auth.signUp({ email: email.trim(), password });
        if (error) throw error;
        if (data.session) {
          onAuthenticated(data.session);
        } else {
          setInfoMsg("Akun dibuat! Cek kotak masuk email Anda untuk konfirmasi lalu login.");
          setIsSignUp(false);
        }
      } else {
        const { data, error } = await sb.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
        onAuthenticated(data.session);
      }
    } catch (err) {
      setErrorMsg(err.message || "Autentikasi gagal.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#090B0E] flex items-center justify-center p-4">
      <div className="studio-panel w-full max-w-md rounded-2xl p-6 sm:p-7 space-y-6">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#E53935] flex items-center justify-center">
            <Youtube className="w-5 h-5 text-white" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-white leading-tight">AutoTube Studio Cloud</h1>
            <p className="text-xs text-[#8C95A6]">Masuk untuk akses studio, antrean cloud & publish</p>
          </div>
        </div>

        {errorMsg && (
          <div className="flex items-start gap-2.5 p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-200">
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {infoMsg && (
          <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200">
            {infoMsg}
          </div>
        )}

        {!hasSupabaseConfig ? (
          <form onSubmit={handleSaveConfig} className="space-y-4">
            <p className="text-xs text-[#9AA3B2] leading-relaxed">
              Hubungkan proyek Supabase gratis Anda untuk menggunakan Mode Full Cloud (GitHub Actions + Storage).
            </p>
            <div className="space-y-1">
              <label className="text-xs font-medium text-white">Supabase URL</label>
              <input
                type="url"
                value={sbUrl}
                onChange={(e) => setSbUrl(e.target.value)}
                placeholder="https://xxxxx.supabase.co"
                className="studio-input w-full rounded-lg px-3 py-2.5 text-xs font-mono"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-white">Supabase Publishable Key</label>
              <input
                type="text"
                value={sbKey}
                onChange={(e) => setSbKey(e.target.value)}
                placeholder="sb_publishable_..."
                className="studio-input w-full rounded-lg px-3 py-2.5 text-xs font-mono"
              />
            </div>
            <button type="submit" className="studio-btn-primary w-full py-2.5 rounded-lg text-sm">
              Hubungkan Cloud Studio
            </button>
          </form>
        ) : (
          <form onSubmit={handleAuthSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-white flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5 text-[#8C95A6]" />
                <span>Email</span>
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="kreator@domain.com"
                className="studio-input w-full rounded-lg px-3 py-2.5 text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-white flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-[#8C95A6]" />
                <span>Password</span>
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimal 6 karakter"
                className="studio-input w-full rounded-lg px-3 py-2.5 text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="studio-btn-primary w-full py-2.5 rounded-lg text-sm inline-flex items-center justify-center gap-2"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{isSignUp ? "Buat Akun Kreator" : "Masuk ke Studio"}</span>
            </button>

            <button
              type="button"
              onClick={() => setIsSignUp((v) => !v)}
              className="w-full text-center text-xs text-[#9AA3B2] hover:text-white pt-1"
            >
              {isSignUp ? "Sudah punya akun? Masuk" : "Belum punya akun? Daftar gratis"}
            </button>
          </form>
        )}

        <div className="pt-4 border-t border-white/[0.08]">
          <button
            type="button"
            onClick={onSwitchToLocal}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg bg-[#161B24] hover:bg-[#1E2532] text-xs font-medium text-[#CBD2DC] border border-white/[0.08]"
          >
            <HardDrive className="w-3.5 h-3.5 text-amber-400" />
            <span>Gunakan Mode Studio Lokal (FastAPI localhost)</span>
          </button>
        </div>
      </div>
    </div>
  );
}
