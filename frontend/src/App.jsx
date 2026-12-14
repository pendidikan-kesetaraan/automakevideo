import React, { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle } from "lucide-react";
import AuthGate from "./components/AuthGate";
import BatchQueue from "./components/BatchQueue";
import SettingsPanel from "./components/SettingsPanel";
import Sidebar from "./components/Sidebar";
import StudioCreator from "./components/StudioCreator";
import VideoGallery from "./components/VideoGallery";
import { createStudioApi, getDefaultMode, getSheetsApiUrl, setRuntimeMode } from "./lib/api";
import { DEFAULT_BGM_TRACKS } from "./lib/constants";
import { getSupabaseClient } from "./lib/supabase";

export default function App() {
  const [mode, setMode] = useState(getDefaultMode);
  const [activeTab, setActiveTab] = useState(() =>
    getDefaultMode() === "sheets" && !getSheetsApiUrl() ? "settings" : "studio",
  );
  const [session, setSession] = useState(null);
  const [authChecked, setAuthChecked] = useState(false);

  const [health, setHealth] = useState(null);
  const [bgmTracks, setBgmTracks] = useState(DEFAULT_BGM_TRACKS);
  const [projects, setProjects] = useState([]);
  const [activeProjectId, setActiveProjectId] = useState(null);
  const [publisherProject, setPublisherProject] = useState(null);
  const [settings, setSettings] = useState({});
  const [backendWarning, setBackendWarning] = useState("");

  const api = useMemo(() => createStudioApi(mode), [mode]);

  // Supabase Auth listener for Cloud Mode
  useEffect(() => {
    if (mode !== "cloud") {
      setAuthChecked(true);
      return;
    }
    const sb = getSupabaseClient();
    if (!sb) {
      setSession(null);
      setAuthChecked(true);
      return;
    }
    let mounted = true;
    sb.auth.getSession().then(({ data }) => {
      if (mounted) {
        setSession(data.session || null);
        setAuthChecked(true);
      }
    });
    const {
      data: { subscription },
    } = sb.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession || null);
    });
    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [mode]);

  const refreshData = useCallback(async () => {
    if (mode === "cloud" && !session) return;
    if (mode === "sheets" && !getSheetsApiUrl()) {
      setBackendWarning(
        "Mode Google Sheets aktif! Tempel URL Web App Google Apps Script dari Spreadsheet 'AutoTube Studio Database' di menu Pengaturan API di bawah ini.",
      );
      setProjects([]);
      return;
    }
    try {
      const [h, projRes, cfgRes] = await Promise.all([
        api.getHealth().catch(() => null),
        api.listProjects(),
        api.getSettings().catch(() => ({})),
      ]);
      if (h) {
        setHealth(h);
        if (h.bgm_tracks?.length) setBgmTracks(h.bgm_tracks);
        if (h.ffmpeg && !h.ffmpeg.available) {
          setBackendWarning(`FFmpeg belum terpasang: ${h.ffmpeg.install_hint}`);
        } else {
          setBackendWarning("");
        }
      } else if (mode === "local") {
        setBackendWarning(
          "Backend FastAPI lokal belum aktif di port 8000. Jalankan backend atau beralih ke Google Sheets Cloud di Settings.",
        );
      }
      const list = projRes?.projects || [];
      setProjects(list);
      if (cfgRes) setSettings(cfgRes);
    } catch (err) {
      setBackendWarning(
        mode === "sheets"
          ? `Gagal terhubung ke Google Sheets API (${err.message}). Periksa URL Web App Apps Script di Settings.`
          : `Tidak dapat terhubung ke backend lokal (${err.message}). Jalankan FastAPI atau pilih Mode Google Sheets di Settings.`,
      );
    }
  }, [api, mode, session]);

  useEffect(() => {
    refreshData();
  }, [refreshData]);

  // Realtime updates: Supabase Realtime in Cloud Mode, fast polling in Google Sheets & Local Mode
  useEffect(() => {
    if (mode === "cloud") {
      const sb = getSupabaseClient();
      if (!sb || !session) return;
      const channel = sb
        .channel("autotube-projects-live")
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "video_projects" },
          (payload) => {
            if (payload.eventType === "DELETE") {
              setProjects((prev) => prev.filter((p) => p.id !== payload.old.id));
              return;
            }
            const next = payload.new;
            setProjects((prev) => {
              const exists = prev.some((p) => p.id === next.id);
              if (exists) return prev.map((p) => (p.id === next.id ? next : p));
              return [next, ...prev];
            });
            setPublisherProject((cur) => (cur && cur.id === next.id ? next : cur));
          },
        )
        .subscribe();

      return () => {
        sb.removeChannel(channel);
      };
    }

    const hasActiveJobs = projects.some((p) => p.status === "queued" || p.status === "processing");
    if (!hasActiveJobs) return;
    const pollInterval = mode === "sheets" ? 3500 : 1800;
    const timer = setInterval(() => {
      api
        .listProjects()
        .then((res) => {
          const list = res.projects || [];
          setProjects(list);
          setPublisherProject((cur) => {
            if (!cur) return null;
            return list.find((p) => p.id === cur.id) || cur;
          });
        })
        .catch(() => {});
    }, pollInterval);
    return () => clearInterval(timer);
  }, [mode, session, projects, api]);

  const activeProject = useMemo(() => {
    if (activeProjectId) {
      return projects.find((p) => p.id === activeProjectId) || null;
    }
    return projects[0] || null;
  }, [projects, activeProjectId]);

  const readyCount = useMemo(() => projects.filter((p) => p.status === "ready").length, [projects]);
  const processingCount = useMemo(
    () => projects.filter((p) => p.status === "queued" || p.status === "processing").length,
    [projects],
  );

  function handleChangeMode(nextMode) {
    setRuntimeMode(nextMode);
    setMode(nextMode);
    setBackendWarning("");
  }

  async function handleSignOut() {
    const sb = getSupabaseClient();
    if (sb) await sb.auth.signOut();
    setSession(null);
  }

  function handleProjectCreated(created) {
    if (!created) return;
    setProjects((prev) => [created, ...prev.filter((p) => p.id !== created.id)]);
    setActiveProjectId(created.id);
  }

  function handleBatchCreated(createdList) {
    if (!createdList?.length) return;
    setProjects((prev) => {
      const ids = new Set(createdList.map((c) => c.id));
      return [...createdList, ...prev.filter((p) => !ids.has(p.id))];
    });
    setActiveProjectId(createdList[0].id);
  }

  function handleProjectUpdated(updated) {
    if (!updated) return;
    setProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    setPublisherProject((cur) => (cur && cur.id === updated.id ? updated : cur));
  }

  function handleProjectDeleted(deletedId) {
    setProjects((prev) => prev.filter((p) => p.id !== deletedId));
    if (activeProjectId === deletedId) setActiveProjectId(null);
    if (publisherProject?.id === deletedId) setPublisherProject(null);
  }

  if (mode === "cloud" && authChecked && !session) {
    return (
      <AuthGate
        onAuthenticated={(sess) => setSession(sess)}
        onSwitchToLocal={() => handleChangeMode("local")}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#090B0E] text-[#F3F5F7] flex flex-col lg:flex-row">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        mode={mode}
        readyCount={readyCount}
        processingCount={processingCount}
        userEmail={session?.user?.email || ""}
        onSignOut={handleSignOut}
        channelName={settings.youtube_channel_name || ""}
      />

      <main className="flex-1 min-w-0 px-4 sm:px-6 lg:px-8 py-6 pb-24 lg:pb-10 max-w-[1440px] mx-auto w-full space-y-5">
        {backendWarning && (
          <div className="flex items-start gap-3 p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <span>{backendWarning}</span>
          </div>
        )}

        {activeTab === "studio" && (
          <StudioCreator
            api={api}
            bgmTracks={bgmTracks}
            onBgmTracksChange={setBgmTracks}
            activeProject={activeProject}
            onProjectCreated={handleProjectCreated}
            onOpenPublisher={(proj) => {
              setPublisherProject(proj);
              setActiveTab("gallery");
            }}
          />
        )}

        {activeTab === "batch" && (
          <BatchQueue
            api={api}
            bgmTracks={bgmTracks}
            projects={projects}
            onBatchCreated={handleBatchCreated}
            onInspectProject={(proj) => {
              setPublisherProject(proj);
              setActiveTab("gallery");
            }}
          />
        )}

        {activeTab === "gallery" && (
          <VideoGallery
            api={api}
            projects={projects}
            selectedProject={publisherProject}
            defaultPublishChannel={settings.default_publish_channel || "zapier_sheets"}
            onSelectProject={setPublisherProject}
            onProjectUpdated={handleProjectUpdated}
            onProjectDeleted={handleProjectDeleted}
          />
        )}

        {activeTab === "settings" && (
          <SettingsPanel
            api={api}
            mode={mode}
            health={health}
            onChangeMode={handleChangeMode}
            onSettingsUpdated={setSettings}
          />
        )}
      </main>
    </div>
  );
}
