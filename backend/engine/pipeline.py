"""5-Stage End-to-End Video Production Pipeline Orchestrator."""

from __future__ import annotations

import asyncio
import json
import logging
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Awaitable, Callable, Dict, Optional

from .script_generator import generate_video_script
from .tts_engine import generate_voiceover_and_subtitles
from .video_renderer import render_final_video
from .visual_generator import generate_scene_visuals

logger = logging.getLogger(__name__)

ProgressCallback = Callable[[str, int, str, Optional[Dict[str, Any]]], Awaitable[None]]


async def run_video_pipeline(
    project_id: str,
    topic: str,
    work_dir: Path,
    aspect_ratio: str = "9:16",
    visual_style: str = "cinematic",
    voice: str = "id-ID-ArdiNeural",
    speech_rate: int = 0,
    duration_target: int = 60,
    bgm_track: str = "lofi_chill",
    bgm_volume: float = 0.22,
    language: str = "id",
    on_progress: Optional[ProgressCallback] = None,
) -> Dict[str, Any]:
    """Execute the full 5-stage pipeline from topic text to rendered MP4 + thumbnail + metadata."""
    work_dir.mkdir(parents=True, exist_ok=True)
    logs: list[Dict[str, str]] = []

    async def emit(stage: str, progress: int, message: str, patch: Optional[Dict[str, Any]] = None) -> None:
        entry = {
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "stage": stage,
            "progress": progress,
            "message": message,
        }
        logs.append(entry)
        logger.info("[%s] %s (%d%%): %s", project_id, stage, progress, message)
        if on_progress:
            merged_patch = dict(patch or {})
            merged_patch["logs"] = list(logs)
            await on_progress(stage, progress, message, merged_patch)

    # ------------------------------------------------------------------
    # Stage 1: AI Script & SEO Metadata
    # ------------------------------------------------------------------
    await emit("scripting", 10, f"Menyusun naskah & metadata SEO untuk topik: {topic[:60]}...")
    script_data = await asyncio.to_thread(
        generate_video_script,
        topic=topic,
        aspect_ratio=aspect_ratio,
        visual_style=visual_style,
        duration_target=duration_target,
        language=language,
    )
    (work_dir / "script.json").write_text(json.dumps(script_data, ensure_ascii=False, indent=2), encoding="utf-8")

    await emit(
        "scripting",
        22,
        f"Naskah selesai ({len(script_data['scenes'])} adegan, provider: {script_data.get('provider', 'ai')}).",
        patch={
            "title": script_data["title"],
            "description": script_data["description"],
            "tags": script_data["tags"],
            "hashtags": script_data.get("hashtags", []),
            "category": script_data.get("category", "Education"),
            "script_json": script_data,
        },
    )

    # ------------------------------------------------------------------
    # Stage 2: Voiceover (edge-tts) & Synchronized Subtitles (.srt / .ass)
    # ------------------------------------------------------------------
    await emit("voiceover", 30, f"Menghasilkan voiceover ({voice}) dan timestamp subtitle...")
    audio_data = await generate_voiceover_and_subtitles(
        scenes=script_data["scenes"],
        work_dir=work_dir,
        voice=voice,
        speech_rate=speech_rate,
        aspect_ratio=aspect_ratio,
    )
    await emit(
        "voiceover",
        46,
        f"Voiceover siap ({audio_data['total_duration']:.1f} detik, {audio_data['cue_count']} baris subtitle).",
        patch={"duration_seconds": audio_data["total_duration"]},
    )

    # ------------------------------------------------------------------
    # Stage 3: Visual Scene Generation + Thumbnail
    # ------------------------------------------------------------------
    await emit("visuals", 52, f"Menghasilkan visual {aspect_ratio} gaya '{visual_style}' untuk tiap adegan...")

    loop = asyncio.get_running_loop()

    def visual_cb(done: int, total: int, provider: str) -> None:
        pct = 52 + int((done / max(1, total)) * 22)
        asyncio.run_coroutine_threadsafe(
            emit("visuals", pct, f"Visual adegan {done}/{total} selesai ({provider})."),
            loop,
        )

    visual_data = await asyncio.to_thread(
        generate_scene_visuals,
        scenes=script_data["scenes"],
        work_dir=work_dir,
        aspect_ratio=aspect_ratio,
        visual_style=visual_style,
        title=script_data["title"],
        progress_cb=visual_cb,
    )
    await emit(
        "visuals",
        75,
        f"Semua visual & thumbnail siap (sumber: {', '.join(visual_data['providers_used'])}).",
    )

    # ------------------------------------------------------------------
    # Stage 4: Video Assembly & Rendering (FFmpeg)
    # ------------------------------------------------------------------
    await emit("rendering", 80, "Merender animasi kamera, auto-ducking musik latar & hardcoded subtitle (FFmpeg)...")

    def render_cb(done: int, total: int, msg: str) -> None:
        pct = 80 + int((done / max(1, total)) * 14)
        asyncio.run_coroutine_threadsafe(emit("rendering", min(95, pct), msg), loop)

    render_data = await asyncio.to_thread(
        render_final_video,
        scene_images=visual_data["scene_images"],
        scene_timings=audio_data["scene_timings"],
        narration_path=Path(audio_data["narration_path"]),
        ass_path=Path(audio_data["ass_path"]),
        work_dir=work_dir,
        aspect_ratio=aspect_ratio,
        visual_style=visual_style,
        bgm_track=bgm_track,
        bgm_volume=bgm_volume,
        progress_cb=render_cb,
    )

    result = {
        "project_id": project_id,
        "title": script_data["title"],
        "description": script_data["description"],
        "tags": script_data["tags"],
        "hashtags": script_data.get("hashtags", []),
        "category": script_data.get("category", "Education"),
        "script_json": script_data,
        "video_path": render_data["video_path"],
        "thumbnail_path": visual_data["thumbnail_path"],
        "srt_path": audio_data["srt_path"],
        "ass_path": audio_data["ass_path"],
        "duration_seconds": render_data["duration_seconds"],
        "file_size_mb": render_data["file_size_mb"],
        "resolution": render_data["resolution"],
        "visual_providers": visual_data["providers_used"],
        "tts_provider": audio_data["tts_provider"],
        "logs": logs,
    }

    # ------------------------------------------------------------------
    # Stage 5: Ready for Preview & 1-Click Publish
    # ------------------------------------------------------------------
    await emit(
        "ready",
        100,
        f"Video selesai! Durasi {render_data['duration_seconds']:.1f}s ({render_data['file_size_mb']} MB) — siap preview & 1-Click Publish.",
        patch={
            "duration_seconds": render_data["duration_seconds"],
            "file_size_mb": render_data["file_size_mb"],
            "resolution": render_data["resolution"],
        },
    )
    return result
