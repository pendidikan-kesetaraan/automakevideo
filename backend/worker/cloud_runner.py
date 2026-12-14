"""GitHub Actions Cloud Worker: Renders queued Supabase projects with FFmpeg & uploads MP4 to Supabase Storage."""

from __future__ import annotations

import argparse
import asyncio
import logging
import os
import shutil
import tempfile
from pathlib import Path
from typing import Any, Dict, List, Optional

from supabase import Client, create_client

from ..engine.config import get_config
from ..engine.ffmpeg_check import check_ffmpeg
from ..engine.pipeline import run_video_pipeline
from ..engine.publisher import publish_to_youtube_zero_gcp

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
)
logger = logging.getLogger("autotube.cloud_runner")


def _get_supabase() -> Client:
    cfg = get_config()
    url = cfg.supabase_url or os.getenv("SUPABASE_URL", "").strip()
    key = cfg.supabase_service_role_key or os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    if not url or not key:
        raise RuntimeError("SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY wajib disetel pada GitHub Secrets.")
    return create_client(url, key)


def _upload_file(sb: Client, bucket: str, remote_path: str, local_path: Path, content_type: str) -> str:
    with local_path.open("rb") as f:
        sb.storage.from_(bucket).upload(
            path=remote_path,
            file=f,
            file_options={"content-type": content_type, "upsert": "true"},
        )
    return sb.storage.from_(bucket).get_public_url(remote_path)


def _update_row(sb: Client, project_id: str, data: Dict[str, Any]) -> None:
    allowed_fields = {
        "status",
        "stage",
        "progress",
        "status_message",
        "title",
        "description",
        "tags",
        "hashtags",
        "category",
        "visibility",
        "script_json",
        "video_url",
        "thumbnail_url",
        "subtitle_url",
        "duration_seconds",
        "file_size_mb",
        "resolution",
        "publish_status",
        "publish_channel",
        "publish_progress",
        "youtube_url",
        "youtube_video_id",
        "error_message",
        "logs",
    }
    clean = {k: v for k, v in data.items() if k in allowed_fields}
    if not clean:
        return
    sb.table("video_projects").update(clean).eq("id", project_id).execute()


async def process_cloud_project(sb: Client, project: Dict[str, Any], bucket: str) -> None:
    project_id = str(project["id"])
    logger.info("Memulai cloud render untuk proyek %s: %s", project_id, project.get("topic"))
    work_dir = Path(tempfile.mkdtemp(prefix=f"autotube_{project_id[:8]}_"))

    # Load per-user publish settings if available
    user_id = project.get("user_id")
    user_settings: Dict[str, Any] = {}
    if user_id:
        try:
            s_res = sb.table("studio_settings").select("*").eq("user_id", user_id).maybe_single().execute()
            user_settings = s_res.data or {}
        except Exception as exc:
            logger.warning("Could not load studio_settings for user %s: %s", user_id, exc)

    async def on_progress(stage: str, progress: int, message: str, patch: Optional[Dict[str, Any]]) -> None:
        update_payload: Dict[str, Any] = {
            "status": "processing",
            "stage": stage,
            "progress": min(progress, 94) if stage == "ready" else progress,
            "status_message": message,
        }
        if patch:
            update_payload.update(patch)
        await asyncio.to_thread(_update_row, sb, project_id, update_payload)

    try:
        result = await run_video_pipeline(
            project_id=project_id,
            topic=str(project["topic"]),
            work_dir=work_dir,
            aspect_ratio=str(project.get("aspect_ratio") or "9:16"),
            visual_style=str(project.get("visual_style") or "cinematic"),
            voice=str(project.get("voice") or "id-ID-ArdiNeural"),
            speech_rate=int(project.get("speech_rate") or 0),
            duration_target=int(project.get("duration_target") or 60),
            bgm_track=str(project.get("bgm_track") or "lofi_chill"),
            bgm_volume=float(project.get("bgm_volume") if project.get("bgm_volume") is not None else 0.22),
            language=str(project.get("language") or "id"),
            on_progress=on_progress,
        )

        await asyncio.to_thread(
            _update_row,
            sb,
            project_id,
            {
                "stage": "uploading_media",
                "progress": 96,
                "status_message": "Mengunggah hasil video MP4 & thumbnail ke Supabase Storage...",
            },
        )

        prefix = f"projects/{project_id}"
        video_url = await asyncio.to_thread(
            _upload_file, sb, bucket, f"{prefix}/final_video.mp4", Path(result["video_path"]), "video/mp4"
        )
        thumb_url = await asyncio.to_thread(
            _upload_file, sb, bucket, f"{prefix}/thumbnail.jpg", Path(result["thumbnail_path"]), "image/jpeg"
        )
        srt_url = await asyncio.to_thread(
            _upload_file, sb, bucket, f"{prefix}/subtitles.srt", Path(result["srt_path"]), "text/plain"
        )

        ready_payload = {
            "status": "ready",
            "stage": "ready",
            "progress": 100,
            "status_message": f"Video siap tayang! ({result['duration_seconds']:.1f}s, {result['file_size_mb']} MB)",
            "video_url": video_url,
            "thumbnail_url": thumb_url,
            "subtitle_url": srt_url,
            "duration_seconds": result["duration_seconds"],
            "file_size_mb": result["file_size_mb"],
            "resolution": result["resolution"],
            "publish_status": "ready",
            "error_message": "",
        }
        await asyncio.to_thread(_update_row, sb, project_id, ready_payload)

        # Optional Auto-Publish right after cloud render
        if project.get("auto_publish"):
            refreshed = {**project, **result, **ready_payload}
            pub_channel = (
                project.get("publish_channel")
                or user_settings.get("default_publish_channel")
                or get_config().default_publish_channel
            )
            try:
                pub_res = await asyncio.to_thread(
                    publish_to_youtube_zero_gcp,
                    project=refreshed,
                    video_public_url=video_url,
                    thumbnail_public_url=thumb_url,
                    channel=pub_channel,
                    override_bridge_url=user_settings.get("google_sheets_bridge_url") or None,
                    override_webhook_url=user_settings.get("zapier_webhook_url") or None,
                )
                await asyncio.to_thread(
                    _update_row,
                    sb,
                    project_id,
                    {
                        "publish_status": pub_res["status"],
                        "publish_channel": pub_res["publish_channel"],
                        "publish_progress": 100,
                        "youtube_url": pub_res.get("youtube_url", ""),
                        "youtube_video_id": pub_res.get("youtube_video_id", ""),
                        "status_message": pub_res["message"],
                    },
                )
            except Exception as pub_exc:
                logger.warning("Auto-publish gagal (video tetap siap di galeri): %s", pub_exc)
                await asyncio.to_thread(
                    _update_row,
                    sb,
                    project_id,
                    {
                        "publish_status": "failed",
                        "error_message": f"Auto-publish gagal: {pub_exc}",
                    },
                )
    except Exception as exc:
        logger.exception("Cloud render gagal untuk %s: %s", project_id, exc)
        await asyncio.to_thread(
            _update_row,
            sb,
            project_id,
            {
                "status": "failed",
                "stage": "failed",
                "status_message": f"Render gagal: {str(exc)[:240]}",
                "error_message": str(exc),
            },
        )
        raise
    finally:
        shutil.rmtree(work_dir, ignore_errors=True)


async def main_async(project_id: Optional[str], batch_id: Optional[str], max_jobs: int) -> None:
    ff = check_ffmpeg()
    if not ff.available:
        raise RuntimeError(f"FFmpeg tidak ditemukan pada GitHub Actions runner. {ff.install_hint}")
    logger.info("FFmpeg runner siap: %s", ff.version)

    sb = _get_supabase()
    bucket = get_config().supabase_storage_bucket

    jobs: List[Dict[str, Any]] = []
    if project_id:
        res = sb.table("video_projects").select("*").eq("id", project_id).execute()
        jobs = res.data or []
    elif batch_id:
        res = (
            sb.table("video_projects")
            .select("*")
            .eq("batch_id", batch_id)
            .in_("status", ["queued", "failed"])
            .order("created_at")
            .limit(max_jobs)
            .execute()
        )
        jobs = res.data or []
    else:
        res = (
            sb.table("video_projects")
            .select("*")
            .eq("status", "queued")
            .order("created_at")
            .limit(max_jobs)
            .execute()
        )
        jobs = res.data or []

    if not jobs:
        logger.info("Tidak ada proyek antrean (queued) yang perlu dirender.")
        return

    logger.info("Menemukan %d proyek untuk dirender di GitHub Actions.", len(jobs))
    for job in jobs:
        await process_cloud_project(sb, job, bucket=bucket)


def main() -> None:
    parser = argparse.ArgumentParser(description="AutoTube Studio GitHub Actions Cloud Renderer")
    parser.add_argument("--project-id", default="", help="Specific Supabase video_projects UUID")
    parser.add_argument("--batch-id", default="", help="Specific batch_id to process")
    parser.add_argument("--max-jobs", type=int, default=10, help="Maximum queued jobs per run")
    args = parser.parse_args()

    asyncio.run(
        main_async(
            project_id=args.project_id.strip() or None,
            batch_id=args.batch_id.strip() or None,
            max_jobs=args.max_jobs,
        )
    )


if __name__ == "__main__":
    main()
