import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { corsHeaders, jsonResponse } from "../_shared/cors.ts";

const CATEGORY_MAP: Record<string, string> = {
  "Film & Animation": "1",
  "Autos & Vehicles": "2",
  Music: "10",
  "Pets & Animals": "15",
  Sports: "17",
  "Travel & Events": "19",
  Gaming: "20",
  "People & Blogs": "22",
  Comedy: "23",
  Entertainment: "24",
  "News & Politics": "25",
  "Howto & Style": "26",
  Education: "27",
  "Science & Technology": "28",
  "Nonprofits & Activism": "29",
};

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
      return jsonResponse({ error: "Sesi tidak valid." }, 401);
    }

    const body = await req.json();
    const projectId = String(body.project_id || "").trim();
    if (!projectId) {
      return jsonResponse({ error: "project_id wajib diisi." }, 400);
    }

    const { data: project, error: fetchErr } = await userClient
      .from("video_projects")
      .select("*")
      .eq("id", projectId)
      .single();

    if (fetchErr || !project) {
      return jsonResponse({ error: "Proyek video tidak ditemukan." }, 404);
    }
    if (project.status !== "ready" || !project.video_url) {
      return jsonResponse({ error: "Video belum selesai dirender." }, 400);
    }

    // Apply any edited metadata before publishing
    const metadataPatch: Record<string, unknown> = {};
    if (body.title !== undefined) metadataPatch.title = String(body.title).slice(0, 100);
    if (body.description !== undefined) metadataPatch.description = String(body.description);
    if (Array.isArray(body.tags)) metadataPatch.tags = body.tags;
    if (body.category !== undefined) metadataPatch.category = String(body.category);
    if (body.visibility !== undefined) metadataPatch.visibility = String(body.visibility);

    if (Object.keys(metadataPatch).length > 0) {
      await userClient.from("video_projects").update(metadataPatch).eq("id", projectId);
    }

    const merged = { ...project, ...metadataPatch };
    const { data: settings } = await userClient
      .from("studio_settings")
      .select("*")
      .eq("user_id", user.id)
      .maybeSingle();

    const channel = String(
      body.channel || settings?.default_publish_channel || Deno.env.get("DEFAULT_PUBLISH_CHANNEL") || "zapier_sheets",
    ).toLowerCase();

    const tagsArray = Array.isArray(merged.tags) ? merged.tags : [];
    const payload = {
      project_id: merged.id,
      title: String(merged.title || merged.topic).slice(0, 100),
      description: String(merged.description || ""),
      tags: tagsArray,
      tags_csv: tagsArray.join(", "),
      category: String(merged.category || "Education"),
      category_id: CATEGORY_MAP[String(merged.category || "Education")] || "27",
      visibility: String(merged.visibility || "private").toLowerCase(),
      aspect_ratio: String(merged.aspect_ratio || "9:16"),
      video_url: merged.video_url,
      thumbnail_url: merged.thumbnail_url || "",
      requested_at: new Date().toISOString(),
    };

    await userClient
      .from("video_projects")
      .update({ publish_status: "uploading", publish_progress: 40, publish_channel: channel })
      .eq("id", projectId);

    let resultStatus = "publish_requested";
    let youtubeUrl = "";
    let youtubeVideoId = "";
    let message = "";

    if (channel === "zapier_sheets") {
      const bridgeUrl = String(
        body.override_bridge_url || settings?.google_sheets_bridge_url || Deno.env.get("GOOGLE_SHEETS_BRIDGE_URL") || "",
      ).trim();
      if (!bridgeUrl) {
        return jsonResponse(
          { error: "URL Google Sheets Bridge belum diisi di Settings (atau pilih jalur Agent MCP / Webhook)." },
          400,
        );
      }
      const resp = await fetch(bridgeUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!resp.ok) {
        throw new Error(`Google Sheets Bridge HTTP ${resp.status}`);
      }
      resultStatus = "queued_zapier_free";
      message =
        "Berhasil masuk antrean Google Sheets! Zapier Free (Sheets -> YouTube Upload Video) akan mem-publish otomatis.";
    } else if (channel === "zapier_webhook") {
      const webhookUrl = String(
        body.override_webhook_url || settings?.zapier_webhook_url || Deno.env.get("ZAPIER_WEBHOOK_URL") || "",
      ).trim();
      if (!webhookUrl) {
        return jsonResponse({ error: "URL Webhook belum diisi di Settings." }, 400);
      }
      const resp = await fetch(webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!resp.ok) {
        throw new Error(`Webhook HTTP ${resp.status}`);
      }
      const parsed = await resp.json().catch(() => ({}));
      youtubeUrl = String(parsed.youtube_url || parsed.url || "");
      youtubeVideoId = String(parsed.youtube_video_id || parsed.video_id || "");
      resultStatus = youtubeUrl ? "published" : "queued_webhook";
      message = youtubeUrl
        ? "Video berhasil dipublish ke YouTube!"
        : "Webhook berhasil dipicu — video sedang di-upload ke YouTube.";
    } else if (channel === "agent_mcp") {
      resultStatus = "publish_requested";
      message =
        "Video ditandai SIAP PUBLISH via Agent (Zapier MCP). Kirim pesan ke Agent di chat untuk langsung upload ke YouTube!";
    } else {
      return jsonResponse({ error: `Channel tidak didukung: ${channel}` }, 400);
    }

    const { data: updated } = await userClient
      .from("video_projects")
      .update({
        publish_status: resultStatus,
        publish_channel: channel,
        publish_progress: 100,
        youtube_url: youtubeUrl,
        youtube_video_id: youtubeVideoId,
        status_message: message,
        error_message: "",
      })
      .eq("id", projectId)
      .select()
      .single();

    return jsonResponse({
      project: updated,
      publish_result: {
        status: resultStatus,
        publish_channel: channel,
        youtube_url: youtubeUrl,
        youtube_video_id: youtubeVideoId,
        message,
      },
    });
  } catch (err) {
    return jsonResponse({ error: String(err) }, 500);
  }
});
