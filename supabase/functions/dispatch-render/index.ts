import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { corsHeaders, jsonResponse } from "../_shared/cors.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return jsonResponse({ error: "Autentikasi dibutuhkan." }, 401);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const {
      data: { user },
      error: userError,
    } = await userClient.auth.getUser();
    if (userError || !user) {
      return jsonResponse({ error: "Sesi tidak valid. Silakan login kembali." }, 401);
    }

    const body = await req.json();
    const isBatch = Array.isArray(body.topics) && body.topics.length > 0;
    const topics: string[] = isBatch
      ? body.topics.map((t: string) => String(t).trim()).filter(Boolean)
      : [String(body.topic ?? "").trim()].filter(Boolean);

    if (topics.length === 0) {
      return jsonResponse({ error: "Topik video tidak boleh kosong." }, 400);
    }

    const batchId = isBatch ? `batch_${crypto.randomUUID().slice(0, 8)}` : "";
    const nowIso = new Date().toISOString();

    const rowsToInsert = topics.map((topic) => ({
      user_id: user.id,
      topic,
      title: topic.slice(0, 95),
      aspect_ratio: body.aspect_ratio === "16:9" ? "16:9" : "9:16",
      visual_style: ["cinematic", "stopmotion", "educational"].includes(body.visual_style)
        ? body.visual_style
        : "cinematic",
      voice: String(body.voice || "id-ID-ArdiNeural"),
      speech_rate: Math.max(-35, Math.min(45, Number(body.speech_rate ?? 0))),
      duration_target: Math.max(15, Math.min(300, Number(body.duration_target ?? 60))),
      bgm_track: String(body.bgm_track || "lofi_chill"),
      bgm_volume: Math.max(0, Math.min(1, Number(body.bgm_volume ?? 0.22))),
      language: String(body.language || "id"),
      visibility: ["public", "unlisted", "private"].includes(body.visibility) ? body.visibility : "private",
      auto_publish: Boolean(body.auto_publish),
      batch_id: batchId,
      status: "queued",
      stage: "queued",
      progress: 4,
      status_message: "Memicu GitHub Actions cloud render worker...",
      logs: [
        {
          timestamp: nowIso,
          stage: "queued",
          progress: 4,
          message: "Proyek dibuat di Supabase & antrean GitHub Actions dipicu.",
        },
      ],
    }));

    const { data: inserted, error: insertError } = await userClient
      .from("video_projects")
      .insert(rowsToInsert)
      .select();

    if (insertError || !inserted) {
      return jsonResponse({ error: insertError?.message || "Gagal menyimpan proyek." }, 500);
    }

    // Trigger GitHub Actions render-video.yml workflow
    const ghOwner = Deno.env.get("GITHUB_OWNER") || "pendidikan-kesetaraan";
    const ghRepo = Deno.env.get("GITHUB_REPO") || "automakevideo";
    const ghBranch = Deno.env.get("GITHUB_BRANCH") || "main";
    const ghPat = Deno.env.get("GITHUB_PAT") || "";

    let dispatchOk = false;
    let dispatchNote = "";

    if (ghPat) {
      const dispatchInputs = isBatch
        ? { batch_id: batchId, project_id: "" }
        : { project_id: String(inserted[0].id), batch_id: "" };

      const ghResp = await fetch(
        `https://api.github.com/repos/${ghOwner}/${ghRepo}/actions/workflows/render-video.yml/dispatches`,
        {
          method: "POST",
          headers: {
            Accept: "application/vnd.github+json",
            Authorization: `Bearer ${ghPat}`,
            "X-GitHub-Api-Version": "2022-11-28",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ ref: ghBranch, inputs: dispatchInputs }),
        },
      );

      if (ghResp.status === 204 || ghResp.ok) {
        dispatchOk = true;
        dispatchNote = `GitHub Actions (${ghOwner}/${ghRepo}) berhasil dipicu.`;
      } else {
        const errTxt = await ghResp.text();
        dispatchNote = `GitHub dispatch HTTP ${ghResp.status}: ${errTxt.slice(0, 180)}`;
      }
    } else {
      dispatchNote =
        "GITHUB_PAT belum disetel di Supabase Edge Secrets — proyek masuk antrean 'queued' (jalankan workflow manual atau pasang GITHUB_PAT).";
    }

    return jsonResponse({
      dispatched: dispatchOk,
      dispatch_note: dispatchNote,
      batch_id: batchId,
      project: isBatch ? undefined : inserted[0],
      projects: inserted,
    });
  } catch (err) {
    return jsonResponse({ error: String(err) }, 500);
  }
});
