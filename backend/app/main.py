"""AutoTube Studio — FastAPI Backend Server (Local Mode & Hybrid Sync)."""

from __future__ import annotations

import asyncio
import logging
import re
import shutil
import uuid
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse

from ..engine.bgm_library import list_bgm_tracks
from ..engine.config import CUSTOM_BGM_DIR, MEDIA_DIR, get_config, mask_secret, save_env_updates
from ..engine.ffmpeg_check import check_ffmpeg
from ..engine.publisher import YOUTUBE_CATEGORIES, publish_to_youtube_zero_gcp, test_all_connections
from ..engine.script_generator import generate_viral_ideas
from ..engine.tts_engine import VOICE_CATALOG
from . import db
from .models import (
    BatchProjectsRequest,
    CreateProjectRequest,
    PublishRequest,
    SettingsUpdateRequest,
    UpdateMetadataRequest,
    ViralIdeasRequest,
)
from .worker import render_queue

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
)
logger = logging.getLogger("autotube.api")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    await db.init_db()
    ff = check_ffmpeg()
    if ff.available:
        logger.info("FFmpeg siap: %s (font subtitle: %s)", ff.version, ff.subtitle_font_name)
    else:
        logger.error(
            "\n"
            "========================================================================\n"
            "[PERINGATAN] FFmpeg TIDAK DITEMUKAN di sistem!\n"
            "Rendering video membutuhkan FFmpeg & FFprobe pada PATH.\n"
            "Solusi: %s\n"
            "========================================================================",
            ff.install_hint,
        )
    render_queue.start()
    yield
    await render_queue.stop()


app = FastAPI(
    title="AutoTube Studio API",
    version="1.0.0",
    description="AI Video Automation & Zero-Google-Cloud 1-Click YouTube Publisher",
    lifespan=lifespan,
)

_cfg = get_config()
app.add_middleware(
    CORSMiddleware,
    allow_origins=_cfg.cors_origins + ["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health")
async def health():
    cfg = get_config()
    ff = check_ffmpeg()
    return {
        "status": "ok" if ff.available else "degraded_no_ffmpeg",
        "mode": "local_fastapi",
        "ffmpeg": ff.to_dict(),
        "voices": VOICE_CATALOG,
        "bgm_tracks": list_bgm_tracks(),
        "categories": list(YOUTUBE_CATEGORIES.keys()),
        "default_publish_channel": cfg.default_publish_channel,
        "has_gemini_key": bool(cfg.gemini_api_key),
        "has_supabase_sync": bool(cfg.supabase_url and cfg.supabase_service_role_key),
    }


@app.post("/api/ideas")
async def viral_ideas(req: ViralIdeasRequest):
    data = await asyncio.to_thread(
        generate_viral_ideas,
        seed=req.seed,
        language=req.language,
        aspect_ratio=req.aspect_ratio,
    )
    return data


@app.get("/api/projects")
async def get_projects(limit: int = 100):
    items = await db.list_projects(limit=limit)
    return {"projects": items}


@app.get("/api/projects/{project_id}")
async def get_project_detail(project_id: str):
    item = await db.get_project(project_id)
    if not item:
        raise HTTPException(status_code=404, detail="Proyek video tidak ditemukan.")
    return item


@app.post("/api/projects")
async def create_video_project(req: CreateProjectRequest):
    ff = check_ffmpeg()
    if not ff.available:
        raise HTTPException(
            status_code=503,
            detail=f"FFmpeg belum terpasang di server lokal. {ff.install_hint}",
        )
    project = await db.create_project(req.model_dump())
    await render_queue.enqueue(project["id"])
    return project


@app.post("/api/projects/batch")
async def create_batch_projects(req: BatchProjectsRequest):
    ff = check_ffmpeg()
    if not ff.available:
        raise HTTPException(
            status_code=503,
            detail=f"FFmpeg belum terpasang di server lokal. {ff.install_hint}",
        )
    cleaned = [t.strip() for t in req.topics if t.strip()]
    if not cleaned:
        raise HTTPException(status_code=400, detail="Daftar topik tidak boleh kosong.")

    batch_id = f"batch_{uuid.uuid4().hex[:8]}"
    created = []
    base_cfg = req.model_dump(exclude={"topics"})
    for topic in cleaned:
        proj = await db.create_project({**base_cfg, "topic": topic, "batch_id": batch_id})
        await render_queue.enqueue(proj["id"])
        created.append(proj)

    return {"batch_id": batch_id, "count": len(created), "projects": created}


@app.patch("/api/projects/{project_id}")
async def update_project_metadata(project_id: str, req: UpdateMetadataRequest):
    existing = await db.get_project(project_id)
    if not existing:
        raise HTTPException(status_code=404, detail="Proyek video tidak ditemukan.")
    patch = req.model_dump(exclude_none=True)
    updated = await db.update_project(project_id, patch)
    return updated


@app.delete("/api/projects/{project_id}")
async def remove_project(project_id: str):
    deleted = await db.delete_project(project_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Proyek video tidak ditemukan.")
    folder = MEDIA_DIR / project_id
    if folder.exists() and folder.is_dir():
        shutil.rmtree(folder, ignore_errors=True)
    return {"deleted": True, "id": project_id}


@app.post("/api/projects/{project_id}/publish")
async def publish_project(project_id: str, req: PublishRequest):
    project = await db.get_project(project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Proyek video tidak ditemukan.")
    if project["status"] != "ready":
        raise HTTPException(status_code=400, detail="Video belum selesai dirender.")

    # Save any last-minute metadata edits from the publisher drawer
    meta_patch = req.model_dump(
        include={"title", "description", "tags", "category", "visibility"},
        exclude_none=True,
    )
    if meta_patch:
        project = await db.update_project(project_id, meta_patch) or project

    await db.update_project(
        project_id,
        {
            "publish_status": "uploading",
            "publish_progress": 35,
            "status_message": "Mengirim video ke jalur YouTube Publish...",
        },
    )

    try:
        pub_result = await asyncio.to_thread(
            publish_to_youtube_zero_gcp,
            project=project,
            video_public_url=project["video_url"],
            thumbnail_public_url=project.get("thumbnail_url", ""),
            channel=req.channel,
            override_bridge_url=req.override_bridge_url,
            override_webhook_url=req.override_webhook_url,
        )
    except Exception as exc:
        await db.update_project(
            project_id,
            {
                "publish_status": "failed",
                "publish_progress": 0,
                "error_message": str(exc),
                "status_message": f"Publish gagal: {str(exc)[:220]}",
            },
        )
        raise HTTPException(status_code=400, detail=str(exc))

    updated = await db.update_project(
        project_id,
        {
            "publish_status": pub_result["status"],
            "publish_channel": pub_result["publish_channel"],
            "publish_progress": 100,
            "youtube_url": pub_result.get("youtube_url", ""),
            "youtube_video_id": pub_result.get("youtube_video_id", ""),
            "status_message": pub_result["message"],
            "error_message": "",
        },
    )
    return {"project": updated, "publish_result": pub_result}


@app.post("/api/bgm/upload")
async def upload_custom_bgm(file: UploadFile = File(...)):
    if not file.filename or not file.filename.lower().endswith(".mp3"):
        raise HTTPException(status_code=400, detail="Hanya file .mp3 yang didukung untuk musik latar.")
    safe_stem = re.sub(r"[^a-zA-Z0-9_-]+", "_", Path(file.filename).stem).strip("_") or "custom_bgm"
    target = CUSTOM_BGM_DIR / f"{safe_stem}.mp3"
    content = await file.read()
    if len(content) > 25 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Ukuran file BGM maksimal 25 MB.")
    target.write_bytes(content)
    return {
        "id": f"custom:{target.name}",
        "name": f"{safe_stem} (Upload)",
        "tracks": list_bgm_tracks(),
    }


@app.get("/api/media/{project_id}/{filename}")
async def serve_media_file(project_id: str, filename: str):
    safe_id = Path(project_id).name
    safe_name = Path(filename).name
    target = MEDIA_DIR / safe_id / safe_name
    if not target.exists() or not target.is_file():
        raise HTTPException(status_code=404, detail="File media tidak ditemukan.")
    return FileResponse(path=target)


@app.get("/api/projects/{project_id}/download")
async def download_project_video(project_id: str):
    project = await db.get_project(project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Proyek tidak ditemukan.")
    target = MEDIA_DIR / Path(project_id).name / "final_video.mp4"
    if not target.exists():
        raise HTTPException(status_code=404, detail="File MP4 tidak ditemukan di disk lokal.")
    safe_title = re.sub(r"[^a-zA-Z0-9_-]+", "_", project.get("title") or project_id).strip("_")[:60]
    return FileResponse(
        path=target,
        media_type="video/mp4",
        filename=f"{safe_title or 'autotube_video'}.mp4",
    )


@app.get("/api/settings")
async def get_settings():
    cfg = get_config()
    return {
        "gemini_api_key_masked": mask_secret(cfg.gemini_api_key),
        "has_gemini_key": bool(cfg.gemini_api_key),
        "gemini_text_model": cfg.gemini_text_model,
        "gemini_image_model": cfg.gemini_image_model,
        "enable_gemini_images": cfg.enable_gemini_images,
        "pexels_api_key_masked": mask_secret(cfg.pexels_api_key),
        "has_pexels_key": bool(cfg.pexels_api_key),
        "default_publish_channel": cfg.default_publish_channel,
        "google_sheets_bridge_url": cfg.google_sheets_bridge_url,
        "zapier_webhook_url": cfg.zapier_webhook_url,
        "has_webhook_auth": bool(cfg.zapier_webhook_auth_header),
        "supabase_url": cfg.supabase_url,
        "has_supabase_service_key": bool(cfg.supabase_service_role_key),
        "supabase_storage_bucket": cfg.supabase_storage_bucket,
        "public_base_url": cfg.public_base_url,
    }


@app.post("/api/settings")
async def update_settings(req: SettingsUpdateRequest):
    mapping = {
        "gemini_api_key": "GEMINI_API_KEY",
        "gemini_text_model": "GEMINI_TEXT_MODEL",
        "gemini_image_model": "GEMINI_IMAGE_MODEL",
        "enable_gemini_images": "ENABLE_GEMINI_IMAGES",
        "pexels_api_key": "PEXELS_API_KEY",
        "default_publish_channel": "DEFAULT_PUBLISH_CHANNEL",
        "google_sheets_bridge_url": "GOOGLE_SHEETS_BRIDGE_URL",
        "zapier_webhook_url": "ZAPIER_WEBHOOK_URL",
        "zapier_webhook_auth_header": "ZAPIER_WEBHOOK_AUTH_HEADER",
        "supabase_url": "SUPABASE_URL",
        "supabase_publishable_key": "SUPABASE_PUBLISHABLE_KEY",
        "supabase_service_role_key": "SUPABASE_SERVICE_ROLE_KEY",
        "supabase_storage_bucket": "SUPABASE_STORAGE_BUCKET",
        "public_base_url": "PUBLIC_BASE_URL",
    }
    raw = req.model_dump(exclude_none=True)
    env_updates = {}
    for field_name, env_key in mapping.items():
        if field_name in raw:
            val = raw[field_name]
            if isinstance(val, bool):
                env_updates[env_key] = "true" if val else "false"
            else:
                env_updates[env_key] = str(val)

    save_env_updates(env_updates)
    return {"saved": True, "settings": await get_settings()}


@app.post("/api/settings/test")
async def test_settings_connections():
    return await asyncio.to_thread(test_all_connections)
