"""AI Script, Scene Breakdown, SEO Metadata, and Viral Topic Generator via Google GenAI SDK."""

from __future__ import annotations

import json
import logging
import re
from typing import Any, Dict, List

from pydantic import BaseModel, Field

from .config import get_config

logger = logging.getLogger(__name__)


class ScenePlan(BaseModel):
    scene_number: int = Field(description="Sequential 1-based scene index")
    narration: str = Field(description="Spoken narration text for this scene in the target language")
    visual_prompt: str = Field(description="Detailed English visual prompt describing the scene for AI image generation or stock search")
    stock_keywords: str = Field(description="2-4 concise English search keywords for Pexels stock fallback")
    mood: str = Field(description="Visual mood such as dramatic, bright, cozy, futuristic, informative")


class VideoScriptPlan(BaseModel):
    title: str = Field(description="Catchy, high-CTR SEO-friendly YouTube video title")
    description: str = Field(description="Complete YouTube description with summary, value points, CTA, and hashtags")
    tags: List[str] = Field(description="8-15 SEO tags without # symbol")
    hashtags: List[str] = Field(description="3-6 YouTube hashtags starting with #")
    category: str = Field(description="YouTube category name such as Education, Science & Technology, Entertainment, Howto & Style, People & Blogs")
    scenes: List[ScenePlan] = Field(description="Ordered scene-by-scene narration and visual breakdown")


class ViralIdea(BaseModel):
    topic: str = Field(description="Compelling video topic idea")
    hook: str = Field(description="Attention-grabbing opening 3-second hook")
    angle: str = Field(description="Why this topic performs well on YouTube")


class ViralIdeasResponse(BaseModel):
    ideas: List[ViralIdea]


STYLE_VISUAL_GUIDANCE = {
    "cinematic": (
        "ultra-detailed cinematic photography, dramatic lighting, shallow depth of field, "
        "35mm film grain, rich contrast, realistic composition, no text or watermark"
    ),
    "stopmotion": (
        "handcrafted claymation stopmotion miniature diorama, sculpted polymer clay textures, "
        "tactile studio tabletop lighting, charming handmade craft aesthetic, no text or watermark"
    ),
    "educational": (
        "clean modern editorial vector-style digital illustration, vibrant educational storytelling, "
        "clear focal subject, crisp lighting, studio art direction, no text or watermark"
    ),
}


def _target_scene_count(duration_target: int) -> tuple[int, int]:
    """Return (scene_count, words_per_scene) calibrated to speaking rate ~2.3 words/sec."""
    if duration_target <= 35:
        return 5, 14
    if duration_target <= 75:
        return 7, 19
    return 12, 26


def _extract_json_block(raw_text: str) -> str:
    text = (raw_text or "").strip()
    fenced = re.search(r"```(?:json)?\s*(\{.*?\}|\[.*?\])\s*```", text, flags=re.DOTALL)
    if fenced:
        return fenced.group(1).strip()
    start_obj = text.find("{")
    end_obj = text.rfind("}")
    if start_obj != -1 and end_obj != -1 and end_obj > start_obj:
        return text[start_obj : end_obj + 1]
    return text


def _call_gemini_structured(prompt: str, schema: Dict[str, Any], api_key: str | None = None) -> Dict[str, Any]:
    """Call modern Gemini Interactions API using google-genai >= 3.8.0 with structured JSON output."""
    from google import genai

    cfg = get_config()
    key = (api_key or cfg.gemini_api_key).strip()
    if not key:
        raise RuntimeError("GEMINI_API_KEY belum dikonfigurasi.")

    client = genai.Client(api_key=key)
    models_to_try = [cfg.gemini_text_model]
    if "gemini-4-hydrogen" not in models_to_try:
        models_to_try.append("gemini-4-hydrogen")
    if "gemini-3.5-flash-lite" not in models_to_try:
        models_to_try.append("gemini-3.5-flash-lite")

    last_error: Exception | None = None
    for model_name in models_to_try:
        try:
            interaction = client.interactions.create(
                model=model_name,
                input=prompt,
                response_format={
                    "type": "text",
                    "mime_type": "application/json",
                    "schema": schema,
                },
                store=False,
            )
            raw_text = interaction.output_text or ""
            if not raw_text:
                raise ValueError(f"Empty output from {model_name}")
            return json.loads(_extract_json_block(raw_text))
        except Exception as exc:
            logger.warning("Gemini model %s failed: %s", model_name, exc)
            last_error = exc

    raise RuntimeError(f"Gagal memanggil Gemini API: {last_error}")


def _build_fallback_script(
    topic: str,
    aspect_ratio: str,
    visual_style: str,
    duration_target: int,
    language: str,
) -> Dict[str, Any]:
    """Clean structured fallback when GEMINI_API_KEY is not set yet so users can test end-to-end immediately."""
    scene_count, _ = _target_scene_count(duration_target)
    style_hint = STYLE_VISUAL_GUIDANCE.get(visual_style, STYLE_VISUAL_GUIDANCE["cinematic"])
    is_shorts = aspect_ratio == "9:16"
    is_en = language.lower().startswith("en")

    if is_en:
        base_scenes = [
            (
                f"Did you know this surprising truth about {topic}? Most people completely overlook it!",
                f"Dramatic opening establishing shot representing {topic}, {style_hint}",
                f"{topic} concept",
                "dramatic",
            ),
            (
                f"At first glance, {topic} looks simple, yet behind the scenes it shapes how we think and act every day.",
                f"Close-up storytelling visual exploring the hidden mechanism of {topic}, {style_hint}",
                f"{topic} detail",
                "curious",
            ),
            (
                f"First, focus on the core pattern that makes {topic} work reliably even for beginners.",
                f"Clear structured visual metaphor illustrating the first key principle of {topic}, {style_hint}",
                "focus learning workspace",
                "informative",
            ),
            (
                f"Second, small consistent improvements compound far faster than waiting for perfection.",
                f"Dynamic progression visual symbolizing steady growth and momentum in {topic}, {style_hint}",
                "growth sunrise progress",
                "inspiring",
            ),
            (
                f"Save this video and subscribe for more practical insights about {topic} every week!",
                f"Warm triumphant closing visual representing mastery and inspiration around {topic}, {style_hint}",
                "creative studio celebration",
                "uplifting",
            ),
        ]
        while len(base_scenes) < scene_count:
            idx = len(base_scenes)
            base_scenes.insert(
                -1,
                (
                    f"Another crucial detail about {topic} is applying what you learn immediately in real situations.",
                    f"Real-world application scene showing {topic} in action, angle {idx}, {style_hint}",
                    "modern lifestyle action",
                    "engaging",
                ),
            )
        scenes = [
            {
                "scene_number": i + 1,
                "narration": narr,
                "visual_prompt": vprompt,
                "stock_keywords": kw,
                "mood": mood,
            }
            for i, (narr, vprompt, kw, mood) in enumerate(base_scenes[:scene_count])
        ]
        hashtags = ["#AutoTube", "#YouTubeCreator", "#Knowledge"]
        if is_shorts:
            hashtags.insert(0, "#Shorts")
        title = f"{topic[:78]} — Explained Clearly" + (" #Shorts" if is_shorts else "")
        description = (
            f"Discover the essential insights behind {topic} in this concise visual breakdown.\n\n"
            f"Watch until the end and comment your thoughts below!\n\n"
            f"{' '.join(hashtags)}"
        )
        tags = [topic[:40], "explained", "tips", "education", "facts"]
        if is_shorts:
            tags.extend(["Shorts", "YouTube Shorts"])
    else:
        base_scenes = [
            (
                f"Pernahkah kamu tahu fakta mengejutkan tentang {topic}? Banyak orang masih melewatkannya!",
                f"Dramatic cinematic opening shot symbolizing {topic}, {style_hint}",
                "dramatic discovery light",
                "dramatic",
            ),
            (
                f"Sekilas, {topic} tampak sederhana. Namun ternyata ada pola penting di baliknya yang jarang dibahas.",
                f"Detailed storytelling scene uncovering hidden insights about {topic}, {style_hint}",
                "creative exploration mystery",
                "curious",
            ),
            (
                f"Langkah pertama adalah memahami dasar utama dari {topic} agar kita tidak salah arah sejak awal.",
                f"Clean visual metaphor showing foundational clarity of {topic}, {style_hint}",
                "study desk notebook focus",
                "informative",
            ),
            (
                f"Kedua, konsistensi kecil setiap hari jauh lebih berdampak dibanding menunggu momen yang sempurna.",
                f"Inspiring visual showing steady progress and upward momentum related to {topic}, {style_hint}",
                "sunrise progress motivation",
                "inspiring",
            ),
            (
                f"Jangan lupa like, simpan video ini, dan subscribe agar tidak ketinggalan pembahasan menarik lainnya!",
                f"Warm inspiring closing shot with modern creator studio atmosphere for {topic}, {style_hint}",
                "creator studio warm glow",
                "uplifting",
            ),
        ]
        while len(base_scenes) < scene_count:
            idx = len(base_scenes)
            base_scenes.insert(
                -1,
                (
                    f"Hal penting berikutnya dari {topic} adalah langsung mempraktikkannya dalam keseharian kita.",
                    f"Practical real-world scene demonstrating {topic} in everyday life, scene {idx}, {style_hint}",
                    "modern daily activity",
                    "engaging",
                ),
            )
        scenes = [
            {
                "scene_number": i + 1,
                "narration": narr,
                "visual_prompt": vprompt,
                "stock_keywords": kw,
                "mood": mood,
            }
            for i, (narr, vprompt, kw, mood) in enumerate(base_scenes[:scene_count])
        ]
        hashtags = ["#Edukasi", "#FaktaMenarik", "#AutoTubeStudio"]
        if is_shorts:
            hashtags.insert(0, "#Shorts")
        title = f"{topic[:76]} — Fakta & Panduan Singkat" + (" #Shorts" if is_shorts else "")
        description = (
            f"Pembahasan singkat dan padat mengenai {topic}.\n\n"
            f"Tulis pendapat atau ide topik berikutnya di kolom komentar, dan jangan lupa subscribe!\n\n"
            f"{' '.join(hashtags)}"
        )
        tags = [topic[:40], "edukasi", "fakta menarik", "tips", "indonesia"]
        if is_shorts:
            tags.extend(["Shorts", "YouTube Shorts"])

    return {
        "title": title[:100],
        "description": description,
        "tags": tags,
        "hashtags": hashtags,
        "category": "Education",
        "scenes": scenes,
        "provider": "builtin_fallback",
    }


def generate_video_script(
    topic: str,
    aspect_ratio: str = "9:16",
    visual_style: str = "cinematic",
    duration_target: int = 60,
    language: str = "id",
    api_key: str | None = None,
) -> Dict[str, Any]:
    """Generate YouTube SEO metadata + scene-by-scene narration and visual prompts."""
    cfg = get_config()
    key = (api_key or cfg.gemini_api_key).strip()
    is_shorts = aspect_ratio == "9:16"
    scene_count, words_per_scene = _target_scene_count(duration_target)
    style_hint = STYLE_VISUAL_GUIDANCE.get(visual_style, STYLE_VISUAL_GUIDANCE["cinematic"])
    lang_label = "English" if language.lower().startswith("en") else "Bahasa Indonesia yang natural, mengalir, dan engaging"

    if not key:
        logger.info("GEMINI_API_KEY not configured; using built-in script template fallback.")
        return _build_fallback_script(topic, aspect_ratio, visual_style, duration_target, language)

    prompt = f"""Kamu adalah Creative Director & YouTube SEO Strategist profesional.
Buat naskah video YouTube lengkap dan sangat menarik berdasarkan spesifikasi berikut:

- Topik: "{topic}"
- Format: {"YouTube Shorts (9:16 vertikal, cepat & punchy)" if is_shorts else "YouTube Reguler (16:9 horizontal, mendalam & storytelling)"}
- Target Durasi Total: sekitar {duration_target} detik
- Jumlah Adegan (scenes): tepat {scene_count} adegan
- Panjang narasi per adegan: sekitar {words_per_scene} kata agar pas dengan durasi target
- Bahasa narasi, judul, dan deskripsi: {lang_label}
- Gaya visual: {visual_style} ({style_hint})

Aturan wajib:
1. Adegan 1 WAJIB dimulai dengan HOOK 3 detik pertama yang memancing rasa penasaran kuat.
2. Adegan tengah menyampaikan isi bernilai tinggi, runtut, konkret, tanpa bertele-tele.
3. Adegan terakhir ditutup dengan Call-To-Action (CTA) yang natural (ajak komentar/like/subscribe).
4. Kolom `visual_prompt` WAJIB dalam bahasa Inggris yang sangat deskriptif, konkret, sinematik, sesuai gaya visual ({style_hint}), TANPA kata-kata/teks di dalam gambar.
5. Kolom `stock_keywords` berisi 2-4 kata kunci bahasa Inggris sederhana untuk pencarian stok foto/video Pexels.
6. {"WAJIB menyertakan #Shorts di dalam hashtags, description, dan 'Shorts' di tags karena rasio 9:16." if is_shorts else "Sertakan 3-5 hashtag relevan di hashtags dan di akhir description."}
7. Jangan gunakan emoji berlebihan di teks narasi agar hasil TTS terdengar natural dan bersih.
8. Judul maksimal 95 karakter, SEO-friendly dan memancing klik secara jujur.
"""

    try:
        raw = _call_gemini_structured(prompt, VideoScriptPlan.model_json_schema(), api_key=key)
        validated = VideoScriptPlan.model_validate(raw)
        data = validated.model_dump()

        # Guarantee #Shorts compliance for 9:16
        if is_shorts:
            if not any(h.lower() == "#shorts" for h in data["hashtags"]):
                data["hashtags"].insert(0, "#Shorts")
            if "#shorts" not in data["description"].lower():
                data["description"] = f"{data['description'].rstrip()}\n\n#Shorts"
            if not any(t.lower() == "shorts" for t in data["tags"]):
                data["tags"].append("Shorts")

        data["title"] = data["title"].strip()[:100]
        data["provider"] = cfg.gemini_text_model
        return data
    except Exception as exc:
        logger.warning("Falling back to built-in script template due to Gemini error: %s", exc)
        fallback = _build_fallback_script(topic, aspect_ratio, visual_style, duration_target, language)
        fallback["warning"] = str(exc)
        return fallback


def generate_viral_ideas(
    seed: str = "",
    language: str = "id",
    aspect_ratio: str = "9:16",
    api_key: str | None = None,
) -> Dict[str, Any]:
    """Suggest 5 viral YouTube video topic ideas using Gemini (with curated fallback)."""
    cfg = get_config()
    key = (api_key or cfg.gemini_api_key).strip()
    is_en = language.lower().startswith("en")
    fmt_label = "YouTube Shorts (9:16)" if aspect_ratio == "9:16" else "YouTube Reguler (16:9)"

    if not key:
        if is_en:
            ideas = [
                {
                    "topic": "5 Everyday Psychological Tricks That Quietly Boost Your Focus",
                    "hook": "Your brain decides whether to focus in the first 7 seconds...",
                    "angle": "High-retention psychology listicle with instant practical value.",
                },
                {
                    "topic": "Why Japan's Convenience Stores Are 10 Years Ahead of Everyone Else",
                    "hook": "Walk into a Tokyo convenience store at 2 AM and you'll see the future...",
                    "angle": "Strong curiosity gap combining travel, tech, and daily life.",
                },
                {
                    "topic": "The 2-Minute Rule That Fixes Procrastination Better Than Willpower",
                    "hook": "Stop waiting for motivation — it almost never shows up first.",
                    "angle": "Relatable self-improvement topic with high save & share rates.",
                },
                {
                    "topic": "How One Tiny Design Flaw Nearly Sank an Entire Space Mission",
                    "hook": "A single missing hyphen cost NASA millions of dollars...",
                    "angle": "Dramatic true story with clear storytelling arc.",
                },
                {
                    "topic": "3 Free AI Tools That Save Creators 10 Hours Every Week",
                    "hook": "If you still edit manually from scratch, you're working 5x harder...",
                    "angle": "Trending productivity & creator economy niche.",
                },
            ]
        else:
            ideas = [
                {
                    "topic": f"5 Fakta Psikologi Sehari-hari yang Bikin Fokus Naik Drastis{f' tentang {seed}' if seed else ''}",
                    "hook": "Otak kita ternyata menentukan fokus hanya dalam 7 detik pertama...",
                    "angle": "Topik psikologi praktis selalu tinggi retensi, save, dan share.",
                },
                {
                    "topic": "Kenapa Orang Jepang Jarang Terlambat? Rahasia Sistem Transportasi Mereka",
                    "hook": "Keterlambatan kereta 30 detik saja di Jepang bisa jadi berita nasional!",
                    "angle": "Curiosity gap kuat tentang budaya, sains, dan sistem modern.",
                },
                {
                    "topic": "Aturan 2 Menit yang Mengalahkan Rasa Malas Lebih Efektif dari Motivasi",
                    "hook": "Berhenti menunggu mood bagus — ini trik kecil yang dipakai orang produktif.",
                    "angle": "Relatable untuk pelajar & pekerja, cocok untuk Shorts maupun video reguler.",
                },
                {
                    "topic": "Misteri Lautan Dalam: 3 Makhluk Nyata yang Terlihat Seperti Alien",
                    "hook": "Lebih dari 80% lautan bumi belum pernah dijelajahi manusia...",
                    "angle": "Visual sinematik kuat, sangat cocok untuk efek Ken Burns & AI visual.",
                },
                {
                    "topic": "Cara Otak Kita Menyimpan Memori Saat Tidur — Penjelasan Animasi Sederhana",
                    "hook": "Begadang satu malam saja ternyata langsung mengubah cara kerja otakmu...",
                    "angle": "Edukasi sains populer yang evergreen dan mudah dicari di YouTube Search.",
                },
            ]
        return {"ideas": ideas, "provider": "builtin_fallback"}

    seed_clause = f"Fokuskan ide di sekitar niche/kata kunci: '{seed}'." if seed.strip() else "Pilih topik lintas niche populer (edukasi, sains unik, psikologi, sejarah, teknologi, atau produktivitas)."
    lang_clause = "English" if is_en else "Bahasa Indonesia"

    prompt = f"""Berikan tepat 5 ide topik video YouTube yang berpotensi viral dan tinggi retensi untuk format {fmt_label}.
{seed_clause}
Bahasa output: {lang_clause}.
Untuk setiap ide, sertakan:
- topic: judul/topik video yang jelas dan menarik
- hook: kalimat pembuka 3 detik pertama yang membuat penonton berhenti scroll
- angle: alasan singkat mengapa topik ini punya CTR dan watch-time tinggi
"""

    try:
        raw = _call_gemini_structured(prompt, ViralIdeasResponse.model_json_schema(), api_key=key)
        validated = ViralIdeasResponse.model_validate(raw)
        return {"ideas": [i.model_dump() for i in validated.ideas[:5]], "provider": cfg.gemini_text_model}
    except Exception as exc:
        logger.warning("Viral ideas Gemini error, falling back: %s", exc)
        fallback = generate_viral_ideas(seed=seed, language=language, aspect_ratio=aspect_ratio, api_key="")
        fallback["warning"] = str(exc)
        return fallback
