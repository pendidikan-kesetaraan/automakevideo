"""Zero-Google-Cloud 1-Click YouTube Publisher (Zapier Free Sheets Bridge, Zapier/Custom Webhook, Agent MCP Queue)."""

from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

import requests

from .config import get_config
from .ffmpeg_check import check_ffmpeg

logger = logging.getLogger(__name__)

YOUTUBE_CATEGORIES = {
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
    "Nonprofits & Activism": "29",
}


def build_publish_payload(
    project: Dict[str, Any],
    video_public_url: str,
    thumbnail_public_url: str = "",
) -> Dict[str, Any]:
    """Construct standardized YouTube publish payload shared across all zero-GCP publish channels."""
    tags = project.get("tags") or []
    if isinstance(tags, str):
        tags = [t.strip() for t in tags.split(",") if t.strip()]

    category_name = str(project.get("category") or "Education")
    category_id = YOUTUBE_CATEGORIES.get(category_name, "27")

    return {
        "project_id": str(project["id"]),
        "title": str(project.get("title") or project.get("topic") or "AutoTube Studio Video")[:100],
        "description": str(project.get("description") or ""),
        "tags": tags,
        "tags_csv": ", ".join(tags),
        "category": category_name,
        "category_id": category_id,
        "visibility": str(project.get("visibility") or "private").lower(),
        "aspect_ratio": str(project.get("aspect_ratio") or "9:16"),
        "video_url": video_public_url,
        "thumbnail_url": thumbnail_public_url,
        "requested_at": datetime.now(timezone.utc).isoformat(),
    }


def publish_to_youtube_zero_gcp(
    project: Dict[str, Any],
    video_public_url: str,
    thumbnail_public_url: str = "",
    channel: Optional[str] = None,
    override_bridge_url: Optional[str] = None,
    override_webhook_url: Optional[str] = None,
) -> Dict[str, Any]:
    """Dispatch a 1-Click YouTube publish request without Google Cloud Console or client_secret.json."""
    cfg = get_config()
    selected = (channel or cfg.default_publish_channel or "zapier_sheets").strip().lower()
    payload = build_publish_payload(project, video_public_url, thumbnail_public_url)

    if selected == "zapier_sheets":
        bridge_url = (override_bridge_url or cfg.google_sheets_bridge_url).strip()
        if not bridge_url:
            raise ValueError(
                "GOOGLE_SHEETS_BRIDGE_URL belum diisi. Isi URL Google Apps Script di menu Settings "
                "atau pilih jalur Agent MCP / Webhook."
            )
        if not video_public_url.startswith(("http://", "https://")):
            raise ValueError("Video harus memiliki URL publik (Supabase Storage / cloud URL) agar bisa diambil Zapier.")
        if "localhost" in video_public_url or "127.0.0.1" in video_public_url:
            raise ValueError(
                "URL video masih localhost. Aktifkan sinkronisasi Supabase Storage (gratis) atau jalankan di Mode Cloud "
                "agar Zapier bisa mengunduh file MP4."
            )

        resp = requests.post(bridge_url, json=payload, timeout=30)
        resp.raise_for_status()
        body = {}
        try:
            body = resp.json()
        except Exception:
            body = {"raw": resp.text[:300]}

        return {
            "status": "queued_zapier_free",
            "publish_channel": "zapier_sheets",
            "youtube_url": body.get("youtube_url") or "",
            "youtube_video_id": body.get("youtube_video_id") or "",
            "message": (
                "Berhasil dikirim ke Google Sheets Publish Queue! "
                "Zapier Free (Google Sheets -> YouTube Upload Video) akan mem-publish otomatis ke channel Anda."
            ),
            "provider_response": body,
        }

    if selected == "zapier_webhook":
        webhook_url = (override_webhook_url or cfg.zapier_webhook_url).strip()
        if not webhook_url:
            raise ValueError("ZAPIER_WEBHOOK_URL belum diisi di menu Settings.")
        if not video_public_url.startswith(("http://", "https://")):
            raise ValueError("URL video publik diperlukan untuk publish via Webhook.")

        headers = {"Content-Type": "application/json"}
        if cfg.zapier_webhook_auth_header:
            if ":" in cfg.zapier_webhook_auth_header:
                hk, hv = cfg.zapier_webhook_auth_header.split(":", 1)
                headers[hk.strip()] = hv.strip()
            else:
                headers["Authorization"] = cfg.zapier_webhook_auth_header

        resp = requests.post(webhook_url, json=payload, headers=headers, timeout=45)
        resp.raise_for_status()
        body: Dict[str, Any] = {}
        try:
            body = resp.json()
        except Exception:
            body = {"raw": resp.text[:300]}

        yt_url = (
            body.get("youtube_url")
            or body.get("url")
            or (f"https://youtu.be/{body['video_id']}" if body.get("video_id") else "")
        )
        yt_id = body.get("youtube_video_id") or body.get("video_id") or ""
        return {
            "status": "published" if yt_url else "queued_webhook",
            "publish_channel": "zapier_webhook",
            "youtube_url": yt_url,
            "youtube_video_id": yt_id,
            "message": (
                "Video berhasil dipublish ke YouTube!"
                if yt_url
                else "Webhook berhasil dipicu! Upload YouTube sedang diproses oleh alur Webhook/Zapier Anda."
            ),
            "provider_response": body,
        }

    if selected == "agent_mcp":
        return {
            "status": "publish_requested",
            "publish_channel": "agent_mcp",
            "youtube_url": "",
            "youtube_video_id": "",
            "message": (
                "Video ditandai SIAP PUBLISH via Agent (Zapier MCP). "
                "Katakan ke Agent di chat: 'Publish video siap tayang ke YouTube' untuk upload 1-klik langsung!"
            ),
            "payload": payload,
        }

    raise ValueError(f"Jalur publish tidak dikenal: {selected}")


def test_all_connections() -> Dict[str, Any]:
    """Test local & cloud dependencies: FFmpeg, Gemini API, Pexels API, Supabase, Sheets Bridge, Webhook."""
    cfg = get_config()
    results: List[Dict[str, Any]] = []

    # 1. FFmpeg
    ff = check_ffmpeg()
    results.append(
        {
            "service": "FFmpeg Video Engine",
            "ok": ff.available,
            "detail": ff.version if ff.available else ff.install_hint,
        }
    )

    # 2. Gemini API (modern google-genai Interactions API)
    if cfg.gemini_api_key:
        try:
            from google import genai

            client = genai.Client(api_key=cfg.gemini_api_key)
            inter = client.interactions.create(
                model=cfg.gemini_text_model,
                input="Reply with OK only.",
                store=False,
            )
            txt = (inter.output_text or "").strip()[:30]
            results.append(
                {
                    "service": f"Gemini API ({cfg.gemini_text_model})",
                    "ok": True,
                    "detail": f"Terhubung aktif (respon: {txt or 'OK'})",
                }
            )
        except Exception as exc:
            results.append(
                {
                    "service": "Gemini API",
                    "ok": False,
                    "detail": f"Gagal terhubung: {str(exc)[:140]}",
                }
            )
    else:
        results.append(
            {
                "service": "Gemini API",
                "ok": False,
                "detail": "Belum diisi (menggunakan template naskah bawaan sementara).",
            }
        )

    # 3. Pexels API (Optional)
    if cfg.pexels_api_key:
        try:
            r = requests.get(
                "https://api.pexels.com/v1/search",
                headers={"Authorization": cfg.pexels_api_key},
                params={"query": "nature", "per_page": 1},
                timeout=12,
            )
            results.append(
                {
                    "service": "Pexels Stock API",
                    "ok": r.status_code == 200,
                    "detail": "Terhubung (stok HD siap dipakai)" if r.status_code == 200 else f"HTTP {r.status_code}",
                }
            )
        except Exception as exc:
            results.append({"service": "Pexels Stock API", "ok": False, "detail": str(exc)[:120]})
    else:
        results.append(
            {
                "service": "Pexels Stock API (Opsional)",
                "ok": True,
                "detail": "Tidak diisi — visual otomatis memakai Gemini / Pollinations.ai gratis.",
            }
        )

    # 4. Supabase Cloud Storage
    if cfg.supabase_url and (cfg.supabase_service_role_key or cfg.supabase_publishable_key):
        try:
            key = cfg.supabase_service_role_key or cfg.supabase_publishable_key
            r = requests.get(
                f"{cfg.supabase_url}/rest/v1/",
                headers={"apikey": key, "Authorization": f"Bearer {key}"},
                timeout=10,
            )
            results.append(
                {
                    "service": "Supabase Cloud Sync",
                    "ok": r.status_code in (200, 404),
                    "detail": f"Terhubung ke {cfg.supabase_url}",
                }
            )
        except Exception as exc:
            results.append({"service": "Supabase Cloud Sync", "ok": False, "detail": str(exc)[:120]})
    else:
        results.append(
            {
                "service": "Supabase Cloud Sync",
                "ok": False,
                "detail": "Belum dikonfigurasi (mode lokal SQLite aktif).",
            }
        )

    # 5. Zero-GCP YouTube Bridge / Webhook
    if cfg.google_sheets_bridge_url:
        results.append(
            {
                "service": "YouTube Publish — Zapier Free (Google Sheets)",
                "ok": cfg.google_sheets_bridge_url.startswith("https://"),
                "detail": "URL Apps Script terpasang dan siap menerima antrean publish.",
            }
        )
    elif cfg.zapier_webhook_url:
        results.append(
            {
                "service": "YouTube Publish — Webhook Instan",
                "ok": cfg.zapier_webhook_url.startswith("https://"),
                "detail": "Webhook URL terpasang dan siap 1-Click Publish.",
            }
        )
    else:
        results.append(
            {
                "service": "YouTube Publish (Tanpa Google Cloud)",
                "ok": True,
                "detail": "Mode Agent Zapier MCP aktif. Anda juga bisa menambahkan URL Google Sheets Bridge atau Webhook di Settings.",
            }
        )

    return {"ok": all(item["ok"] for item in results[:1]), "checks": results}
