import React, { useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Download,
  Film,
  Lightbulb,
  Loader2,
  Mic,
  Music,
  Play,
  Send,
  Smartphone,
  Sparkles,
  Tv,
  Upload,
  Volume2,
} from "lucide-react";
import {
  DEFAULT_BGM_TRACKS,
  DURATION_OPTIONS,
  PIPELINE_STAGES,
  VISUAL_STYLE_OPTIONS,
  VOICE_OPTIONS,
} from "../lib/constants";

function StageIcon({ state }) {
  if (state === "done") return <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />;
  if (state === "active") return <Loader2 className="w-4 h-4 text-amber-400 animate-spin shrink-0" />;
  if (state === "failed") return <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />;
  return <span className="w-4 h-4 rounded-full border border-white/20 shrink-0 inline-block" />;
}

export default function StudioCreator({
  api,
  bgmTracks,
  onBgmTracksChange,
  activeProject,
  onProjectCreated,
  onOpenPublisher,
}) {
  const [topic, setTopic] = useState("");
  const [aspectRatio, setAspectRatio] = useState("9:16");
  const [visualStyle, setVisualStyle] = useState("cinematic");
  const [voice, setVoice] = useState("id-ID-ArdiNeural");
  const [speechRate, setSpeechRate] = useState(0);
  const [durationTarget, setDurationTarget] = useState(60);
  const [bgmTrack, setBgmTrack] = useState("lofi_chill");
  const [bgmVolume, setBgmVolume] = useState(0.22);
  const [visibility, setVisibility] = useState("private");
  const [autoPublish, setAutoPublish] = useState(false);

  const [ideas, setIdeas] = useState([]);
  const [loadingIdeas, setLoadingIdeas] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [uploadingBgm, setUploadingBgm] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [noticeMsg, setNoticeMsg] = useState("");
  const bgmInputRef = useRef(null);

  const availableBgm = bgmTracks?.length ? bgmTracks : DEFAULT_BGM_TRACKS;
  const selectedVoiceObj = useMemo(
    () => VOICE_OPTIONS.find((v) => v.id === voice) || VOICE_OPTIONS[0],
    [voice],
  );

  async function handleGenerateIdeas() {
    setErrorMsg("");
    setLoadingIdeas(true);
    try {
      const res = await api.getViralIdeas({
        seed: topic.trim(),
        language: selectedVoiceObj.language || "id",
        aspect_ratio: aspectRatio,
      });
      setIdeas(res.ideas || []);
    } catch (err) {
      setErrorMsg(`Gagal mengambil ide viral: ${err.message}`);
    } finally {
      setLoadingIdeas(false);
    }
  }

  async function handleUploadBgm(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    setErrorMsg("");
    setUploadingBgm(true);
    try {
      const res = await api.uploadCustomBgm(file);
      if (res.tracks && onBgmTracksChange) {
        onBgmTracksChange(res.tracks);
      } else if (res.id && onBgmTracksChange) {
        onBgmTracksChange([
          ...availableBgm,
          { id: res.id, name: res.name || file.name, mood: "Custom MP3", builtin: false },
        ]);
      }
      if (res.id) setBgmTrack(res.id);
      setNoticeMsg(`Musik latar '${file.name}' berhasil diunggah.`);
    } catch (err) {
      setErrorMsg(`Gagal upload BGM: ${err.message}`);
    } finally {
      setUploadingBgm(false);
      event.target.value = "";
    }
  }

  async function handleGenerateVideo(e) {
    e.preventDefault();
    if (topic.trim().length < 3) {
      setErrorMsg("Masukkan topik video terlebih dahulu (minimal 3 karakter).");
      return;
    }
    setErrorMsg("");
    setNoticeMsg("");
    setSubmitting(true);
    try {
      const created = await api.createProject({
        topic: topic.trim(),
        aspect_ratio: aspectRatio,
        visual_style: visualStyle,
        voice,
        speech_rate: speechRate,
        duration_target: durationTarget,
        bgm_track: bgmTrack,
        bgm_volume: bgmVolume,
        language: selectedVoiceObj.language || "id",
        visibility,
        auto_publish: autoPublish,
      });
      if (created._dispatch_note) {
        setNoticeMsg(created._dispatch_note);
      }
      onProjectCreated(created);
    } catch (err) {
      setErrorMsg(err.message || "Gagal memulai generasi video.");
    } finally {
      setSubmitting(false);
    }
  }

  function resolveStageState(stageItem) {
    if (!activeProject) return "idle";
    if (activeProject.status === "failed") {
      return activeProject.progress >= stageItem.minPct ? "failed" : "idle";
    }
    if (activeProject.status === "ready") return "done";
    const pct = Number(activeProject.progress || 0);
    if (pct >= stageItem.minPct + 16 || (stageItem.key === "ready" && pct === 100)) return "done";
    if (activeProject.stage === stageItem.key || pct >= stageItem.minPct) return "active";
    return "idle";
  }

  return (
    <div className="space-y-6">
      {/* Page Title */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Create Video Studio</h1>
          <p className="text-sm text-[#9AA3B2] mt-1">
            Ubah satu kalimat ide menjadi video YouTube ber-subtitle siap tayang secara otomatis.
          </p>
        </div>
        <div className="text-xs font-mono text-[#8C95A6] bg-[#141821] border border-white/[0.08] px-3 py-1.5 rounded-md self-start sm:self-auto">
          {aspectRatio === "9:16" ? "1080×1920 SHORTS" : "1920×1080 FULL HD"} •{" "}
          {visualStyle === "stopmotion" ? "10 FPS STOPMOTION" : "30 FPS KEN BURNS"}
        </div>
      </div>

      {errorMsg && (
        <div className="flex items-start gap-3 p-3.5 rounded-lg bg-red-500/10 border border-red-500/30 text-sm text-red-200">
          <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {noticeMsg && (
        <div className="flex items-start gap-3 p-3.5 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-sm text-emerald-200">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          <span>{noticeMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* LEFT: Studio Configuration Form */}
        <form onSubmit={handleGenerateVideo} className="xl:col-span-7 space-y-5">
          {/* Topic Input Block */}
          <section className="studio-panel rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="topic-input" className="text-sm font-semibold text-white">
                Topik / Ide Video
              </label>
              <button
                id="btn-viral-ideas"
                type="button"
                onClick={handleGenerateIdeas}
                disabled={loadingIdeas}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#1E2430] hover:bg-[#262E3D] text-amber-300 border border-white/[0.09] transition-colors disabled:opacity-50"
              >
                {loadingIdeas ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Lightbulb className="w-3.5 h-3.5" />
                )}
                <span>Beri Ide Topik Viral</span>
              </button>
            </div>

            <textarea
              id="topic-input"
              rows={3}
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="Contoh: 5 Fakta Psikologi yang Diam-diam Bikin Fokus Belajar Naik 2x Lipat"
              className="studio-input w-full rounded-lg px-3.5 py-3 text-sm leading-relaxed resize-none"
            />

            {ideas.length > 0 && (
              <div className="space-y-2 pt-1">
                <div className="text-xs font-medium text-[#9AA3B2]">
                  Klik salah satu ide di bawah untuk langsung mengisi topik:
                </div>
                <div className="grid grid-cols-1 gap-2">
                  {ideas.map((idea, index) => (
                    <button
                      key={index}
                      type="button"
                      onClick={() => {
                        setTopic(idea.topic);
                        setIdeas([]);
                      }}
                      className="text-left p-3 rounded-lg bg-[#0D1016] hover:bg-[#161B25] border border-white/[0.08] hover:border-amber-400/40 transition-colors"
                    >
                      <div className="text-sm font-semibold text-white">{idea.topic}</div>
                      {idea.hook && (
                        <div className="text-xs text-[#9AA3B2] mt-1">
                          Hook: <span className="text-[#CBD2DC] italic">"{idea.hook}"</span>
                        </div>
                      )}
                      {idea.angle && (
                        <div className="text-[11px] text-amber-300/90 mt-1">{idea.angle}</div>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Format & Visual Style */}
          <section className="studio-panel rounded-xl p-5 space-y-5">
            {/* Aspect Ratio */}
            <div className="space-y-2.5">
              <div className="text-sm font-semibold text-white">Format Video</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setAspectRatio("9:16")}
                  className={`flex items-center gap-3.5 p-3.5 rounded-lg border text-left transition-colors ${
                    aspectRatio === "9:16"
                      ? "bg-[#1C212C] border-[#E53935]/70 text-white"
                      : "bg-[#0D1016] border-white/[0.08] text-[#9AA3B2] hover:text-white"
                  }`}
                >
                  <div className="w-10 h-10 rounded-lg bg-white/[0.05] flex items-center justify-center shrink-0">
                    <Smartphone className="w-5 h-5 text-[#E53935]" />
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-white">YouTube Shorts (9:16)</div>
                    <div className="text-xs text-[#8C95A6] mt-0.5">Vertikal 1080×1920 • Auto #Shorts</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setAspectRatio("16:9")}
                  className={`flex items-center gap-3.5 p-3.5 rounded-lg border text-left transition-colors ${
                    aspectRatio === "16:9"
                      ? "bg-[#1C212C] border-[#E53935]/70 text-white"
                      : "bg-[#0D1016] border-white/[0.08] text-[#9AA3B2] hover:text-white"
                  }`}
                >
                  <div className="w-10 h-10 rounded-lg bg-white/[0.05] flex items-center justify-center shrink-0">
                    <Tv className="w-5 h-5 text-[#E53935]" />
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-white">YouTube Reguler (16:9)</div>
                    <div className="text-xs text-[#8C95A6] mt-0.5">Horizontal 1920×1080 • Widescreen</div>
                  </div>
                </button>
              </div>
            </div>

            {/* Visual Style */}
            <div className="space-y-2.5">
              <div className="text-sm font-semibold text-white">Gaya Visual & Animasi</div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {VISUAL_STYLE_OPTIONS.map((opt) => {
                  const selected = visualStyle === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setVisualStyle(opt.id)}
                      className={`p-3.5 rounded-lg border text-left transition-colors flex flex-col justify-between ${
                        selected
                          ? "bg-[#1C212C] border-[#E53935]/70"
                          : "bg-[#0D1016] border-white/[0.08] hover:border-white/[0.16]"
                      }`}
                    >
                      <div>
                        <span className="inline-block font-mono text-[10px] uppercase tracking-wider px-2 py-0.5 rounded bg-white/[0.06] text-[#CBD2DC]">
                          {opt.badge}
                        </span>
                        <div className="text-sm font-semibold text-white mt-2">{opt.label}</div>
                        <p className="text-xs text-[#8C95A6] mt-1 leading-relaxed">{opt.desc}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Duration Target */}
            <div className="space-y-2.5">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <Clock className="w-4 h-4 text-[#8C95A6]" />
                <span>Durasi Target</span>
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                {DURATION_OPTIONS.map((d) => (
                  <button
                    key={d.value}
                    type="button"
                    onClick={() => setDurationTarget(d.value)}
                    className={`px-3 py-2.5 rounded-lg border text-left transition-colors ${
                      durationTarget === d.value
                        ? "bg-[#1C212C] border-[#E53935]/70 text-white"
                        : "bg-[#0D1016] border-white/[0.08] text-[#9AA3B2] hover:text-white"
                    }`}
                  >
                    <div className="text-sm font-semibold">{d.label}</div>
                    <div className="text-[11px] text-[#8C95A6] mt-0.5">{d.sub}</div>
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* Voiceover & Background Music */}
          <section className="studio-panel rounded-xl p-5 space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* TTS Voice */}
              <div className="space-y-2">
                <label htmlFor="voice-select" className="flex items-center gap-2 text-sm font-semibold text-white">
                  <Mic className="w-4 h-4 text-[#8C95A6]" />
                  <span>Suara Narator (edge-tts)</span>
                </label>
                <select
                  id="voice-select"
                  value={voice}
                  onChange={(e) => setVoice(e.target.value)}
                  className="studio-input w-full rounded-lg px-3 py-2.5 text-sm"
                >
                  {VOICE_OPTIONS.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Speech Rate */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <label htmlFor="speech-rate" className="font-semibold text-white">
                    Kecepatan Bicara
                  </label>
                  <span className="font-mono text-xs text-amber-300">
                    {speechRate >= 0 ? `+${speechRate}%` : `${speechRate}%`}
                  </span>
                </div>
                <input
                  id="speech-rate"
                  type="range"
                  min={-25}
                  max={35}
                  step={5}
                  value={speechRate}
                  onChange={(e) => setSpeechRate(Number(e.target.value))}
                  className="w-full accent-[#E53935] mt-2"
                />
                <div className="flex justify-between text-[11px] text-[#7A8496] font-mono">
                  <span>-25% Lambat</span>
                  <span>Normal</span>
                  <span>+35% Cepat</span>
                </div>
              </div>
            </div>

            {/* BGM Track + Upload + Volume */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-white/[0.06]">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label htmlFor="bgm-select" className="flex items-center gap-2 text-sm font-semibold text-white">
                    <Music className="w-4 h-4 text-[#8C95A6]" />
                    <span>Musik Latar (Auto-Ducking)</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => bgmInputRef.current?.click()}
                    disabled={uploadingBgm}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#CBD2DC] hover:text-white"
                  >
                    {uploadingBgm ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" />
                    )}
                    <span>Upload MP3</span>
                  </button>
                  <input
                    ref={bgmInputRef}
                    type="file"
                    accept=".mp3,audio/mpeg"
                    onChange={handleUploadBgm}
                    className="hidden"
                  />
                </div>
                <select
                  id="bgm-select"
                  value={bgmTrack}
                  onChange={(e) => setBgmTrack(e.target.value)}
                  className="studio-input w-full rounded-lg px-3 py-2.5 text-sm"
                >
                  {availableBgm.map((track) => (
                    <option key={track.id} value={track.id}>
                      {track.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <label htmlFor="bgm-volume" className="flex items-center gap-1.5 font-semibold text-white">
                    <Volume2 className="w-4 h-4 text-[#8C95A6]" />
                    <span>Volume Musik</span>
                  </label>
                  <span className="font-mono text-xs text-[#CBD2DC]">{Math.round(bgmVolume * 100)}%</span>
                </div>
                <input
                  id="bgm-volume"
                  type="range"
                  min={0}
                  max={0.6}
                  step={0.02}
                  value={bgmVolume}
                  disabled={bgmTrack === "none"}
                  onChange={(e) => setBgmVolume(Number(e.target.value))}
                  className="w-full accent-[#E53935] mt-2 disabled:opacity-40"
                />
                <p className="text-[11px] text-[#7A8496]">
                  Volume musik otomatis meredup saat narator berbicara.
                </p>
              </div>
            </div>

            {/* Publish defaults & Generate CTA */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-4 border-t border-white/[0.06]">
              <div className="flex flex-wrap items-center gap-4">
                <label className="inline-flex items-center gap-2 text-xs text-[#CBD2DC] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={autoPublish}
                    onChange={(e) => setAutoPublish(e.target.checked)}
                    className="rounded accent-[#E53935] w-4 h-4"
                  />
                  <span>Auto-Publish setelah selesai</span>
                </label>

                <select
                  value={visibility}
                  onChange={(e) => setVisibility(e.target.value)}
                  className="studio-input rounded-md px-2.5 py-1.5 text-xs"
                  aria-label="Visibilitas awal YouTube"
                >
                  <option value="private">Private</option>
                  <option value="unlisted">Unlisted</option>
                  <option value="public">Public</option>
                </select>
              </div>

              <button
                id="btn-generate-video"
                type="submit"
                disabled={submitting}
                className="studio-btn-primary inline-flex items-center justify-center gap-2 px-6 py-3 rounded-lg text-sm"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Memulai Pipeline...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>Generate Video</span>
                  </>
                )}
              </button>
            </div>
          </section>
        </form>

        {/* RIGHT: Live Pipeline Monitor & Video Preview */}
        <section className="xl:col-span-5 studio-panel rounded-xl p-5 space-y-5 xl:sticky xl:top-6">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-white">Live Pipeline Monitor & Preview</h2>
              <p className="text-xs text-[#8C95A6] mt-0.5">
                {activeProject
                  ? activeProject.title || activeProject.topic
                  : "Progres render real-time akan muncul di sini."}
              </p>
            </div>
            {activeProject && (
              <span className="font-mono text-sm font-semibold text-white bg-[#0D1016] px-2.5 py-1 rounded-md border border-white/[0.08]">
                {activeProject.progress || 0}%
              </span>
            )}
          </div>

          {/* Progress Bar */}
          <div className="space-y-2">
            <div className="h-2 rounded-full bg-[#0D1016] overflow-hidden border border-white/[0.06]">
              <div
                className={`h-full transition-all duration-500 ${
                  activeProject?.status === "failed"
                    ? "bg-red-500"
                    : activeProject?.status === "ready"
                    ? "bg-emerald-500"
                    : "bg-[#E53935]"
                }`}
                style={{ width: `${activeProject ? Math.max(4, activeProject.progress || 0) : 0}%` }}
              />
            </div>
            <div className="text-xs text-[#9AA3B2]">
              {activeProject?.status_message || "Siap memulai produksi video baru."}
            </div>
          </div>

          {/* 5-Stage Pipeline Steps */}
          <div className="grid grid-cols-1 gap-2">
            {PIPELINE_STAGES.map((stage, idx) => {
              const state = resolveStageState(stage);
              return (
                <div
                  key={stage.key}
                  className={`flex items-center justify-between px-3.5 py-2.5 rounded-lg border text-xs ${
                    state === "active"
                      ? "bg-amber-500/10 border-amber-500/30 text-white"
                      : state === "done"
                      ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-200"
                      : state === "failed"
                      ? "bg-red-500/10 border-red-500/30 text-red-200"
                      : "bg-[#0D1016] border-white/[0.06] text-[#7A8496]"
                  }`}
                >
                  <span className="flex items-center gap-2.5 font-medium">
                    <StageIcon state={state} />
                    <span>
                      {idx + 1}. {stage.label}
                    </span>
                  </span>
                  <span className="font-mono text-[10px] uppercase">
                    {state === "done"
                      ? "Selesai"
                      : state === "active"
                      ? "Berjalan"
                      : state === "failed"
                      ? "Gagal"
                      : "Menunggu"}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Video Player Preview (when ready) */}
          {activeProject?.status === "ready" && activeProject.video_url ? (
            <div className="space-y-4 pt-2 border-t border-white/[0.08]">
              <div
                className={`mx-auto rounded-xl overflow-hidden bg-black border border-white/[0.1] ${
                  activeProject.aspect_ratio === "9:16" ? "max-w-[270px] aspect-[9/16]" : "w-full aspect-video"
                }`}
              >
                <video
                  key={activeProject.video_url}
                  src={api.resolveMediaUrl(activeProject.video_url)}
                  poster={api.resolveMediaUrl(activeProject.thumbnail_url)}
                  controls
                  playsInline
                  className="w-full h-full object-contain bg-black"
                />
              </div>

              <div className="space-y-1.5">
                <div className="text-sm font-semibold text-white leading-snug">
                  {activeProject.title}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(activeProject.tags || []).slice(0, 6).map((tag, i) => (
                    <span
                      key={i}
                      className="text-[11px] px-2 py-0.5 rounded bg-white/[0.06] text-[#CBD2DC]"
                    >
                      #{String(tag).replace(/^#/, "")}
                    </span>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => onOpenPublisher(activeProject)}
                  className="studio-btn-primary inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>1-Click Publish</span>
                </button>
                <a
                  href={api.getDownloadUrl(activeProject)}
                  target="_blank"
                  rel="noreferrer"
                  download
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold bg-[#1B202A] hover:bg-[#242B38] text-white border border-white/[0.09] transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download MP4</span>
                </a>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-white/[0.1] bg-[#0B0E13] p-6 text-center">
              <div className="w-11 h-11 rounded-full bg-white/[0.05] flex items-center justify-center mx-auto">
                {activeProject && activeProject.status !== "failed" ? (
                  <Film className="w-5 h-5 text-amber-400 animate-pulse" />
                ) : (
                  <Play className="w-5 h-5 text-[#7A8496]" />
                )}
              </div>
              <p className="text-xs text-[#9AA3B2] mt-3 leading-relaxed">
                {activeProject && activeProject.status !== "failed"
                  ? "Video sedang diproses otomatis. Pemutar MP4 akan muncul di sini segera setelah render selesai."
                  : "Masukkan topik di panel kiri lalu klik Generate Video untuk melihat pratinjau MP4 langsung di sini."}
              </p>
            </div>
          )}

          {/* Live Monospace Pipeline Logs */}
          {activeProject?.logs?.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-mono uppercase tracking-wider text-[#7A8496]">
                Pipeline Log
              </div>
              <div className="max-h-36 overflow-y-auto rounded-lg bg-[#090B0F] border border-white/[0.06] p-3 font-mono text-[11px] space-y-1">
                {activeProject.logs.map((entry, idx) => (
                  <div key={idx} className="text-[#9AA3B2] leading-snug">
                    <span className="text-[#E53935]">[{entry.progress ?? 0}%]</span>{" "}
                    <span className="text-[#CBD2DC]">{entry.message}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
