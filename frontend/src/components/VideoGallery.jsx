import React, { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Film,
  Loader2,
  Play,
  Save,
  Send,
  Trash2,
  X,
  Youtube,
} from "lucide-react";
import { PUBLISH_CHANNELS, YOUTUBE_CATEGORIES } from "../lib/constants";

function formatDuration(sec) {
  const total = Math.max(0, Math.round(Number(sec || 0)));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function formatDate(iso) {
  if (!iso) return "";
  try {
    return new Intl.DateTimeFormat("id-ID", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function StatusBadge({ project }) {
  if (project.status === "failed") {
    return (
      <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-red-500/15 text-red-300 border border-red-500/30">
        Gagal Render
      </span>
    );
  }
  if (project.status !== "ready") {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30">
        <Loader2 className="w-3 h-3 animate-spin" />
        <span>Render {project.progress || 0}%</span>
      </span>
    );
  }

  switch (project.publish_status) {
    case "published":
      return (
        <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
          Published
        </span>
      );
    case "uploading":
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30">
          <Loader2 className="w-3 h-3 animate-spin" />
          <span>Uploading</span>
        </span>
      );
    case "queued_zapier_free":
    case "queued_webhook":
      return (
        <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-sky-500/15 text-sky-300 border border-sky-500/30">
          Antrean Zapier
        </span>
      );
    case "publish_requested":
      return (
        <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-200 border border-amber-500/30">
          Siap via Agent MCP
        </span>
      );
    default:
      return (
        <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-white/[0.08] text-white border border-white/[0.14]">
          Ready to Publish
        </span>
      );
  }
}

export default function VideoGallery({
  api,
  projects,
  selectedProject,
  defaultPublishChannel,
  onSelectProject,
  onProjectUpdated,
  onProjectDeleted,
}) {
  const [filter, setFilter] = useState("all");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [tagsText, setTagsText] = useState("");
  const [category, setCategory] = useState("Education");
  const [visibility, setVisibility] = useState("private");
  const [publishChannel, setPublishChannel] = useState(defaultPublishChannel || "zapier_sheets");
  const [manualYoutubeUrl, setManualYoutubeUrl] = useState("");

  const [savingMeta, setSavingMeta] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [uploadPct, setUploadPct] = useState(0);
  const [deletingId, setDeletingId] = useState("");
  const [feedback, setFeedback] = useState({ type: "", text: "" });

  useEffect(() => {
    if (!selectedProject) return;
    setTitle(selectedProject.title || selectedProject.topic || "");
    setDescription(selectedProject.description || "");
    setTagsText(Array.isArray(selectedProject.tags) ? selectedProject.tags.join(", ") : "");
    setCategory(selectedProject.category || "Education");
    setVisibility(selectedProject.visibility || "private");
    setPublishChannel(selectedProject.publish_channel || defaultPublishChannel || "zapier_sheets");
    setManualYoutubeUrl(selectedProject.youtube_url || "");
    setUploadPct(selectedProject.publish_progress || 0);
    setFeedback({ type: "", text: "" });
  }, [selectedProject?.id, defaultPublishChannel]);

  const filteredProjects = useMemo(() => {
    if (filter === "ready") {
      return projects.filter((p) => p.status === "ready" && p.publish_status !== "published");
    }
    if (filter === "published") {
      return projects.filter((p) => p.publish_status === "published" || p.youtube_url);
    }
    if (filter === "processing") {
      return projects.filter((p) => p.status === "queued" || p.status === "processing");
    }
    return projects;
  }, [projects, filter]);

  function parseTags() {
    return tagsText
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);
  }

  async function handleSaveMetadata() {
    if (!selectedProject) return;
    setSavingMeta(true);
    setFeedback({ type: "", text: "" });
    try {
      const patch = {
        title: title.trim(),
        description: description.trim(),
        tags: parseTags(),
        category,
        visibility,
      };
      if (manualYoutubeUrl.trim() && manualYoutubeUrl.trim() !== selectedProject.youtube_url) {
        patch.youtube_url = manualYoutubeUrl.trim();
        patch.publish_status = "published";
      }
      const updated = await api.updateProject(selectedProject.id, patch);
      onProjectUpdated(updated);
      setFeedback({ type: "success", text: "Metadata SEO YouTube berhasil disimpan." });
    } catch (err) {
      setFeedback({ type: "error", text: err.message || "Gagal menyimpan metadata." });
    } finally {
      setSavingMeta(false);
    }
  }

  async function handlePublishOneClick() {
    if (!selectedProject) return;
    setPublishing(true);
    setUploadPct(18);
    setFeedback({ type: "", text: "" });

    const ticker = setInterval(() => {
      setUploadPct((prev) => (prev < 86 ? prev + 12 : prev));
    }, 350);

    try {
      const res = await api.publishProject(selectedProject.id, {
        channel: publishChannel,
        title: title.trim(),
        description: description.trim(),
        tags: parseTags(),
        category,
        visibility,
      });
      clearInterval(ticker);
      setUploadPct(100);
      if (res.project) {
        onProjectUpdated(res.project);
        if (res.project.youtube_url) setManualYoutubeUrl(res.project.youtube_url);
      }
      setFeedback({
        type: "success",
        text: res.publish_result?.message || "Video berhasil dikirim ke jalur YouTube Publish!",
      });
    } catch (err) {
      clearInterval(ticker);
      setUploadPct(0);
      setFeedback({ type: "error", text: err.message || "Gagal publish ke YouTube." });
    } finally {
      setPublishing(false);
    }
  }

  async function handleDelete(project) {
    if (!window.confirm(`Hapus proyek "${project.title || project.topic}" beserta file videonya?`)) {
      return;
    }
    setDeletingId(project.id);
    try {
      await api.deleteProject(project.id);
      onProjectDeleted(project.id);
    } catch (err) {
      alert(`Gagal menghapus: ${err.message}`);
    } finally {
      setDeletingId("");
    }
  }

  return (
    <div className="space-y-6">
      {/* Header & Filters */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            Galeri Video & 1-Click YouTube Publisher
          </h1>
          <p className="text-sm text-[#9AA3B2] mt-1">
            Tinjau hasil video, edit metadata SEO, lalu publish ke YouTube dalam 1 klik tanpa Google Cloud.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5 bg-[#12161E] p-1 rounded-lg border border-white/[0.08] self-start">
          {[
            { id: "all", label: `Semua (${projects.length})` },
            { id: "ready", label: "Siap Publish" },
            { id: "published", label: "Published" },
            { id: "processing", label: "Proses" },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                filter === tab.id ? "bg-[#222936] text-white" : "text-[#8C95A6] hover:text-white"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Video Cards Grid */}
      {filteredProjects.length === 0 ? (
        <div className="studio-panel rounded-xl p-12 text-center space-y-3">
          <div className="w-12 h-12 rounded-full bg-white/[0.05] flex items-center justify-center mx-auto">
            <Film className="w-6 h-6 text-[#7A8496]" />
          </div>
          <div className="text-base font-semibold text-white">Belum ada video di kategori ini</div>
          <p className="text-xs text-[#8C95A6] max-w-md mx-auto">
            Buat video pertamamu di menu Create Studio atau Antrean Massal. Semua hasil render akan tampil rapi di sini.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredProjects.map((project) => (
            <article
              key={project.id}
              className={`studio-panel rounded-xl overflow-hidden flex flex-col justify-between transition-colors ${
                selectedProject?.id === project.id ? "ring-1 ring-[#E53935]/70" : ""
              }`}
            >
              <div>
                {/* Thumbnail Preview */}
                <div className="relative aspect-video bg-[#090B0E] overflow-hidden border-b border-white/[0.07]">
                  {project.thumbnail_url ? (
                    <img
                      src={api.resolveMediaUrl(project.thumbnail_url)}
                      alt={project.title || project.topic}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-[#7A8496]">
                      {project.status === "processing" || project.status === "queued" ? (
                        <Loader2 className="w-7 h-7 animate-spin text-amber-400" />
                      ) : (
                        <Film className="w-7 h-7" />
                      )}
                      <span className="font-mono text-[11px]">{project.stage || project.status}</span>
                    </div>
                  )}

                  <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
                    <StatusBadge project={project} />
                  </div>

                  <div className="absolute bottom-2.5 right-2.5 flex items-center gap-1.5">
                    <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-black/80 text-white">
                      {project.aspect_ratio}
                    </span>
                    {project.duration_seconds > 0 && (
                      <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-black/80 text-white inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {formatDuration(project.duration_seconds)}
                      </span>
                    )}
                  </div>
                </div>

                {/* Card Meta */}
                <div className="p-4 space-y-2">
                  <h3 className="text-sm font-semibold text-white line-clamp-2 leading-snug">
                    {project.title || project.topic}
                  </h3>
                  <div className="flex items-center justify-between text-[11px] text-[#8C95A6]">
                    <span>{formatDate(project.created_at)}</span>
                    <span className="font-mono uppercase">{project.visibility || "private"}</span>
                  </div>

                  {project.youtube_url && (
                    <a
                      href={project.youtube_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400 hover:text-emerald-300 pt-1"
                    >
                      <Youtube className="w-3.5 h-3.5" />
                      <span>Buka Video YouTube Live</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              </div>

              {/* Card Actions */}
              <div className="px-4 pb-4 pt-2 flex items-center gap-2 border-t border-white/[0.06]">
                <button
                  type="button"
                  disabled={project.status !== "ready"}
                  onClick={() => onSelectProject(project)}
                  className="flex-1 studio-btn-primary inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{project.publish_status === "published" ? "Kelola / Info" : "Edit & Publish"}</span>
                </button>

                {project.status === "ready" && project.video_url && (
                  <a
                    href={api.getDownloadUrl(project)}
                    target="_blank"
                    rel="noreferrer"
                    download
                    className="p-2 rounded-lg bg-[#1A202B] hover:bg-[#252D3D] text-[#CBD2DC] hover:text-white border border-white/[0.08]"
                    title="Download MP4"
                  >
                    <Download className="w-4 h-4" />
                  </a>
                )}

                <button
                  type="button"
                  disabled={deletingId === project.id}
                  onClick={() => handleDelete(project)}
                  className="p-2 rounded-lg bg-[#1A202B] hover:bg-red-500/20 text-[#9AA3B2] hover:text-red-300 border border-white/[0.08]"
                  title="Hapus Proyek"
                >
                  {deletingId === project.id ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Trash2 className="w-4 h-4" />
                  )}
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Metadata Editor & 1-Click Publish Drawer Modal */}
      {selectedProject && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
          <div className="studio-panel w-full max-w-4xl rounded-2xl overflow-hidden my-auto max-h-[92vh] flex flex-col">
            {/* Drawer Header */}
            <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between gap-4 bg-[#0E1117]">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Youtube className="w-5 h-5 text-[#E53935] shrink-0" />
                  <h2 className="text-base font-bold text-white truncate">
                    Editor Metadata & 1-Click Publish YouTube
                  </h2>
                </div>
                <p className="text-xs text-[#8C95A6] mt-0.5 truncate">
                  {selectedProject.resolution || selectedProject.aspect_ratio} •{" "}
                  {formatDuration(selectedProject.duration_seconds)} • {selectedProject.file_size_mb || 0} MB
                </p>
              </div>
              <button
                type="button"
                onClick={() => onSelectProject(null)}
                className="p-2 rounded-lg text-[#9AA3B2] hover:text-white hover:bg-white/[0.06]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Drawer Content */}
            <div className="p-5 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Video Preview Column */}
              <div className="lg:col-span-5 space-y-4">
                <div
                  className={`mx-auto rounded-xl overflow-hidden bg-black border border-white/[0.1] ${
                    selectedProject.aspect_ratio === "9:16"
                      ? "max-w-[260px] aspect-[9/16]"
                      : "w-full aspect-video"
                  }`}
                >
                  {selectedProject.video_url ? (
                    <video
                      key={selectedProject.video_url}
                      src={api.resolveMediaUrl(selectedProject.video_url)}
                      poster={api.resolveMediaUrl(selectedProject.thumbnail_url)}
                      controls
                      playsInline
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-[#7A8496]">
                      <Play className="w-8 h-8" />
                    </div>
                  )}
                </div>

                {/* Upload Progress Bar */}
                {(publishing || uploadPct > 0) && (
                  <div className="rounded-lg bg-[#0D1016] border border-white/[0.08] p-3 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#CBD2DC] font-medium">
                        {publishing ? "Mengirim ke jalur Publish..." : "Status Publish"}
                      </span>
                      <span className="font-mono text-white">{uploadPct}%</span>
                    </div>
                    <div className="h-2 rounded-full bg-white/[0.07] overflow-hidden">
                      <div
                        className={`h-full transition-all duration-300 ${
                          uploadPct >= 100 ? "bg-emerald-500" : "bg-[#E53935]"
                        }`}
                        style={{ width: `${uploadPct}%` }}
                      />
                    </div>
                  </div>
                )}

                {selectedProject.youtube_url && (
                  <a
                    href={selectedProject.youtube_url}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center justify-center gap-2 w-full py-2.5 px-4 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-xs font-semibold transition-colors"
                  >
                    <Youtube className="w-4 h-4" />
                    <span>Tonton Video YouTube Live</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}

                <a
                  href={api.getDownloadUrl(selectedProject)}
                  target="_blank"
                  rel="noreferrer"
                  download
                  className="flex items-center justify-center gap-2 w-full py-2.5 px-4 rounded-lg bg-[#1A202B] hover:bg-[#232B3A] text-white border border-white/[0.09] text-xs font-semibold transition-colors"
                >
                  <Download className="w-4 h-4" />
                  <span>Download MP4</span>
                </a>
              </div>

              {/* Metadata & Zero-GCP Publish Controls Column */}
              <div className="lg:col-span-7 space-y-4">
                {feedback.text && (
                  <div
                    className={`flex items-start gap-2.5 p-3 rounded-lg text-xs border ${
                      feedback.type === "error"
                        ? "bg-red-500/10 border-red-500/30 text-red-200"
                        : "bg-emerald-500/10 border-emerald-500/30 text-emerald-200"
                    }`}
                  >
                    {feedback.type === "error" ? (
                      <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    )}
                    <span>{feedback.text}</span>
                  </div>
                )}

                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <label htmlFor="pub-title" className="font-semibold text-white">
                      Judul YouTube
                    </label>
                    <span className="font-mono text-[#8C95A6]">{title.length}/100</span>
                  </div>
                  <input
                    id="pub-title"
                    type="text"
                    maxLength={100}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="studio-input w-full rounded-lg px-3 py-2 text-sm"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="pub-desc" className="text-xs font-semibold text-white block">
                    Deskripsi YouTube
                  </label>
                  <textarea
                    id="pub-desc"
                    rows={4}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className="studio-input w-full rounded-lg px-3 py-2 text-xs leading-relaxed"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="pub-tags" className="text-xs font-semibold text-white block">
                    Tags SEO (pisahkan dengan koma)
                  </label>
                  <input
                    id="pub-tags"
                    type="text"
                    value={tagsText}
                    onChange={(e) => setTagsText(e.target.value)}
                    placeholder="edukasi, fakta unik, Shorts, youtube"
                    className="studio-input w-full rounded-lg px-3 py-2 text-xs"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label htmlFor="pub-category" className="text-xs font-semibold text-white block">
                      Kategori
                    </label>
                    <select
                      id="pub-category"
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      className="studio-input w-full rounded-lg px-3 py-2 text-xs"
                    >
                      {YOUTUBE_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="pub-visibility" className="text-xs font-semibold text-white block">
                      Visibilitas YouTube
                    </label>
                    <select
                      id="pub-visibility"
                      value={visibility}
                      onChange={(e) => setVisibility(e.target.value)}
                      className="studio-input w-full rounded-lg px-3 py-2 text-xs"
                    >
                      <option value="public">Public (Langsung Tayang)</option>
                      <option value="unlisted">Unlisted (Hanya via Link)</option>
                      <option value="private">Private (Draft Pribadi)</option>
                    </select>
                  </div>
                </div>

                {/* Zero-Google-Cloud Publish Channel Selector */}
                <div className="space-y-2 pt-2 border-t border-white/[0.07]">
                  <div className="text-xs font-semibold text-white">
                    Jalur 1-Click Publish (Tanpa Google Cloud)
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {PUBLISH_CHANNELS.map((ch) => (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => setPublishChannel(ch.id)}
                        className={`p-2.5 rounded-lg border text-left transition-colors ${
                          publishChannel === ch.id
                            ? "bg-[#1D2330] border-[#E53935]/70 text-white"
                            : "bg-[#0D1016] border-white/[0.08] text-[#9AA3B2] hover:text-white"
                        }`}
                      >
                        <div className="text-xs font-semibold">{ch.shortLabel}</div>
                        <div className="text-[10px] text-[#8C95A6] mt-0.5">{ch.badge}</div>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Optional Manual Live Link Attachment */}
                <div className="space-y-1.5">
                  <label htmlFor="pub-yt-url" className="text-[11px] font-medium text-[#8C95A6] block">
                    Link Video YouTube Live (terisi otomatis / bisa tempel manual)
                  </label>
                  <input
                    id="pub-yt-url"
                    type="url"
                    value={manualYoutubeUrl}
                    onChange={(e) => setManualYoutubeUrl(e.target.value)}
                    placeholder="https://youtu.be/..."
                    className="studio-input w-full rounded-lg px-3 py-2 text-xs font-mono"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2.5 pt-3 border-t border-white/[0.08]">
                  <button
                    type="button"
                    onClick={handleSaveMetadata}
                    disabled={savingMeta}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg text-xs font-semibold bg-[#1B202B] hover:bg-[#252D3D] text-white border border-white/[0.09]"
                  >
                    {savingMeta ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                    <span>Simpan Metadata</span>
                  </button>

                  <button
                    id="btn-publish-youtube"
                    type="button"
                    onClick={handlePublishOneClick}
                    disabled={publishing}
                    className="studio-btn-primary inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-xs"
                  >
                    {publishing ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Youtube className="w-4 h-4" />
                    )}
                    <span>Publish to YouTube (1-Click)</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
