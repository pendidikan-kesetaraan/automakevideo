import { createClient } from "@supabase/supabase-js";

const STORAGE_URL_KEY = "autotube_supabase_url";
const STORAGE_ANON_KEY = "autotube_supabase_anon_key";

export function getSupabaseConfig() {
  const envUrl = (import.meta.env.VITE_SUPABASE_URL || "").trim();
  const envKey = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || "").trim();
  const savedUrl = (localStorage.getItem(STORAGE_URL_KEY) || "").trim();
  const savedKey = (localStorage.getItem(STORAGE_ANON_KEY) || "").trim();

  return {
    url: envUrl || savedUrl,
    key: envKey || savedKey,
    fromEnv: Boolean(envUrl && envKey),
  };
}

export function saveSupabaseConfig(url, key) {
  if (url) localStorage.setItem(STORAGE_URL_KEY, url.trim().replace(/\/+$/, ""));
  else localStorage.removeItem(STORAGE_URL_KEY);
  if (key) localStorage.setItem(STORAGE_ANON_KEY, key.trim());
  else localStorage.removeItem(STORAGE_ANON_KEY);
  _cachedClient = null;
}

let _cachedClient = null;

export function getSupabaseClient() {
  const { url, key } = getSupabaseConfig();
  if (!url || !key) return null;
  if (!_cachedClient) {
    _cachedClient = createClient(url, key, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
      },
    });
  }
  return _cachedClient;
}
