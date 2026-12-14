"""Configuration loader and safe .env manager for AutoTube Studio."""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path
from typing import Dict

from dotenv import dotenv_values, load_dotenv

BACKEND_DIR = Path(__file__).resolve().parent.parent
ROOT_DIR = BACKEND_DIR.parent
ENV_FILE = BACKEND_DIR / ".env"

DATA_DIR = BACKEND_DIR / "data"
MEDIA_DIR = BACKEND_DIR / "media"
BGM_DIR = BACKEND_DIR / "assets" / "bgm"
CUSTOM_BGM_DIR = MEDIA_DIR / "bgm"
DB_PATH = DATA_DIR / "autotube.db"

for _directory in (DATA_DIR, MEDIA_DIR, BGM_DIR, CUSTOM_BGM_DIR):
    _directory.mkdir(parents=True, exist_ok=True)


def reload_env() -> None:
    """Reload backend/.env into os.environ without overriding explicit CI secrets unless present in file."""
    if ENV_FILE.exists():
        load_dotenv(ENV_FILE, override=True)


reload_env()


@dataclass
class AppConfig:
    gemini_api_key: str
    gemini_text_model: str
    gemini_image_model: str
    enable_gemini_images: bool
    pexels_api_key: str
    default_publish_channel: str
    google_sheets_bridge_url: str
    zapier_webhook_url: str
    zapier_webhook_auth_header: str
    supabase_url: str
    supabase_publishable_key: str
    supabase_service_role_key: str
    supabase_storage_bucket: str
    backend_host: str
    backend_port: int
    cors_origins: list[str]
    public_base_url: str


def get_config() -> AppConfig:
    """Build current runtime configuration from environment variables."""
    cors_raw = os.getenv(
        "CORS_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173,https://pendidikan-kesetaraan.github.io",
    )
    return AppConfig(
        gemini_api_key=os.getenv("GEMINI_API_KEY", "").strip(),
        gemini_text_model=os.getenv("GEMINI_TEXT_MODEL", "gemini-4-hydrogen").strip() or "gemini-4-hydrogen",
        gemini_image_model=os.getenv("GEMINI_IMAGE_MODEL", "gemini-nano-banana-2.1").strip() or "gemini-nano-banana-2.1",
        enable_gemini_images=os.getenv("ENABLE_GEMINI_IMAGES", "true").strip().lower() in {"1", "true", "yes", "on"},
        pexels_api_key=os.getenv("PEXELS_API_KEY", "").strip(),
        default_publish_channel=os.getenv("DEFAULT_PUBLISH_CHANNEL", "zapier_sheets").strip() or "zapier_sheets",
        google_sheets_bridge_url=os.getenv("GOOGLE_SHEETS_BRIDGE_URL", "").strip(),
        zapier_webhook_url=os.getenv("ZAPIER_WEBHOOK_URL", "").strip(),
        zapier_webhook_auth_header=os.getenv("ZAPIER_WEBHOOK_AUTH_HEADER", "").strip(),
        supabase_url=os.getenv("SUPABASE_URL", "").strip().rstrip("/"),
        supabase_publishable_key=os.getenv("SUPABASE_PUBLISHABLE_KEY", "").strip(),
        supabase_service_role_key=os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip(),
        supabase_storage_bucket=os.getenv("SUPABASE_STORAGE_BUCKET", "autotube-media").strip() or "autotube-media",
        backend_host=os.getenv("BACKEND_HOST", "0.0.0.0").strip() or "0.0.0.0",
        backend_port=int(os.getenv("BACKEND_PORT", "8000")),
        cors_origins=[o.strip() for o in cors_raw.split(",") if o.strip()],
        public_base_url=os.getenv("PUBLIC_BASE_URL", "http://localhost:8000").strip().rstrip("/"),
    )


ALLOWED_ENV_KEYS = {
    "GEMINI_API_KEY",
    "GEMINI_TEXT_MODEL",
    "GEMINI_IMAGE_MODEL",
    "ENABLE_GEMINI_IMAGES",
    "PEXELS_API_KEY",
    "DEFAULT_PUBLISH_CHANNEL",
    "GOOGLE_SHEETS_BRIDGE_URL",
    "ZAPIER_WEBHOOK_URL",
    "ZAPIER_WEBHOOK_AUTH_HEADER",
    "SUPABASE_URL",
    "SUPABASE_PUBLISHABLE_KEY",
    "SUPABASE_SERVICE_ROLE_KEY",
    "SUPABASE_STORAGE_BUCKET",
    "PUBLIC_BASE_URL",
}


def save_env_updates(updates: Dict[str, str]) -> None:
    """Safely persist whitelisted keys to backend/.env and update process environment."""
    existing: Dict[str, str] = {}
    if ENV_FILE.exists():
        for k, v in dotenv_values(ENV_FILE).items():
            if k and v is not None:
                existing[k] = v

    for key, value in updates.items():
        if key not in ALLOWED_ENV_KEYS:
            continue
        cleaned = str(value).replace("\n", "").replace("\r", "").strip()
        existing[key] = cleaned
        os.environ[key] = cleaned

    lines = [
        "# AutoTube Studio — Local Environment File (Auto-managed)",
        "# JANGAN commit file ini ke Git!",
        "",
    ]
    for key in sorted(existing.keys()):
        val = existing[key]
        if any(ch in val for ch in (" ", "#", '"', "'")):
            escaped = val.replace("\\", "\\\\").replace('"', '\\"')
            lines.append(f'{key}="{escaped}"')
        else:
            lines.append(f"{key}={val}")

    ENV_FILE.write_text("\n".join(lines) + "\n", encoding="utf-8")


def mask_secret(value: str) -> str:
    """Mask sensitive API keys for safe UI display."""
    if not value:
        return ""
    if len(value) <= 8:
        return "*" * len(value)
    return f"{value[:4]}...{value[-4:]}"
