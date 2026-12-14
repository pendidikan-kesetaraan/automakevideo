import { DEFAULT_BGM_TRACKS, VOICE_OPTIONS, YOUTUBE_CATEGORIES } from "./constants";
import { getSupabaseClient, getSupabaseConfig } from "./supabase";

const MODE_KEY = "autotube_runtime_mode";
const LOCAL_URL_KEY = "autotube_local_api_url";

export function getDefaultMode() {
  const saved = localStorage.getItem(MODE_KEY);
  if (saved === "cloud" || saved === "local") return saved;
  const sb = getSupabaseConfig();
  if (sb.url && sb.key) return "cloud";
  return "local";
}

export function setRuntimeMode(mode) {
  localStorage.setItem(MODE_KEY, mode);
}

export function getLocalApiBase() {
  return (localStorage.getItem(LOCAL_URL_KEY) || import.meta.env.VITE_LOCAL_API_URL || "").replace(/\/+$/, "");
}

export function setLocalApiBase(url) {
  const cleaned = (url || "").trim().replace(/\/+$/, "");
  if (cleaned) localStorage.setItem(LOCAL_URL_KEY, cleaned);
  else localStorage.removeItem(LOCAL_URL_KEY);
}

async function localFetch(path, options = {}) {
  const base = getLocalApiBase();
  const resp = await fetch(`${base}${path}`, options);
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(data.detail || data.error || `HTTP ${resp.status}`);
  }
  return data;
}

async function invokeEdgeFunction(name, body = {}) {
  const sb = getSupabaseClient();
  if (!sb) throw new Error("Supabase belum dikonfigurasi.");
  const { data, error } = await sb.functions.invoke(name, { body });
  if (error) {
    throw new Error(error.message || `Edge Function '${name}' gagal dijalankan.`);
  }
  if (data?.error) {
    throw new Error(data.error);
  }
  return data;
}

export function createStudioApi(mode) {
  const isCloud = mode === "cloud";

  return {
    mode,
    isCloud,

    async getHealth() {
      if (isCloud) {
        const sb = getSupabaseClient();
        const cfg = getSupabaseConfig();
        return {
          status: sb ? "ok" : "needs_config",
          mode: "cloud_supabase_github_actions",
          ffmpeg: {
            available: true,
            version: "GitHub Actions Cloud Runner (Ubuntu + FFmpeg 6+)",
          },
          voices: VOICE_OPTIONS,
          bgm_tracks: DEFAULT_BGM_TRACKS,
          categories: YOUTUBE_CATEGORIES,
          supabase_url: cfg.url,
          github_repo: `${import.meta.env.VITE_GITHUB_OWNER || "pendidikan-kesetaraan"}/${import.meta.env.VITE_GITHUB_REPO || "automakevideo"}`,
        };
      }
      return localFetch("/api/health");
    },

    async getViralIdeas(payload) {
      if (isCloud) {
        return invokeEdgeFunction("viral-ideas", payload);
      }
      return localFetch("/api/ideas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
    },

    async listProjects() {
      if (isCloud) {
        const sb = getSupabaseClient();
        if (!sb) return { projects: [] };
        const { data, error } = await sb
          .from("video_projects")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(100);
        if (error) throw new Error(error.message);
        return { projects: data || [] };
      }
      return localFetch("/api/projects");
    },

    async getProject(id) {
      if (isCloud) {
        const sb = getSupabaseClient();
        if (!sb) throw new Error("Supabase belum dikonfigurasi.");
        const { data, error } = await sb.from("video_projects").select("*").eq("id", id).single();
        if (error) throw new Error(error.message);
        return data;
      }
      return localFetch(`/api/projects/${id}`);
    },

    async createProject(payload) {
      if (isCloud) {
        const res = await invokeEdgeFunction("dispatch-render", payload);
        return { ...(res.project || res.projects?.[0]), _dispatch_note: res.dispatch_note };
      }
      return localFetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
    },

    async createBatchProjects(payload) {
      if (isCloud) {
        return invokeEdgeFunction("dispatch-render", payload);
      }
      return localFetch("/api/projects/batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
    },

    async updateProject(id, patch) {
      if (isCloud) {
        const sb = getSupabaseClient();
        if (!sb) throw new Error("Supabase belum dikonfigurasi.");
        const { data, error } = await sb
          .from("video_projects")
          .update(patch)
          .eq("id", id)
          .select()
          .single();
        if (error) throw new Error(error.message);
        return data;
      }
      return localFetch(`/api/projects/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
    },

    async deleteProject(id) {
      if (isCloud) {
        const sb = getSupabaseClient();
        if (!sb) throw new Error("Supabase belum dikonfigurasi.");
        const { error } = await sb.from("video_projects").delete().eq("id", id);
        if (error) throw new Error(error.message);
        return { deleted: true, id };
      }
      return localFetch(`/api/projects/${id}`, { method: "DELETE" });
    },

    async publishProject(id, payload) {
      if (isCloud) {
        return invokeEdgeFunction("publish-youtube", { project_id: id, ...payload });
      }
      return localFetch(`/api/projects/${id}/publish`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
    },

    async uploadCustomBgm(file) {
      if (isCloud) {
        const sb = getSupabaseClient();
        if (!sb) throw new Error("Supabase belum dikonfigurasi.");
        const { data: userData } = await sb.auth.getUser();
        if (!userData?.user) throw new Error("Silakan login untuk mengunggah BGM.");
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]+/g, "_");
        const path = `bgm/${userData.user.id}/${safeName}`;
        const { error } = await sb.storage.from("autotube-media").upload(path, file, {
          contentType: "audio/mpeg",
          upsert: true,
        });
        if (error) throw new Error(error.message);
        const { data: pub } = sb.storage.from("autotube-media").getPublicUrl(path);
        return { id: pub.publicUrl, name: `${safeName} (Upload)` };
      }
      const fd = new FormData();
      fd.append("file", file);
      return localFetch("/api/bgm/upload", { method: "POST", body: fd });
    },

    async getSettings() {
      if (isCloud) {
        const sb = getSupabaseClient();
        if (!sb) return {};
        const { data: userData } = await sb.auth.getUser();
        if (!userData?.user) return {};
        const { data } = await sb
          .from("studio_settings")
          .select("*")
          .eq("user_id", userData.user.id)
          .maybeSingle();
        return data || {
          default_publish_channel: "zapier_sheets",
          google_sheets_bridge_url: "",
          zapier_webhook_url: "",
          youtube_channel_name: "",
          youtube_channel_handle: "",
        };
      }
      return localFetch("/api/settings");
    },

    async saveSettings(payload) {
      if (isCloud) {
        const sb = getSupabaseClient();
        if (!sb) throw new Error("Supabase belum dikonfigurasi.");
        const { data: userData } = await sb.auth.getUser();
        if (!userData?.user) throw new Error("Silakan login terlebih dahulu.");
        const row = {
          user_id: userData.user.id,
          default_publish_channel: payload.default_publish_channel || "zapier_sheets",
          google_sheets_bridge_url: payload.google_sheets_bridge_url || "",
          zapier_webhook_url: payload.zapier_webhook_url || "",
          youtube_channel_name: payload.youtube_channel_name || "",
          youtube_channel_handle: payload.youtube_channel_handle || "",
        };
        const { data, error } = await sb
          .from("studio_settings")
          .upsert(row, { onConflict: "user_id" })
          .select()
          .single();
        if (error) throw new Error(error.message);
        return { saved: true, settings: data };
      }
      return localFetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
    },

    async testConnections() {
      if (isCloud) {
        return invokeEdgeFunction("test-connections", {});
      }
      return localFetch("/api/settings/test", { method: "POST" });
    },

    getDownloadUrl(project) {
      if (isCloud) return project.video_url;
      const base = getLocalApiBase();
      return `${base}/api/projects/${project.id}/download`;
    },

    resolveMediaUrl(url) {
      if (!url) return "";
      if (url.startsWith("http://") || url.startsWith("https://")) return url;
      const base = getLocalApiBase();
      return `${base}${url}`;
    },
  };
}
