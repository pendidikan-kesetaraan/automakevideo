import React, { useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Layers,
  Loader2,
  Play,
  Send,
} from "lucide-react";
import { DEFAULT_BGM_TRACKS, DURATION_OPTIONS, VISUAL_STYLE_OPTIONS, VOICE_OPTIONS } from "../lib/constants";

export default function BatchQueue({
  api,
  bgmTracks,
  projects,
  onBatchCreated,
  onInspectProject,
}) {
  const [topicsText, setTopicsText] = useState("");
  const [aspectRatio, setAspectRatio] = useState("9:16");
  const [visualStyle, setVisualStyle] = useState("cinematic");
  const [voice, setVoice] = useState("id-ID-ArdiNeural");
  const [durationTarget, setDurationTarget] = useState(60);
  const [bgmTrack, setBgmTrack] = useState("lofi_chill");
  const [visibility, setVisibility] = useState("private");
  const [autoPublish, setAutoPublish] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  const availableBgm = bgmTracks?.length ? bgmTracks : DEFAULT_BGM_TRACKS;
  const parsedTopics = useMemo(
    () =>
      topicsText
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean),
    [topicsText],
  );

  const activeQueueItems = useMemo(
    () => projects.filter((p) => ["queued", "processing"].includes(p.status) || p.batch_id),
    [projects],
  );

  async function handleStartBatch(e) {
    e.preventDefault();
    if (parsedTopics.length === 0) {
      setErrorMsg("Masukkan minimal 1 topik video (1 baris = 1 video).");
      return;
    }
    setErrorMsg("");
    setSuccessMsg("");
    setSubmitting(true);
    try {
      const voiceObj = VOICE_OPTIONS.find((v) => v.id === voice) || VOICE_OPTIONS[0];
      const res = await api.createBatchProjects({
        topics: parsedTopics,
        aspect_ratio: aspectRatio,
        visual_style: visualStyle,
        voice,
        speech_rate: 0,
        duration_target: durationTarget,
        bgm_track: bgmTrack,
        bgm_volume: 0.22,
        language: voiceObj.language || "id",
        visibility,
        auto_publish: autoPublish,
      });
      setTopicsText("");
      setSuccessMsg(
        `${parsedTopics.length} topik berhasil dimasukkan ke antrean otomatis! ${res.dispatch_note || ""}`,
      );
      onBatchCreated(res.projects || []);
    } catch (err) {
      setErrorMsg(err.message || "Gagal membuat antrean massal.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-white">Antrean Otomatis (Batch Mode)</h1>
        <p className="text-sm text-[#9AA3B2] mt-1">
          Masukkan daftar topik sekaligus (1 topik per baris) agar sistem merender satu per satu tanpa ditunggu.
        </p>
      </div>

      {errorMsg && (
        <div className="flex items-start gap-3 p-3.5 rounded-lg bg-red-500/10 border border-red-500/30 text-sm text-red-200">
          <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {successMsg && (
        <div className="flex items-start gap-3 p-3.5 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-sm text-emerald-200">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          <span>{successMsg}</span>
        </div>
      )}

      <form onSubmit={handleStartBatch} className="studio-panel rounded-xl p-5 space-y-5">
        <div className="flex items-center justify-between">
          <label htmlFor="batch-topics" className="text-sm font-semibold text-white">
            Daftar Topik Video (1 Topik per Baris)
          </label>
          <span className="font-mono text-xs px-2.5 py-1 rounded bg-[#0D1016] border border-white/[0.08] text-[#CBD2DC]">
            {parsedTopics.length} topik terdeteksi
          </span>
        </div>

        <textarea
          id="batch-topics"
          rows={6}
          value={topicsText}
          onChange={(e) => setTopicsText(e.target.value)}
          placeholder={
            "5 Kebiasaan Pagi yang Meningkatkan Produktivitas Otak\nKenapa Kucing Selalu Mendarat dengan Kaki?\nFakta Menarik Tentang Cara Kerja Internet Bawah Laut"
          }
          className="studio-input w-full rounded-lg px-3.5 py-3 text-sm leading-relaxed font-sans"
        />

        {/* Shared Batch Preset Row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <select
            value={aspectRatio}
            onChange={(e) => setAspectRatio(e.target.value)}
            className="studio-input rounded-lg px-3 py-2 text-xs"
            aria-label="Format Video Batch"
          >
            <option value="9:16">YouTube Shorts (9:16)</option>
            <option value="16:9">YouTube Reguler (16:9)</option>
          </select>

          <select
            value={visualStyle}
            onChange={(e) => setVisualStyle(e.target.value)}
            className="studio-input rounded-lg px-3 py-2 text-xs"
            aria-label="Gaya Visual Batch"
          >
            {VISUAL_STYLE_OPTIONS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>

          <select
            value={voice}
            onChange={(e) => setVoice(e.target.value)}
            className="studio-input rounded-lg px-3 py-2 text-xs"
            aria-label="Suara TTS Batch"
          >
            {VOICE_OPTIONS.map((v) => (
              <option key={v.id} value={v.id}>
                {v.label}
              </option>
            ))}
          </select>

          <select
            value={durationTarget}
            onChange={(e) => setDurationTarget(Number(e.target.value))}
            className="studio-input rounded-lg px-3 py-2 text-xs"
            aria-label="Durasi Batch"
          >
            {DURATION_OPTIONS.map((d) => (
              <option key={d.value} value={d.value}>
                Durasi: {d.label}
              </option>
            ))}
          </select>

          <select
            value={bgmTrack}
            onChange={(e) => setBgmTrack(e.target.value)}
            className="studio-input rounded-lg px-3 py-2 text-xs"
            aria-label="Musik Latar Batch"
          >
            {availableBgm.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-3 border-t border-white/[0.06]">
          <div className="flex flex-wrap items-center gap-4">
            <label className="inline-flex items-center gap-2 text-xs text-[#CBD2DC] cursor-pointer">
              <input
                type="checkbox"
                checked={autoPublish}
                onChange={(e) => setAutoPublish(e.target.checked)}
                className="accent-[#E53935] w-4 h-4 rounded"
              />
              <span>Auto-Publish tiap video selesai</span>
            </label>
            <select
              value={visibility}
              onChange={(e) => setVisibility(e.target.value)}
              className="studio-input rounded-md px-2.5 py-1.5 text-xs"
            >
              <option value="private">Private</option>
              <option value="unlisted">Unlisted</option>
              <option value="public">Public</option>
            </select>
          </div>

          <button
            id="btn-start-batch"
            type="submit"
            disabled={submitting || parsedTopics.length === 0}
            className="studio-btn-primary inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg text-sm"
          >
            {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Layers className="w-4 h-4" />}
            <span>Proses {parsedTopics.length || ""} Antrean Otomatis</span>
          </button>
        </div>
      </form>

      {/* Queue Monitor List */}
      <section className="studio-panel rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-white">Monitor Antrean Render</h2>
          <span className="font-mono text-xs text-[#8C95A6]">{activeQueueItems.length} item</span>
        </div>

        {activeQueueItems.length === 0 ? (
          <div className="text-center py-8 text-xs text-[#8C95A6]">
            Belum ada antrean aktif. Tambahkan beberapa topik di atas untuk memulai produksi massal.
          </div>
        ) : (
          <div className="space-y-2.5">
            {activeQueueItems.map((item) => (
              <div
                key={item.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-lg bg-[#0D1016] border border-white/[0.07]"
              >
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-white truncate">
                      {item.title || item.topic}
                    </span>
                    <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-white/[0.06] text-[#9AA3B2] shrink-0">
                      {item.aspect_ratio}
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="flex-1 h-1.5 rounded-full bg-white/[0.06] overflow-hidden max-w-xs">
                      <div
                        className={`h-full transition-all ${
                          item.status === "ready"
                            ? "bg-emerald-500"
                            : item.status === "failed"
                            ? "bg-red-500"
                            : "bg-amber-400"
                        }`}
                        style={{ width: `${item.progress || 5}%` }}
                      />
                    </div>
                    <span className="font-mono text-[11px] text-[#9AA3B2]">{item.progress || 0}%</span>
                  </div>
                  <div className="text-xs text-[#8C95A6] truncate">{item.status_message}</div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {item.status === "ready" ? (
                    <button
                      type="button"
                      onClick={() => onInspectProject(item)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold bg-[#1E2430] hover:bg-[#2A3242] text-white"
                    >
                      <Send className="w-3.5 h-3.5 text-[#E53935]" />
                      <span>Preview & Publish</span>
                    </button>
                  ) : item.status === "failed" ? (
                    <span className="text-xs font-medium text-red-400">Gagal</span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-xs text-amber-300 font-mono">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>{item.stage}</span>
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
