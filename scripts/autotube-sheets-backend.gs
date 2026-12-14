/**
 * ==============================================================================
 * AutoTube Studio — Complete Google Sheets Serverless Backend (Apps Script)
 * 100% GRATIS • 0 Supabase • 0 VPS • 0 Google Cloud Console
 * ==============================================================================
 *
 * Cara Pasang (2 Menit):
 * 1. Buka Spreadsheet "AutoTube Studio Database" Anda.
 * 2. Klik menu: Extensions -> Apps Script.
 * 3. Hapus isi default lalu tempel SELURUH kode file ini, klik Save.
 * 4. (Opsional tapi disarankan) Buka Project Settings -> Script Properties, tambahkan:
 *    - GEMINI_API_KEY       : API key gratis dari https://aistudio.google.com/apikey
 *    - GITHUB_PAT           : GitHub Fine-grained / Classic PAT (izin Actions: Read & Write)
 *    - STUDIO_ACCESS_KEY    : PIN/password rahasia Anda sendiri (bebas, mis. "studio2026")
 *    (Anda juga bisa mengisinya nanti langsung lewat menu Settings di Web App!)
 * 5. Klik Deploy -> New deployment -> pilih tipe "Web app":
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 6. Salin Web App URL (https://script.google.com/macros/s/.../exec):
 *    - Tempel di AutoTube Studio Web App (Mode Google Sheets)
 *    - Dan simpan di GitHub Repository Secret bernama: SHEETS_API_URL
 *      (serta STUDIO_ACCESS_KEY jika Anda mengatur PIN).
 */

var PROJECTS_SHEET = "Projects";
var PUBLISH_QUEUE_SHEET = "PublishQueue";
var SETTINGS_SHEET = "Settings";

var PROJECT_HEADERS = [
  "id", "topic", "aspect_ratio", "visual_style", "voice", "speech_rate",
  "duration_target", "bgm_track", "bgm_volume", "language", "status", "stage",
  "progress", "status_message", "title", "description", "tags_json", "hashtags_json",
  "category", "visibility", "video_url", "thumbnail_url", "subtitle_url",
  "duration_seconds", "file_size_mb", "resolution", "publish_status",
  "publish_channel", "publish_progress", "youtube_url", "youtube_video_id",
  "auto_publish", "batch_id", "error_message", "logs_json", "created_at", "updated_at"
];

var PUBLISH_QUEUE_HEADERS = [
  "project_id", "title", "description", "tags", "category_id", "visibility",
  "video_url", "thumbnail_url", "status", "requested_at"
];

var YOUTUBE_CATEGORIES = {
  "Film & Animation": "1",
  "Autos & Vehicles": "2",
  "Music": "10",
  "Pets & Animals": "15",
  "Sports": "17",
  "Travel & Events": "19",
  "Gaming": "20",
  "People & Blogs": "22",
  "Comedy": "23",
  "Entertainment": "24",
  "News & Politics": "25",
  "Howto & Style": "26",
  "Education": "27",
  "Science & Technology": "28",
  "Nonprofits & Activism": "29"
};

function _jsonOut(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function _getProp(key, fallback) {
  var val = PropertiesService.getScriptProperties().getProperty(key);
  return (val !== null && val !== undefined && String(val).trim() !== "") ? String(val).trim() : (fallback || "");
}

function _setProp(key, val) {
  if (val === undefined || val === null) return;
  PropertiesService.getScriptProperties().setProperty(key, String(val).trim());
}

function _ensureSheets() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();

  var projSheet = ss.getSheetByName(PROJECTS_SHEET);
  if (!projSheet) {
    projSheet = ss.insertSheet(PROJECTS_SHEET);
  }
  if (projSheet.getLastRow() === 0) {
    projSheet.appendRow(PROJECT_HEADERS);
    projSheet.setFrozenRows(1);
  }

  var pubSheet = ss.getSheetByName(PUBLISH_QUEUE_SHEET);
  if (!pubSheet) {
    pubSheet = ss.insertSheet(PUBLISH_QUEUE_SHEET);
  }
  if (pubSheet.getLastRow() === 0) {
    pubSheet.appendRow(PUBLISH_QUEUE_HEADERS);
    pubSheet.setFrozenRows(1);
  }

  var setSheet = ss.getSheetByName(SETTINGS_SHEET);
  if (!setSheet) {
    setSheet = ss.insertSheet(SETTINGS_SHEET);
  }
  if (setSheet.getLastRow() === 0) {
    setSheet.appendRow(["key", "value"]);
    setSheet.appendRow(["default_publish_channel", "zapier_sheets"]);
    setSheet.appendRow(["youtube_channel_name", ""]);
    setSheet.appendRow(["youtube_channel_handle", ""]);
    setSheet.appendRow(["zapier_webhook_url", ""]);
    setSheet.appendRow(["github_owner", "pendidikan-kesetaraan"]);
    setSheet.appendRow(["github_repo", "automakevideo"]);
    setSheet.appendRow(["github_branch", "main"]);
    setSheet.setFrozenRows(1);
  }

  return { ss: ss, projSheet: projSheet, pubSheet: pubSheet, setSheet: setSheet };
}

function _readSettingsMap(setSheet) {
  var map = {
    default_publish_channel: "zapier_sheets",
    youtube_channel_name: "",
    youtube_channel_handle: "",
    zapier_webhook_url: "",
    github_owner: "pendidikan-kesetaraan",
    github_repo: "automakevideo",
    github_branch: "main"
  };
  var lastRow = setSheet.getLastRow();
  if (lastRow < 2) return map;
  var values = setSheet.getRange(2, 1, lastRow - 1, 2).getValues();
  for (var i = 0; i < values.length; i++) {
    var k = String(values[i][0] || "").trim();
    if (k) map[k] = String(values[i][1] === undefined || values[i][1] === null ? "" : values[i][1]);
  }
  return map;
}

function _writeSettingsMap(setSheet, updates) {
  var current = _readSettingsMap(setSheet);
  var keys = Object.keys(updates);
  for (var i = 0; i < keys.length; i++) {
    var k = keys[i];
    if (updates[k] !== undefined && updates[k] !== null) {
      current[k] = String(updates[k]).trim();
    }
  }
  var allKeys = Object.keys(current);
  var rows = [["key", "value"]];
  for (var j = 0; j < allKeys.length; j++) {
    rows.push([allKeys[j], current[allKeys[j]]]);
  }
  setSheet.clearContents();
  setSheet.getRange(1, 1, rows.length, 2).setValues(rows);
  return current;
}

function _parseJsonSafe(val, fallback) {
  if (!val) return fallback;
  if (typeof val !== "string") return val;
  try {
    return JSON.parse(val);
  } catch (e) {
    return fallback;
  }
}

function _rowToProject(headers, row) {
  var obj = {};
  for (var i = 0; i < headers.length; i++) {
    obj[headers[i]] = row[i];
  }
  return {
    id: String(obj.id || ""),
    topic: String(obj.topic || ""),
    aspect_ratio: String(obj.aspect_ratio || "9:16"),
    visual_style: String(obj.visual_style || "cinematic"),
    voice: String(obj.voice || "id-ID-ArdiNeural"),
    speech_rate: Number(obj.speech_rate || 0),
    duration_target: Number(obj.duration_target || 60),
    bgm_track: String(obj.bgm_track || "lofi_chill"),
    bgm_volume: obj.bgm_volume === "" ? 0.22 : Number(obj.bgm_volume),
    language: String(obj.language || "id"),
    status: String(obj.status || "queued"),
    stage: String(obj.stage || "queued"),
    progress: Number(obj.progress || 0),
    status_message: String(obj.status_message || ""),
    title: String(obj.title || ""),
    description: String(obj.description || ""),
    tags: _parseJsonSafe(obj.tags_json, []),
    hashtags: _parseJsonSafe(obj.hashtags_json, []),
    category: String(obj.category || "Education"),
    visibility: String(obj.visibility || "private"),
    video_url: String(obj.video_url || ""),
    thumbnail_url: String(obj.thumbnail_url || ""),
    subtitle_url: String(obj.subtitle_url || ""),
    duration_seconds: Number(obj.duration_seconds || 0),
    file_size_mb: Number(obj.file_size_mb || 0),
    resolution: String(obj.resolution || ""),
    publish_status: String(obj.publish_status || "not_ready"),
    publish_channel: String(obj.publish_channel || ""),
    publish_progress: Number(obj.publish_progress || 0),
    youtube_url: String(obj.youtube_url || ""),
    youtube_video_id: String(obj.youtube_video_id || ""),
    auto_publish: String(obj.auto_publish).toLowerCase() === "true" || obj.auto_publish === true,
    batch_id: String(obj.batch_id || ""),
    error_message: String(obj.error_message || ""),
    logs: _parseJsonSafe(obj.logs_json, []),
    created_at: String(obj.created_at || ""),
    updated_at: String(obj.updated_at || "")
  };
}

function _projectToRow(p) {
  return [
    p.id || "",
    p.topic || "",
    p.aspect_ratio || "9:16",
    p.visual_style || "cinematic",
    p.voice || "id-ID-ArdiNeural",
    Number(p.speech_rate || 0),
    Number(p.duration_target || 60),
    p.bgm_track || "lofi_chill",
    Number(p.bgm_volume !== undefined ? p.bgm_volume : 0.22),
    p.language || "id",
    p.status || "queued",
    p.stage || "queued",
    Number(p.progress || 0),
    p.status_message || "",
    p.title || "",
    p.description || "",
    JSON.stringify(Array.isArray(p.tags) ? p.tags : []),
    JSON.stringify(Array.isArray(p.hashtags) ? p.hashtags : []),
    p.category || "Education",
    p.visibility || "private",
    p.video_url || "",
    p.thumbnail_url || "",
    p.subtitle_url || "",
    Number(p.duration_seconds || 0),
    Number(p.file_size_mb || 0),
    p.resolution || "",
    p.publish_status || "not_ready",
    p.publish_channel || "",
    Number(p.publish_progress || 0),
    p.youtube_url || "",
    p.youtube_video_id || "",
    Boolean(p.auto_publish),
    p.batch_id || "",
    p.error_message || "",
    JSON.stringify(Array.isArray(p.logs) ? p.logs : []),
    p.created_at || new Date().toISOString(),
    p.updated_at || new Date().toISOString()
  ];
}

function _listProjects(projSheet) {
  var lastRow = projSheet.getLastRow();
  if (lastRow < 2) return [];
  var headers = projSheet.getRange(1, 1, 1, PROJECT_HEADERS.length).getValues()[0];
  var rows = projSheet.getRange(2, 1, lastRow - 1, PROJECT_HEADERS.length).getValues();
  var items = [];
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i][0] || "").trim()) {
      items.push(_rowToProject(headers, rows[i]));
    }
  }
  items.sort(function (a, b) {
    return String(b.created_at).localeCompare(String(a.created_at));
  });
  return items;
}

function _findProjectRowIndex(projSheet, projectId) {
  var lastRow = projSheet.getLastRow();
  if (lastRow < 2) return -1;
  var ids = projSheet.getRange(2, 1, lastRow - 1, 1).getValues();
  for (var i = 0; i < ids.length; i++) {
    if (String(ids[i][0]) === String(projectId)) {
      return i + 2; // 1-indexed sheet row
    }
  }
  return -1;
}

function _dispatchGitHubWorkflow(settings, inputs) {
  var ghPat = _getProp("GITHUB_PAT", "");
  var owner = settings.github_owner || "pendidikan-kesetaraan";
  var repo = settings.github_repo || "automakevideo";
  var branch = settings.github_branch || "main";

  if (!ghPat) {
    return {
      ok: false,
      note: "GITHUB_PAT belum diisi di Settings/Apps Script Properties. Proyek tersimpan di Sheet 'Projects' (status queued) — jalankan workflow GitHub Actions secara manual atau masukkan GITHUB_PAT agar otomatis jalan."
    };
  }

  var url = "https://api.github.com/repos/" + owner + "/" + repo + "/actions/workflows/render-video.yml/dispatches";
  var resp = UrlFetchApp.fetch(url, {
    method: "post",
    contentType: "application/json",
    muteHttpExceptions: true,
    headers: {
      "Accept": "application/vnd.github+json",
      "Authorization": "Bearer " + ghPat,
      "X-GitHub-Api-Version": "2022-11-28"
    },
    payload: JSON.stringify({ ref: branch, inputs: inputs })
  });
  var code = resp.getResponseCode();
  if (code === 204 || (code >= 200 && code < 300)) {
    return { ok: true, note: "GitHub Actions Cloud Render (" + owner + "/" + repo + ") otomatis dipicu!" };
  }
  return { ok: false, note: "GitHub Dispatch HTTP " + code + ": " + resp.getContentText().slice(0, 180) };
}

function _generateViralIdeas(payload) {
  var seed = String(payload.seed || "").trim();
  var language = String(payload.language || "id").toLowerCase();
  var aspectRatio = payload.aspect_ratio === "16:9" ? "16:9" : "9:16";
  var apiKey = _getProp("GEMINI_API_KEY", "");
  var model = _getProp("GEMINI_TEXT_MODEL", "gemini-4-hydrogen");

  var fallbackId = [
    {
      topic: "5 Fakta Psikologi Sehari-hari yang Bikin Fokus Naik Drastis" + (seed ? " tentang " + seed : ""),
      hook: "Otak kita ternyata menentukan fokus hanya dalam 7 detik pertama...",
      angle: "Psikologi praktis punya retensi, save, dan share sangat tinggi."
    },
    {
      topic: "Kenapa Kereta Jepang Hampir Tidak Pernah Terlambat? Ini Rahasia Sistemnya",
      hook: "Keterlambatan 30 detik saja di Jepang bisa jadi berita nasional!",
      angle: "Curiosity gap kuat tentang sains, budaya, dan sistem modern."
    },
    {
      topic: "Aturan 2 Menit yang Mengalahkan Rasa Malas Lebih Ampuh dari Motivasi",
      hook: "Berhenti menunggu mood bagus — ini trik kecil yang dipakai orang produktif.",
      angle: "Relatable untuk pelajar & pekerja, cocok untuk Shorts & reguler."
    },
    {
      topic: "Misteri Lautan Dalam: 3 Makhluk Nyata yang Terlihat Seperti Alien",
      hook: "Lebih dari 80% lautan bumi belum pernah dijelajahi manusia...",
      angle: "Visual sinematik dramatis, ideal untuk efek AI + Ken Burns."
    },
    {
      topic: "Apa yang Terjadi pada Otak Saat Kita Begadang Semalam Saja?",
      hook: "Begadang satu malam langsung mengubah cara kerja memorimu...",
      angle: "Edukasi sains populer yang evergreen di YouTube Search."
    }
  ];

  if (!apiKey) {
    return { ideas: fallbackId, provider: "builtin_fallback" };
  }

  try {
    var fmt = aspectRatio === "9:16" ? "YouTube Shorts (9:16)" : "YouTube Reguler (16:9)";
    var langText = language.indexOf("en") === 0 ? "English" : "Bahasa Indonesia";
    var seedClause = seed
      ? 'Fokuskan seluruh ide di sekitar niche/kata kunci: "' + seed + '".'
      : "Pilih topik lintas niche populer (edukasi, psikologi, sains unik, sejarah, teknologi, produktivitas).";
    var prompt = "Berikan tepat 5 ide topik video YouTube yang berpotensi viral untuk format " + fmt + ".\n" +
      seedClause + "\nBahasa output: " + langText + ".";

    var resp = UrlFetchApp.fetch("https://generativelanguage.googleapis.com/v1/interactions", {
      method: "post",
      contentType: "application/json",
      muteHttpExceptions: true,
      headers: { "x-goog-api-key": apiKey },
      payload: JSON.stringify({
        model: model,
        input: prompt,
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              ideas: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    topic: { type: "string" },
                    hook: { type: "string" },
                    angle: { type: "string" }
                  },
                  required: ["topic", "hook", "angle"]
                }
              }
            },
            required: ["ideas"]
          }
        }
      })
    });

    if (resp.getResponseCode() >= 200 && resp.getResponseCode() < 300) {
      var data = JSON.parse(resp.getContentText());
      var steps = data.steps || [];
      var txt = "";
      for (var i = 0; i < steps.length; i++) {
        if (steps[i].type === "model_output" && steps[i].content) {
          for (var j = 0; j < steps[i].content.length; j++) {
            if (steps[i].content[j].type === "text") txt += steps[i].content[j].text;
          }
        }
      }
      var parsed = JSON.parse(txt);
      if (parsed.ideas && parsed.ideas.length) {
        return { ideas: parsed.ideas.slice(0, 5), provider: model };
      }
    }
  } catch (err) {
    return { ideas: fallbackId, provider: "builtin_fallback", warning: String(err) };
  }
  return { ideas: fallbackId, provider: "builtin_fallback" };
}

function doGet() {
  var env = _ensureSheets();
  var settings = _readSettingsMap(env.setSheet);
  return _jsonOut({
    status: "ok",
    mode: "google_sheets_cloud",
    spreadsheet_name: env.ss.getName(),
    spreadsheet_id: env.ss.getId(),
    has_access_pin: Boolean(_getProp("STUDIO_ACCESS_KEY", "")),
    has_gemini_key: Boolean(_getProp("GEMINI_API_KEY", "")),
    has_github_pat: Boolean(_getProp("GITHUB_PAT", "")),
    github_repo: settings.github_owner + "/" + settings.github_repo
  });
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    var body = JSON.parse((e && e.postData && e.postData.contents) ? e.postData.contents : "{}");
    var action = String(body.action || "").trim();

    // Verify optional Studio Access PIN
    var configuredPin = _getProp("STUDIO_ACCESS_KEY", "");
    if (configuredPin && action !== "health") {
      if (String(body.access_key || "").trim() !== configuredPin) {
        return _jsonOut({ ok: false, error: "PIN/Access Key tidak cocok. Masukkan PIN Studio di menu Settings." });
      }
    }

    var env = _ensureSheets();
    var settings = _readSettingsMap(env.setSheet);
    var payload = body.payload || body;

    if (action === "health") {
      return _jsonOut({
        ok: true,
        status: "ok",
        mode: "google_sheets_cloud",
        spreadsheet_name: env.ss.getName(),
        spreadsheet_url: env.ss.getUrl(),
        ffmpeg: { available: true, version: "GitHub Actions Cloud Runner (Ubuntu + FFmpeg 6+)" },
        has_gemini_key: Boolean(_getProp("GEMINI_API_KEY", "")),
        has_github_pat: Boolean(_getProp("GITHUB_PAT", "")),
        github_repo: settings.github_owner + "/" + settings.github_repo,
        default_publish_channel: settings.default_publish_channel || "zapier_sheets"
      });
    }

    if (action === "list_projects") {
      return _jsonOut({ ok: true, projects: _listProjects(env.projSheet) });
    }

    if (action === "get_project") {
      var targetId = String(payload.id || payload.project_id || "");
      var all = _listProjects(env.projSheet);
      for (var i = 0; i < all.length; i++) {
        if (all[i].id === targetId) return _jsonOut({ ok: true, project: all[i] });
      }
      return _jsonOut({ ok: false, error: "Proyek tidak ditemukan." });
    }

    if (action === "viral_ideas") {
      var ideasRes = _generateViralIdeas(payload);
      ideasRes.ok = true;
      return _jsonOut(ideasRes);
    }

    if (action === "create_project" || action === "create_batch") {
      var isBatch = action === "create_batch" || (Array.isArray(payload.topics) && payload.topics.length > 0);
      var topics = isBatch
        ? payload.topics.map(function (t) { return String(t || "").trim(); }).filter(Boolean)
        : [String(payload.topic || "").trim()].filter(Boolean);

      if (!topics.length) {
        return _jsonOut({ ok: false, error: "Topik video tidak boleh kosong." });
      }

      var nowIso = new Date().toISOString();
      var batchId = isBatch ? ("batch_" + Utilities.getUuid().slice(0, 8)) : "";
      var created = [];

      for (var tIdx = 0; tIdx < topics.length; tIdx++) {
        var pid = Utilities.getUuid();
        var proj = {
          id: pid,
          topic: topics[tIdx],
          aspect_ratio: payload.aspect_ratio === "16:9" ? "16:9" : "9:16",
          visual_style: payload.visual_style || "cinematic",
          voice: payload.voice || "id-ID-ArdiNeural",
          speech_rate: Number(payload.speech_rate || 0),
          duration_target: Number(payload.duration_target || 60),
          bgm_track: payload.bgm_track || "lofi_chill",
          bgm_volume: payload.bgm_volume !== undefined ? Number(payload.bgm_volume) : 0.22,
          language: payload.language || "id",
          status: "queued",
          stage: "queued",
          progress: 4,
          status_message: "Masuk antrean Google Sheets & memicu GitHub Actions...",
          title: topics[tIdx].slice(0, 95),
          description: "",
          tags: [],
          hashtags: [],
          category: payload.category || "Education",
          visibility: payload.visibility || "private",
          video_url: "",
          thumbnail_url: "",
          subtitle_url: "",
          duration_seconds: 0,
          file_size_mb: 0,
          resolution: "",
          publish_status: "not_ready",
          publish_channel: "",
          publish_progress: 0,
          youtube_url: "",
          youtube_video_id: "",
          auto_publish: Boolean(payload.auto_publish),
          batch_id: batchId,
          error_message: "",
          logs: [{ timestamp: nowIso, stage: "queued", progress: 4, message: "Proyek dicatat di Google Sheets." }],
          created_at: nowIso,
          updated_at: nowIso
        };
        env.projSheet.appendRow(_projectToRow(proj));
        created.push(proj);
      }

      var dispatchRes = _dispatchGitHubWorkflow(settings, isBatch
        ? { batch_id: batchId, project_id: "" }
        : { project_id: created[0].id, batch_id: "" }
      );

      return _jsonOut({
        ok: true,
        dispatched: dispatchRes.ok,
        dispatch_note: dispatchRes.note,
        batch_id: batchId,
        project: isBatch ? undefined : created[0],
        projects: created
      });
    }

    if (action === "update_project") {
      var updId = String(payload.id || payload.project_id || "");
      var rowIdx = _findProjectRowIndex(env.projSheet, updId);
      if (rowIdx === -1) return _jsonOut({ ok: false, error: "Proyek tidak ditemukan." });

      var headers = env.projSheet.getRange(1, 1, 1, PROJECT_HEADERS.length).getValues()[0];
      var existingRow = env.projSheet.getRange(rowIdx, 1, 1, PROJECT_HEADERS.length).getValues()[0];
      var currentObj = _rowToProject(headers, existingRow);
      var patch = payload.patch || payload;

      var editableKeys = [
        "status", "stage", "progress", "status_message", "title", "description",
        "tags", "hashtags", "category", "visibility", "video_url", "thumbnail_url",
        "subtitle_url", "duration_seconds", "file_size_mb", "resolution",
        "publish_status", "publish_channel", "publish_progress", "youtube_url",
        "youtube_video_id", "auto_publish", "error_message", "logs"
      ];
      for (var k = 0; k < editableKeys.length; k++) {
        var key = editableKeys[k];
        if (patch[key] !== undefined) {
          currentObj[key] = patch[key];
        }
      }
      currentObj.updated_at = new Date().toISOString();
      env.projSheet.getRange(rowIdx, 1, 1, PROJECT_HEADERS.length).setValues([_projectToRow(currentObj)]);
      return _jsonOut({ ok: true, project: currentObj });
    }

    if (action === "delete_project") {
      var delId = String(payload.id || payload.project_id || "");
      var delIdx = _findProjectRowIndex(env.projSheet, delId);
      if (delIdx === -1) return _jsonOut({ ok: false, error: "Proyek tidak ditemukan." });
      env.projSheet.deleteRow(delIdx);
      return _jsonOut({ ok: true, deleted: true, id: delId });
    }

    if (action === "publish_youtube") {
      var pubId = String(payload.project_id || payload.id || "");
      var pubRowIdx = _findProjectRowIndex(env.projSheet, pubId);
      if (pubRowIdx === -1) return _jsonOut({ ok: false, error: "Proyek tidak ditemukan." });

      var pHeaders = env.projSheet.getRange(1, 1, 1, PROJECT_HEADERS.length).getValues()[0];
      var pRow = env.projSheet.getRange(pubRowIdx, 1, 1, PROJECT_HEADERS.length).getValues()[0];
      var project = _rowToProject(pHeaders, pRow);

      if (project.status !== "ready" || !project.video_url) {
        return _jsonOut({ ok: false, error: "Video belum selesai dirender." });
      }

      if (payload.title !== undefined) project.title = String(payload.title).slice(0, 100);
      if (payload.description !== undefined) project.description = String(payload.description);
      if (Array.isArray(payload.tags)) project.tags = payload.tags;
      if (payload.category !== undefined) project.category = String(payload.category);
      if (payload.visibility !== undefined) project.visibility = String(payload.visibility).toLowerCase();

      var channel = String(payload.channel || settings.default_publish_channel || "zapier_sheets").toLowerCase();
      var catId = YOUTUBE_CATEGORIES[project.category] || "27";
      var tagsCsv = (project.tags || []).join(", ");
      var reqIso = new Date().toISOString();
      var pubStatus = "publish_requested";
      var pubMsg = "";
      var ytUrl = project.youtube_url || "";
      var ytId = project.youtube_video_id || "";

      if (channel === "zapier_sheets") {
        // Append directly into THIS spreadsheet's PublishQueue tab -> triggers Zapier Free!
        env.pubSheet.appendRow([
          project.id,
          project.title || project.topic,
          project.description || "",
          tagsCsv,
          catId,
          project.visibility || "private",
          project.video_url,
          project.thumbnail_url || "",
          "QUEUED_FOR_ZAPIER",
          reqIso
        ]);
        pubStatus = "queued_zapier_free";
        pubMsg = "Berhasil dicatat di tab PublishQueue! Zapier Free (Google Sheets -> YouTube Upload Video) akan langsung mem-publish video ke channel Anda.";
      } else if (channel === "zapier_webhook") {
        var hookUrl = String(payload.override_webhook_url || settings.zapier_webhook_url || "").trim();
        if (!hookUrl) {
          return _jsonOut({ ok: false, error: "URL Webhook belum diisi di Settings." });
        }
        var wResp = UrlFetchApp.fetch(hookUrl, {
          method: "post",
          contentType: "application/json",
          muteHttpExceptions: true,
          payload: JSON.stringify({
            project_id: project.id,
            title: project.title || project.topic,
            description: project.description || "",
            tags: project.tags || [],
            tags_csv: tagsCsv,
            category: project.category,
            category_id: catId,
            visibility: project.visibility || "private",
            video_url: project.video_url,
            thumbnail_url: project.thumbnail_url || "",
            requested_at: reqIso
          })
        });
        if (wResp.getResponseCode() < 200 || wResp.getResponseCode() >= 300) {
          return _jsonOut({ ok: false, error: "Webhook gagal HTTP " + wResp.getResponseCode() });
        }
        try {
          var wJson = JSON.parse(wResp.getContentText());
          if (wJson.youtube_url || wJson.url) ytUrl = String(wJson.youtube_url || wJson.url);
          if (wJson.youtube_video_id || wJson.video_id) ytId = String(wJson.youtube_video_id || wJson.video_id);
        } catch (ignored) {}
        pubStatus = ytUrl ? "published" : "queued_webhook";
        pubMsg = ytUrl ? "Video berhasil dipublish ke YouTube!" : "Webhook berhasil dipicu — video sedang diunggah ke YouTube.";
      } else if (channel === "agent_mcp") {
        pubStatus = "publish_requested";
        pubMsg = "Video ditandai SIAP PUBLISH via Agent (Zapier MCP). Cukup bilang ke Agent di chat: 'Publish video siap tayang dari Spreadsheet ke YouTube'!";
      }

      project.publish_status = pubStatus;
      project.publish_channel = channel;
      project.publish_progress = 100;
      project.youtube_url = ytUrl;
      project.youtube_video_id = ytId;
      project.status_message = pubMsg;
      project.updated_at = reqIso;

      env.projSheet.getRange(pubRowIdx, 1, 1, PROJECT_HEADERS.length).setValues([_projectToRow(project)]);
      return _jsonOut({
        ok: true,
        project: project,
        publish_result: {
          status: pubStatus,
          publish_channel: channel,
          youtube_url: ytUrl,
          youtube_video_id: ytId,
          message: pubMsg
        }
      });
    }

    if (action === "get_settings") {
      return _jsonOut({
        ok: true,
        default_publish_channel: settings.default_publish_channel || "zapier_sheets",
        youtube_channel_name: settings.youtube_channel_name || "",
        youtube_channel_handle: settings.youtube_channel_handle || "",
        zapier_webhook_url: settings.zapier_webhook_url || "",
        github_owner: settings.github_owner || "pendidikan-kesetaraan",
        github_repo: settings.github_repo || "automakevideo",
        github_branch: settings.github_branch || "main",
        has_gemini_key: Boolean(_getProp("GEMINI_API_KEY", "")),
        has_github_pat: Boolean(_getProp("GITHUB_PAT", "")),
        has_access_pin: Boolean(_getProp("STUDIO_ACCESS_KEY", "")),
        spreadsheet_url: env.ss.getUrl()
      });
    }

    if (action === "save_settings") {
      var sheetPatch = {};
      var allowedSheetFields = [
        "default_publish_channel", "youtube_channel_name", "youtube_channel_handle",
        "zapier_webhook_url", "github_owner", "github_repo", "github_branch"
      ];
      for (var sIdx = 0; sIdx < allowedSheetFields.length; sIdx++) {
        var sf = allowedSheetFields[sIdx];
        if (payload[sf] !== undefined) sheetPatch[sf] = payload[sf];
      }
      var updatedSettings = _writeSettingsMap(env.setSheet, sheetPatch);

      if (payload.gemini_api_key) _setProp("GEMINI_API_KEY", payload.gemini_api_key);
      if (payload.github_pat) _setProp("GITHUB_PAT", payload.github_pat);
      if (payload.new_access_key !== undefined) _setProp("STUDIO_ACCESS_KEY", payload.new_access_key);

      return _jsonOut({ ok: true, saved: true, settings: updatedSettings });
    }

    if (action === "test_connections") {
      var checks = [];
      checks.push({
        service: "Google Sheets Database",
        ok: true,
        detail: "Terhubung ke '" + env.ss.getName() + "' (Projects, PublishQueue, Settings)"
      });

      var ghPat = _getProp("GITHUB_PAT", "");
      if (ghPat) {
        var ghCheck = UrlFetchApp.fetch(
          "https://api.github.com/repos/" + settings.github_owner + "/" + settings.github_repo,
          {
            muteHttpExceptions: true,
            headers: { "Authorization": "Bearer " + ghPat, "Accept": "application/vnd.github+json" }
          }
        );
        checks.push({
          service: "GitHub Actions Cloud Renderer",
          ok: ghCheck.getResponseCode() === 200,
          detail: ghCheck.getResponseCode() === 200
            ? "Siap memicu render FFmpeg di " + settings.github_owner + "/" + settings.github_repo
            : "Token GitHub ditolak (HTTP " + ghCheck.getResponseCode() + ")"
        });
      } else {
        checks.push({
          service: "GitHub Actions Cloud Renderer",
          ok: false,
          detail: "GITHUB_PAT belum diisi di Settings / Script Properties."
        });
      }

      var gemKey = _getProp("GEMINI_API_KEY", "");
      if (gemKey) {
        var gCheck = UrlFetchApp.fetch("https://generativelanguage.googleapis.com/v1/interactions", {
          method: "post",
          contentType: "application/json",
          muteHttpExceptions: true,
          headers: { "x-goog-api-key": gemKey },
          payload: JSON.stringify({ model: "gemini-4-hydrogen", input: "Reply OK", store: false })
        });
        checks.push({
          service: "Gemini API (gemini-4-hydrogen)",
          ok: gCheck.getResponseCode() >= 200 && gCheck.getResponseCode() < 300,
          detail: gCheck.getResponseCode() < 300 ? "Aktif & terhubung" : "HTTP " + gCheck.getResponseCode()
        });
      } else {
        checks.push({
          service: "Gemini API",
          ok: false,
          detail: "Belum diisi (template bawaan tetap bisa dipakai untuk tes)."
        });
      }

      checks.push({
        service: "YouTube Publish — Zapier Free (Tab PublishQueue)",
        ok: true,
        detail: "Tab PublishQueue siap langsung dibaca Zapier Free + Agent Zapier MCP."
      });

      return _jsonOut({ ok: checks.every(function (c) { return c.ok; }), checks: checks });
    }

    return _jsonOut({ ok: false, error: "Aksi tidak dikenal: " + action });
  } catch (err) {
    return _jsonOut({ ok: false, error: String(err) });
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}
