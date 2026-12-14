"""Async SQLite repository mirroring the Supabase video_projects schema for local mode."""

from __future__ import annotations

import json
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

import aiosqlite

from ..engine.config import DB_PATH

JSON_COLUMNS = {"tags", "hashtags", "script_json", "logs"}


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _serialize_row(row: aiosqlite.Row) -> Dict[str, Any]:
    data = dict(row)
    for col in JSON_COLUMNS:
        raw = data.get(col)
        if isinstance(raw, str):
            try:
                data[col] = json.loads(raw)
            except Exception:
                data[col] = [] if col in {"tags", "hashtags", "logs"} else {}
        elif raw is None:
            data[col] = [] if col in {"tags", "hashtags", "logs"} else None
    data["auto_publish"] = bool(data.get("auto_publish", 0))
    return data


async def init_db() -> None:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    async with aiosqlite.connect(DB_PATH) as db:
        await db.execute("PRAGMA journal_mode=WAL;")
        await db.execute(
            """
            CREATE TABLE IF NOT EXISTS video_projects (
                id TEXT PRIMARY KEY,
                topic TEXT NOT NULL,
                aspect_ratio TEXT NOT NULL DEFAULT '9:16',
                visual_style TEXT NOT NULL DEFAULT 'cinematic',
                voice TEXT NOT NULL DEFAULT 'id-ID-ArdiNeural',
                speech_rate INTEGER NOT NULL DEFAULT 0,
                duration_target INTEGER NOT NULL DEFAULT 60,
                bgm_track TEXT NOT NULL DEFAULT 'lofi_chill',
                bgm_volume REAL NOT NULL DEFAULT 0.22,
                language TEXT NOT NULL DEFAULT 'id',
                status TEXT NOT NULL DEFAULT 'queued',
                stage TEXT NOT NULL DEFAULT 'queued',
                progress INTEGER NOT NULL DEFAULT 0,
                status_message TEXT NOT NULL DEFAULT 'Menunggu antrean render...',
                title TEXT NOT NULL DEFAULT '',
                description TEXT NOT NULL DEFAULT '',
                tags TEXT NOT NULL DEFAULT '[]',
                hashtags TEXT NOT NULL DEFAULT '[]',
                category TEXT NOT NULL DEFAULT 'Education',
                visibility TEXT NOT NULL DEFAULT 'private',
                script_json TEXT,
                video_url TEXT NOT NULL DEFAULT '',
                thumbnail_url TEXT NOT NULL DEFAULT '',
                subtitle_url TEXT NOT NULL DEFAULT '',
                video_local_path TEXT NOT NULL DEFAULT '',
                thumbnail_local_path TEXT NOT NULL DEFAULT '',
                duration_seconds REAL NOT NULL DEFAULT 0,
                file_size_mb REAL NOT NULL DEFAULT 0,
                resolution TEXT NOT NULL DEFAULT '',
                publish_status TEXT NOT NULL DEFAULT 'ready_pending',
                publish_channel TEXT NOT NULL DEFAULT '',
                publish_progress INTEGER NOT NULL DEFAULT 0,
                youtube_url TEXT NOT NULL DEFAULT '',
                youtube_video_id TEXT NOT NULL DEFAULT '',
                auto_publish INTEGER NOT NULL DEFAULT 0,
                batch_id TEXT NOT NULL DEFAULT '',
                error_message TEXT NOT NULL DEFAULT '',
                logs TEXT NOT NULL DEFAULT '[]',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
            """
        )
        await db.execute("CREATE INDEX IF NOT EXISTS idx_projects_created ON video_projects(created_at DESC)")
        await db.execute("CREATE INDEX IF NOT EXISTS idx_projects_status ON video_projects(status)")
        await db.commit()


async def create_project(payload: Dict[str, Any]) -> Dict[str, Any]:
    project_id = str(payload.get("id") or uuid.uuid4())
    now = _now_iso()
    record = {
        "id": project_id,
        "topic": payload["topic"].strip(),
        "aspect_ratio": payload.get("aspect_ratio", "9:16"),
        "visual_style": payload.get("visual_style", "cinematic"),
        "voice": payload.get("voice", "id-ID-ArdiNeural"),
        "speech_rate": int(payload.get("speech_rate", 0)),
        "duration_target": int(payload.get("duration_target", 60)),
        "bgm_track": payload.get("bgm_track", "lofi_chill"),
        "bgm_volume": float(payload.get("bgm_volume", 0.22)),
        "language": payload.get("language", "id"),
        "status": "queued",
        "stage": "queued",
        "progress": 0,
        "status_message": "Masuk antrean render...",
        "title": payload["topic"].strip()[:95],
        "description": "",
        "tags": json.dumps([]),
        "hashtags": json.dumps([]),
        "category": payload.get("category", "Education"),
        "visibility": payload.get("visibility", "private"),
        "script_json": None,
        "video_url": "",
        "thumbnail_url": "",
        "subtitle_url": "",
        "video_local_path": "",
        "thumbnail_local_path": "",
        "duration_seconds": 0.0,
        "file_size_mb": 0.0,
        "resolution": "",
        "publish_status": "not_ready",
        "publish_channel": payload.get("publish_channel", ""),
        "publish_progress": 0,
        "youtube_url": "",
        "youtube_video_id": "",
        "auto_publish": 1 if payload.get("auto_publish") else 0,
        "batch_id": payload.get("batch_id", ""),
        "error_message": "",
        "logs": json.dumps([{"timestamp": now, "stage": "queued", "progress": 0, "message": "Proyek dibuat dan masuk antrean."}]),
        "created_at": now,
        "updated_at": now,
    }

    cols = ", ".join(record.keys())
    placeholders = ", ".join(["?"] * len(record))
    async with aiosqlite.connect(DB_PATH) as db:
        await db.execute(f"INSERT INTO video_projects ({cols}) VALUES ({placeholders})", list(record.values()))
        await db.commit()

    return (await get_project(project_id)) or record


async def update_project(project_id: str, patch: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    if not patch:
        return await get_project(project_id)

    clean_patch: Dict[str, Any] = {}
    for k, v in patch.items():
        if k in JSON_COLUMNS:
            clean_patch[k] = json.dumps(v, ensure_ascii=False)
        elif k == "auto_publish":
            clean_patch[k] = 1 if v else 0
        else:
            clean_patch[k] = v

    clean_patch["updated_at"] = _now_iso()
    assignments = ", ".join(f"{col} = ?" for col in clean_patch.keys())
    values = list(clean_patch.values()) + [project_id]

    async with aiosqlite.connect(DB_PATH) as db:
        await db.execute(f"UPDATE video_projects SET {assignments} WHERE id = ?", values)
        await db.commit()

    return await get_project(project_id)


async def get_project(project_id: str) -> Optional[Dict[str, Any]]:
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        async with db.execute("SELECT * FROM video_projects WHERE id = ?", (project_id,)) as cur:
            row = await cur.fetchone()
            return _serialize_row(row) if row else None


async def list_projects(limit: int = 100) -> List[Dict[str, Any]]:
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        async with db.execute(
            "SELECT * FROM video_projects ORDER BY created_at DESC LIMIT ?",
            (limit,),
        ) as cur:
            rows = await cur.fetchall()
            return [_serialize_row(r) for r in rows]


async def delete_project(project_id: str) -> bool:
    async with aiosqlite.connect(DB_PATH) as db:
        cur = await db.execute("DELETE FROM video_projects WHERE id = ?", (project_id,))
        await db.commit()
        return cur.rowcount > 0
