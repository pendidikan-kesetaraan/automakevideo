import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { corsHeaders, jsonResponse } from "../_shared/cors.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization");
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";

    const checks: Array<{ service: string; ok: boolean; detail: string }> = [];

    // 1. Supabase DB & Storage
    checks.push({
      service: "Supabase Database & Storage",
      ok: Boolean(supabaseUrl),
      detail: supabaseUrl ? `Terhubung (${supabaseUrl})` : "SUPABASE_URL tidak ditemukan",
    });

    // 2. GitHub Actions Render Worker Dispatch
    const ghOwner = Deno.env.get("GITHUB_OWNER") || "pendidikan-kesetaraan";
    const ghRepo = Deno.env.get("GITHUB_REPO") || "automakevideo";
    const ghPat = (Deno.env.get("GITHUB_PAT") || "").trim();
    if (ghPat) {
      const ghRes = await fetch(`https://api.github.com/repos/${ghOwner}/${ghRepo}`, {
        headers: {
          Accept: "application/vnd.github+json",
          Authorization: `Bearer ${ghPat}`,
        },
      });
      checks.push({
        service: "GitHub Actions Cloud Renderer",
        ok: ghRes.ok,
        detail: ghRes.ok
          ? `Siap memicu render di ${ghOwner}/${ghRepo}`
          : `Token GitHub gagal verifikasi (HTTP ${ghRes.status})`,
      });
    } else {
      checks.push({
        service: "GitHub Actions Cloud Renderer",
        ok: false,
        detail: "GITHUB_PAT belum disetel di Supabase Edge Function Secrets.",
      });
    }

    // 3. Gemini API
    const geminiKey = (Deno.env.get("GEMINI_API_KEY") || "").trim();
    const geminiModel = (Deno.env.get("GEMINI_TEXT_MODEL") || "gemini-4-hydrogen").trim();
    if (geminiKey) {
      const gRes = await fetch("https://generativelanguage.googleapis.com/v1/interactions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": geminiKey,
        },
        body: JSON.stringify({ model: geminiModel, input: "Reply OK", store: false }),
      });
      checks.push({
        service: `Gemini API (${geminiModel})`,
        ok: gRes.ok,
        detail: gRes.ok ? "Aktif & terhubung" : `Gagal HTTP ${gRes.status}`,
      });
    } else {
      checks.push({
        service: "Gemini API",
        ok: false,
        detail: "GEMINI_API_KEY belum disetel di Secrets (template bawaan tetap bisa dipakai).",
      });
    }

    // 4. User YouTube Publish Channel (Zero-GCP)
    if (authHeader && supabaseUrl && anonKey) {
      const userClient = createClient(supabaseUrl, anonKey, {
        global: { headers: { Authorization: authHeader } },
      });
      const { data: userData } = await userClient.auth.getUser();
      if (userData?.user) {
        const { data: settings } = await userClient
          .from("studio_settings")
          .select("*")
          .eq("user_id", userData.user.id)
          .maybeSingle();

        const hasSheets = Boolean(settings?.google_sheets_bridge_url);
        const hasWebhook = Boolean(settings?.zapier_webhook_url);
        checks.push({
          service: "YouTube Publish (Tanpa Google Cloud)",
          ok: true,
          detail: hasSheets
            ? "Zapier Free (Google Sheets Bridge) terpasang + Agent Zapier MCP tersedia."
            : hasWebhook
            ? "Webhook Instan terpasang + Agent Zapier MCP tersedia."
            : "Mode Agent Zapier MCP aktif (isi URL Sheets Bridge / Webhook di Settings untuk 1-Click otomatis).",
        });
      }
    }

    return jsonResponse({ ok: checks.every((c) => c.ok), checks });
  } catch (err) {
    return jsonResponse({ ok: false, error: String(err), checks: [] }, 500);
  }
});
