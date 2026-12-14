"""Background sequential job queue for single & batch video rendering in local mode."""

from __future__ import annotations

import asyncio
import logging
from pathlib import Path
from typing import Optional

from ..engine.config import MEDIA_DIR, get_config
from ..engine.pipeline import run_video_pipeline
from ..engine.publisher import publish_to_youtube_zero_gcp
from . import db

logger = logging.getLogger(__name__)


def _upload_to_supabase_storage_if_configured(project_id: str, file_path: Path, content_type: str) -> Optional[str]:
    """Optionally mirror local rendered media to Supabase Storage so Zapier/YouTube can pull a public URL."""
    cfg = get_config()
    if not (cfg.supabase_url and cfg.supabase_service_role_key and file_path.exists()):
        return None
    try:
        from supabase import create_client

        client = create_client(cfg.supabase_url, cfg.supabase_service_role_key)
        remote_key = f"projects/{project_id}/{file_path.name}"
        with file_path.open("rb") as f:
            client.storage.from_(cfg.supabase_storage_bucket).upload(
                path=remote_key,
                file=f,
                file_options={"content-type": content_type, "upsert": "true"},
            )
        return client.storage.from_(cfg.supabase_storage_bucket).get_public_url(remote_key)
    except Exception as exc:
        logger.warning("Supabase Storage mirror skipped for %s: %s", file_path.name, exc)
        return None


class LocalRenderQueue:
    """In-process async worker executing queued video projects sequentially without blocking HTTP."""

    def __init__(self) -> None:
        self._queue: asyncio.Queue[str] = asyncio.Queue()
        self._task: Optional[asyncio.Task] = None

    def start(self) -> None:
        if self._task is None or self._task.done():
            self._task = asyncio.create_task(self._loop(), name="autotube-render-worker")

    async def stop(self) -> None:
        if self._task and not self._task.done():
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass

    async def enqueue(self, project_id: str) -> None:
        self.start()
        await self._queue.put(project_id)

    async def _loop(self) -> None:
        while True:
            project_id = await self._queue.get()
            try:
                await self._process(project_id)
            except Exception as exc:
                logger.exception("Render worker crashed for %s: %s", project_id, exc)
                await db.update_project(
                    project_id,
                    {
                        "status": "failed",
                        "stage": "failed",
                        "status_message": f"Render gagal: {str(exc)[:240]}",
                        "error_message": str(exc),
                    },
                )
            finally:
                self._queue.task_done()

    async def _process(self, project_id: str) -> None:
        project = await db.get_project(project_id)
        if not project:
            return

        work_dir = MEDIA_DIR / project_id
        cfg = get_config()

        async def on_progress(stage: str, progress: int, message: str, patch: Optional[dict]) -> None:
            status = "ready" if stage == "ready" else "processing"
            update_data = {
                "status": status,
                "stage": stage,
                "progress": progress,
                "status_message": message,
            }
            if patch:
                update_data.update(patch)
            await db.update_project(project_id, update_data)

        result = await run_video_pipeline(
            project_id=project_id,
            topic=project["topic"],
            work_dir=work_dir,
            aspect_ratio=project["aspect_ratio"],
            visual_style=project["visual_style"],
            voice=project["voice"],
            speech_rate=int(project["speech_rate"]),
            duration_target=int(project["duration_target"]),
            bgm_track=project["bgm_track"],
            bgm_volume=float(project["bgm_volume"]),
            language=project["language"],
            on_progress=on_progress,
        )

        # Mirror to Supabase Storage if configured, otherwise serve from local FastAPI static URL
        video_file = Path(result["video_path"])
        thumb_file = Path(result["thumbnail_path"])
        srt_file = Path(result["srt_path"])

        cloud_video_url = await asyncio.to_thread(
            _upload_to_supabase_storage_if_configured, project_id, video_file, "video/mp4"
        )
        cloud_thumb_url = await asyncio.to_thread(
            _upload_to_supabase_storage_if_configured, project_id, thumb_file, "image/jpeg"
        )
        cloud_srt_url = await asyncio.to_thread(
            _upload_to_supabase_storage_if_configured, project_id, srt_file, "text/plain"
        )

        base = cfg.public_base_url.rstrip("/")
        video_url = cloud_video_url or f"{base}/api/media/{project_id}/final_video.mp4"
        thumb_url = cloud_thumb_url or f"{base}/api/media/{project_id}/thumbnail.jpg"
        srt_url = cloud_srt_url or f"{base}/api/media/{project_id}/subtitles.srt"

        updated = await db.update_project(
            project_id,
            {
                "status": "ready",
                "stage": "ready",
                "progress": 100,
                "publish_status": "ready",
                "video_url": video_url,
                "thumbnail_url": thumb_url,
                "subtitle_url": srt_url,
                "video_local_path": str(video_file),
                "thumbnail_local_path": str(thumb_file),
                "duration_seconds": result["duration_seconds"],
                "file_size_mb": result["file_size_mb"],
                "resolution": result["resolution"],
            },
        )

        if updated and updated.get("auto_publish"):
            try:
                pub_res = await asyncio.to_thread(
                    publish_to_youtube_zero_gcp,
                    project=updated,
                    video_public_url=video_url,
                    thumbnail_public_url=thumb_url,
                )
                await db.update_project(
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
            except Exception as exc:
                logger.warning("Auto-publish failed for %s: %s", project_id, exc)


render_queue = LocalRenderQueue()
