import { corsHeaders, jsonResponse } from "../_shared/cors.ts";

const FALLBACK_IDEAS_ID = [
  {
    topic: "5 Fakta Psikologi Sehari-hari yang Bikin Fokus Naik Drastis",
    hook: "Otak kita ternyata menentukan fokus hanya dalam 7 detik pertama...",
    angle: "Psikologi praktis selalu punya retensi, save, dan share tinggi.",
  },
  {
    topic: "Kenapa Kereta Jepang Hampir Tidak Pernah Terlambat? Ini Rahasia Sistemnya",
    hook: "Keterlambatan 30 detik saja di Jepang bisa jadi berita nasional!",
    angle: "Curiosity gap kuat tentang teknologi, budaya, dan sistem modern.",
  },
  {
    topic: "Aturan 2 Menit yang Mengalahkan Rasa Malas Lebih Ampuh dari Motivasi",
    hook: "Berhenti menunggu mood bagus — ini trik kecil yang dipakai orang produktif.",
    angle: "Relatable untuk pelajar & pekerja, ideal untuk Shorts maupun reguler.",
  },
  {
    topic: "Misteri Lautan Dalam: 3 Makhluk Nyata yang Terlihat Seperti Alien",
    hook: "Lebih dari 80% lautan bumi belum pernah dijelajahi manusia...",
    angle: "Visual sinematik dramatis, cocok untuk efek AI + Ken Burns.",
  },
  {
    topic: "Apa yang Terjadi pada Otak Saat Kita Begadang Semalam Saja?",
    hook: "Begadang satu malam langsung mengubah cara kerja memorimu keesokan harinya...",
    angle: "Edukasi sains populer yang evergreen di YouTube Search.",
  },
];

const FALLBACK_IDEAS_EN = [
  {
    topic: "5 Everyday Psychological Tricks That Quietly Double Your Focus",
    hook: "Your brain decides whether to stay focused within the first 7 seconds...",
    angle: "High-retention psychology listicle with immediate real-world value.",
  },
  {
    topic: "Why Japan's Bullet Trains Are Almost Never Late by Even One Minute",
    hook: "A 30-second train delay in Japan is rare enough to make national headlines...",
    angle: "Strong curiosity gap combining engineering and culture.",
  },
  {
    topic: "The 2-Minute Rule That Beats Procrastination Better Than Willpower",
    hook: "Stop waiting for motivation — action always comes first.",
    angle: "Relatable productivity insight with high shareability.",
  },
  {
    topic: "Deep Ocean Mysteries: 3 Real Creatures That Look Straight Out of Sci-Fi",
    hook: "Over 80% of Earth's ocean floor remains completely unexplored...",
    angle: "Visually dramatic storytelling ideal for AI cinematic visuals.",
  },
  {
    topic: "What Actually Happens Inside Your Brain After Just One Sleepless Night",
    hook: "Skipping one night of sleep rewires your memory faster than you think...",
    angle: "Evergreen science explainer with high search demand.",
  },
];

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const body = await req.json().catch(() => ({}));
    const seed = String(body.seed || "").trim();
    const language = String(body.language || "id").toLowerCase();
    const aspectRatio = body.aspect_ratio === "16:9" ? "16:9" : "9:16";
    const apiKey = (Deno.env.get("GEMINI_API_KEY") || "").trim();
    const model = (Deno.env.get("GEMINI_TEXT_MODEL") || "gemini-4-hydrogen").trim();

    if (!apiKey) {
      return jsonResponse({
        ideas: language.startsWith("en") ? FALLBACK_IDEAS_EN : FALLBACK_IDEAS_ID,
        provider: "builtin_fallback",
      });
    }

    const fmt = aspectRatio === "9:16" ? "YouTube Shorts (9:16)" : "YouTube Reguler (16:9)";
    const langText = language.startsWith("en") ? "English" : "Bahasa Indonesia";
    const seedClause = seed
      ? `Fokuskan seluruh ide pada niche/kata kunci: "${seed}".`
      : "Pilih topik lintas niche populer (edukasi, psikologi, sains unik, sejarah, teknologi, produktivitas).";

    const prompt = `Berikan tepat 5 ide topik video YouTube yang berpotensi viral dan tinggi watch-time untuk format ${fmt}.
${seedClause}
Bahasa output: ${langText}.`;

    const resp = await fetch("https://generativelanguage.googleapis.com/v1/interactions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        model,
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
                    angle: { type: "string" },
                  },
                  required: ["topic", "hook", "angle"],
                },
              },
            },
            required: ["ideas"],
          },
        },
      }),
    });

    if (!resp.ok) {
      throw new Error(`Gemini HTTP ${resp.status}`);
    }

    const payload = await resp.json();
    const steps = payload.steps || [];
    let outputText = "";
    for (const step of steps) {
      if (step.type === "model_output" && Array.isArray(step.content)) {
        for (const block of step.content) {
          if (block.type === "text" && block.text) {
            outputText += block.text;
          }
        }
      }
    }

    const parsed = JSON.parse(outputText);
    return jsonResponse({
      ideas: (parsed.ideas || []).slice(0, 5),
      provider: model,
    });
  } catch (err) {
    return jsonResponse({
      ideas: FALLBACK_IDEAS_ID,
      provider: "builtin_fallback",
      warning: String(err),
    });
  }
});
