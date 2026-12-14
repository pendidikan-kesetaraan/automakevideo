"""GitHub Actions Cloud Worker for Google Sheets Mode (0 Supabase, 0 VPS, 0 Google Cloud).

Reads queued jobs from the AutoTube Google Sheets Apps Script API, renders MP4 via FFmpeg,
uploads media assets to a GitHub Release (up to 2 GB/file, free via built-in GITHUB_TOKEN),
updates live progress in Google Sheets, and triggers PublishQueue if auto_publish is enabled.
"""

from __future__ import annotations

import argparse
import asyncio
import logging
import os
import shutil
import tempfile
from pathlib import Path
from typing import Any, Dict, List, Optional

import requests

from ..engine.ffmpeg_check import check_ffmpeg
from ..engine.pipeline import run_video_pipeline

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
)
logger = logging.getLogger("autotube.sheets_runner")


class SheetsApiClient:
    def __init__(self, api_url: str, access_key: str = "") -> None:
        self.api_url = api_url.strip()
        self.access_key = access_key.strip()

    def call(self, action: str, payload: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        body: Dict[str, Any] = {
            "action": action,
            "payload": payload or {},
        }
        if self.access_key:
            body["access_key"] = self.access_key

        resp = requests.post(
            self.api_url,
            json=body,
            timeout=45,
            allow_redirects=True,
        )
        resp.raise_for_status()
        data = resp.json()
        if not data.get("ok", True):
            raise RuntimeError(data.get("error") or f"Sheets API action '{action}' gagal")
        return data

    def list_projects(self) -> List[Dict[str, Any]]:
        return self.call("list_projects").get("projects") or []

    def update_project(self, project_id: str, patch: Dict[str, Any]) -> Dict[str, Any]:
        return self.call("update_project", {"id": project_id, "patch": patch})

    def publish_youtube(self, project_id: str, channel: Optional[str] = None) -> Dict[str, Any]:
        payload: Dict[str, Any] = {"project_id": project_id}
        if channel:
            payload["channel"] = channel
        return self.call("publish_youtube", payload)


def _ensure_media_release(repo: str, token: str, tag: str = "autotube-media") -> Dict[str, Any]:
    """Ensure a dedicated GitHub Release exists to host rendered MP4 & thumbnails for free."""
    headers = {
        "Accept": "application/vnd.github+json",
        "Authorization": f"Bearer {token}",
        "X-GitHub-Api-Version": "2022-11-28",
    }
    get_url = f"https://api.github.com/repos/{repo}/releases/tags/{tag}"
    resp = requests.get(get_url, headers=headers, timeout=20)
    if resp.status_code == 200:
        return resp.json()

    create_url = f"https://api.github.com/repos/{repo}/releases"
    create_resp = requests.post(
        create_url,
        headers=headers,
        json={
            "tag_name": tag,
            "name": "AutoTube Studio Media Storage",
            "body": "Penyimpanan otomatis video MP4, thumbnail, dan subtitle hasil render AutoTube Studio.",
            "draft": False,
            "prerelease": False,
        },
        timeout=25,
    )
    create_resp.raise_for_status()
    return create_resp.json()


def _upload_release_asset(
    repo: str,
    token: str,
    release: Dict[str, Any],
    local_file: Path,
    asset_name: str,
    content_type: str,
) -> str:
    """Upload or replace a binary asset on the GitHub Release and return its public download URL."""
    headers = {
        "Accept": "application/vnd.github+json",
        "Authorization": f"Bearer {token}",
        "X-GitHub-Api-Version": "2022-11-28",
    }
    # Delete prior asset with identical name if re-rendering
    for existing in release.get("assets") or []:
        if existing.get("name") == asset_name and existing.get("id"):
            requests.delete(
                f"https://api.github.com/repos/{repo}/releases/assets/{existing['id']}",
                headers=headers,
                timeout=15,
            )

    upload_base = str(release["upload_url"]).split("{", 1)[0]
    upload_headers = {
        **headers,
        "Content-Type": content_type,
    }
    with local_file.open("rb") as fh:
        up_resp = requests.post(
            upload_base,
            params={"name": asset_name},
            headers=upload_headers,
            data=fh,
            timeout=180,
        )
    up_resp.raise_for_status()
    data = up_resp.json()
    return str(data["browser_download_url"])


async def process_sheets_project(
    sheets: SheetsApiClient,
    project: Dict[str, Any],
    repo: str,
    gh_token: str,
) -> None:
    project_id = str(project["id"])
    short_id = project_id.replace("-", "")[:12]
    logger.info("Memulai render Google Sheets mode untuk %s: %s", project_id, project.get("topic"))
    work_dir = Path(tempfile.mkdtemp(prefix=f"autotube_gs_{short_id}_"))

    async def on_progress(stage: str, progress: int, message: str, patch: Optional[Dict[str, Any]]) -> None:
        update_data: Dict[str, Any] = {
            "status": "processing",
            "stage": stage,
            "progress": min(progress, 94) if stage == "ready" else progress,
            "status_message": message,
        }
        if patch:
            for k in ("title", "description", "tags", "hashtags", "category", "duration_seconds", "logs"):
                if k in patch:
                    update_data[k] = patch[k]
        await asyncio.to_thread(sheets.update_project, project_id, update_data)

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
            sheets.update_project,
            project_id,
            {
                "stage": "uploading_media",
                "progress": 96,
                "status_message": "Mengunggah MP4 & thumbnail ke GitHub Releases Storage (gratis)...",
            },
        )

        release = await asyncio.to_thread(_ensure_media_release, repo, gh_token)
        video_url = await asyncio.to_thread(
            _upload_release_asset,
            repo,
            gh_token,
            release,
            Path(result["video_path"]),
            f"{short_id}_video.mp4",
            "video/mp4",
        )
        thumb_url = await asyncio.to_thread(
            _upload_release_asset,
            repo,
            gh_token,
            release,
            Path(result["thumbnail_path"]),
            f"{short_id}_thumb.jpg",
            "image/jpeg",
        )
        srt_url = await asyncio.to_thread(
            _upload_release_asset,
            repo,
            gh_token,
            release,
            Path(result["srt_path"]),
            f"{short_id}_subtitles.srt",
            "text/plain",
        )

        await asyncio.to_thread(
            sheets.update_project,
            project_id,
            {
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
            },
        )

        if project.get("auto_publish"):
            try:
                await asyncio.to_thread(sheets.publish_youtube, project_id)
                logger.info("Auto-publish berhasil dipicu untuk %s", project_id)
            except Exception as pub_exc:
                logger.warning("Auto-publish gagal untuk %s: %s", project_id, pub_exc)
    except Exception as exc:
        logger.exception("Sheets cloud render gagal untuk %s: %s", project_id, exc)
        await asyncio.to_thread(
            sheets.update_project,
            project_id,
            {
                "status": "failed",
                "stage": "failed",
                "status_message": f"Render gagal: {str(exc)[:220]}",
                "error_message": str(exc),
            },
        )
        raise
    finally:
        shutil.rmtree(work_dir, ignore_errors=True)


async def main_async(project_id: Optional[str], batch_id: Optional[str], max_jobs: int) -> None:
    ff = check_ffmpeg()
    if not ff.available:
        raise RuntimeError(f"FFmpeg tidak ditemukan. {ff.install_hint}")

    sheets_url = os.getenv("SHEETS_API_URL", "").strip()
    access_key = os.getenv("STUDIO_ACCESS_KEY", "").strip()
    gh_token = os.getenv("GITHUB_TOKEN", "").strip()
    gh_repo = os.getenv("GITHUB_REPOSITORY", "pendidikan-kesetaraan/automakevideo").strip()

    if not sheets_url:
        raise RuntimeError("SHEETS_API_URL belum disetel di GitHub Repository Secrets.")
    if not gh_token:
        raise RuntimeError("GITHUB_TOKEN tidak tersedia di environment GitHub Actions.")

    sheets = SheetsApiClient(sheets_url, access_key=access_key)
    all_projects = await asyncio.to_thread(sheets.list_projects)

    if project_id:
        jobs = [p for p in all_projects if str(p.get("id")) == project_id]
    elif batch_id:
        jobs = [
            p for p in all_projects
            if str(p.get("batch_id")) == batch_id and p.get("status") in ("queued", "failed")
        ][:max_jobs]
    else:
        jobs = [p for p in all_projects if p.get("status") == "queued"][:max_jobs]

    if not jobs:
        logger.info("Tidak ada proyek berstatus 'queued' pada Google Sheets.")
        return

    logger.info("Memproses %d proyek dari Google Sheets...", len(jobs))
    for job in jobs:
        await process_sheets_project(sheets, job, repo=gh_repo, gh_token=gh_token)


def main() -> None:
    parser = argparse.ArgumentParser(description="AutoTube Studio Google Sheets + GitHub Releases Worker")
    parser.add_argument("--project-id", default="")
    parser.add_argument("--batch-id", default="")
    parser.add_argument("--max-jobs", type=int, default=10)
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
