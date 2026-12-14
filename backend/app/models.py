"""Pydantic schemas for AutoTube Studio FastAPI endpoints."""

from __future__ import annotations

from typing import List, Literal, Optional

from pydantic import BaseModel, Field


class CreateProjectRequest(BaseModel):
    topic: str = Field(..., min_length=3, max_length=300)
    aspect_ratio: Literal["9:16", "16:9"] = "9:16"
    visual_style: Literal["cinematic", "stopmotion", "educational"] = "cinematic"
    voice: str = "id-ID-ArdiNeural"
    speech_rate: int = Field(default=0, ge=-35, le=45)
    duration_target: int = Field(default=60, ge=15, le=300)
    bgm_track: str = "lofi_chill"
    bgm_volume: float = Field(default=0.22, ge=0.0, le=1.0)
    language: str = "id"
    visibility: Literal["public", "unlisted", "private"] = "private"
    auto_publish: bool = False


class BatchProjectsRequest(BaseModel):
    topics: List[str] = Field(..., min_length=1, max_length=50)
    aspect_ratio: Literal["9:16", "16:9"] = "9:16"
    visual_style: Literal["cinematic", "stopmotion", "educational"] = "cinematic"
    voice: str = "id-ID-ArdiNeural"
    speech_rate: int = Field(default=0, ge=-35, le=45)
    duration_target: int = Field(default=60, ge=15, le=300)
    bgm_track: str = "lofi_chill"
    bgm_volume: float = Field(default=0.22, ge=0.0, le=1.0)
    language: str = "id"
    visibility: Literal["public", "unlisted", "private"] = "private"
    auto_publish: bool = False


class UpdateMetadataRequest(BaseModel):
    title: Optional[str] = Field(default=None, max_length=100)
    description: Optional[str] = Field(default=None, max_length=5000)
    tags: Optional[List[str]] = None
    category: Optional[str] = None
    visibility: Optional[Literal["public", "unlisted", "private"]] = None
    youtube_url: Optional[str] = None
    youtube_video_id: Optional[str] = None
    publish_status: Optional[str] = None


class PublishRequest(BaseModel):
    channel: Optional[Literal["zapier_sheets", "zapier_webhook", "agent_mcp"]] = None
    title: Optional[str] = None
    description: Optional[str] = None
    tags: Optional[List[str]] = None
    category: Optional[str] = None
    visibility: Optional[Literal["public", "unlisted", "private"]] = None
    override_bridge_url: Optional[str] = None
    override_webhook_url: Optional[str] = None


class ViralIdeasRequest(BaseModel):
    seed: str = ""
    language: str = "id"
    aspect_ratio: Literal["9:16", "16:9"] = "9:16"


class SettingsUpdateRequest(BaseModel):
    gemini_api_key: Optional[str] = None
    gemini_text_model: Optional[str] = None
    gemini_image_model: Optional[str] = None
    enable_gemini_images: Optional[bool] = None
    pexels_api_key: Optional[str] = None
    default_publish_channel: Optional[Literal["zapier_sheets", "zapier_webhook", "agent_mcp"]] = None
    google_sheets_bridge_url: Optional[str] = None
    zapier_webhook_url: Optional[str] = None
    zapier_webhook_auth_header: Optional[str] = None
    supabase_url: Optional[str] = None
    supabase_publishable_key: Optional[str] = None
    supabase_service_role_key: Optional[str] = None
    supabase_storage_bucket: Optional[str] = None
    public_base_url: Optional[str] = None
