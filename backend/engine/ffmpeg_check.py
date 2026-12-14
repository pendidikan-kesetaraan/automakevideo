"""FFmpeg, FFprobe, and system subtitle font checker."""

from __future__ import annotations

import platform
import shutil
import subprocess
from dataclasses import dataclass, asdict
from pathlib import Path
from typing import Optional


@dataclass
class FFmpegStatus:
    available: bool
    ffmpeg_path: Optional[str]
    ffprobe_path: Optional[str]
    version: Optional[str]
    has_libx264: bool
    has_ass_filter: bool
    subtitle_font_name: str
    install_hint: str

    def to_dict(self) -> dict:
        return asdict(self)


def detect_subtitle_font() -> str:
    """Detect a clean bold-capable sans-serif font available to libass / fontconfig."""
    candidates = [
        ("DejaVu Sans", [
            "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
            "/usr/share/fonts/TTF/DejaVuSans-Bold.ttf",
        ]),
        ("Liberation Sans", [
            "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
            "/usr/share/fonts/truetype/liberation2/LiberationSans-Bold.ttf",
        ]),
        ("Arial", [
            "C:/Windows/Fonts/arialbd.ttf",
            "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
        ]),
        ("Helvetica Neue", [
            "/System/Library/Fonts/HelveticaNeue.ttc",
        ]),
    ]
    for font_name, paths in candidates:
        for path_str in paths:
            if Path(path_str).exists():
                return font_name

    # Fallback via fc-list if available
    fc_list = shutil.which("fc-list")
    if fc_list:
        try:
            proc = subprocess.run(
                [fc_list, ":", "family"],
                capture_output=True,
                text=True,
                timeout=5,
                check=False,
            )
            families = {line.strip().split(",")[0] for line in proc.stdout.splitlines() if line.strip()}
            for preferred in ("DejaVu Sans", "Liberation Sans", "Noto Sans", "Ubuntu", "Arial"):
                if preferred in families:
                    return preferred
        except Exception:
            pass

    return "DejaVu Sans"


def get_install_hint() -> str:
    system = platform.system().lower()
    if system == "darwin":
        return "Pasang FFmpeg via Homebrew: brew install ffmpeg"
    if system == "windows":
        return "Pasang FFmpeg via Winget: winget install Gyan.FFmpeg (lalu restart terminal)"
    return "Pasang FFmpeg di Ubuntu/Debian: sudo apt-get update && sudo apt-get install -y ffmpeg fonts-dejavu-core"


def check_ffmpeg() -> FFmpegStatus:
    """Verify FFmpeg and FFprobe binaries and key capabilities."""
    ffmpeg_path = shutil.which("ffmpeg")
    ffprobe_path = shutil.which("ffprobe")
    font_name = detect_subtitle_font()
    hint = get_install_hint()

    if not ffmpeg_path or not ffprobe_path:
        return FFmpegStatus(
            available=False,
            ffmpeg_path=ffmpeg_path,
            ffprobe_path=ffprobe_path,
            version=None,
            has_libx264=False,
            has_ass_filter=False,
            subtitle_font_name=font_name,
            install_hint=hint,
        )

    version_line = None
    has_libx264 = False
    has_ass_filter = False

    try:
        ver_proc = subprocess.run(
            [ffmpeg_path, "-version"],
            capture_output=True,
            text=True,
            timeout=10,
            check=False,
        )
        if ver_proc.returncode == 0 and ver_proc.stdout:
            version_line = ver_proc.stdout.splitlines()[0].strip()

        enc_proc = subprocess.run(
            [ffmpeg_path, "-hide_banner", "-encoders"],
            capture_output=True,
            text=True,
            timeout=10,
            check=False,
        )
        has_libx264 = "libx264" in (enc_proc.stdout or "")

        flt_proc = subprocess.run(
            [ffmpeg_path, "-hide_banner", "-filters"],
            capture_output=True,
            text=True,
            timeout=10,
            check=False,
        )
        filters_out = flt_proc.stdout or ""
        has_ass_filter = (" ass " in filters_out) or (" subtitles " in filters_out)
    except Exception:
        pass

    return FFmpegStatus(
        available=bool(ffmpeg_path and ffprobe_path and version_line),
        ffmpeg_path=ffmpeg_path,
        ffprobe_path=ffprobe_path,
        version=version_line,
        has_libx264=has_libx264,
        has_ass_filter=has_ass_filter,
        subtitle_font_name=font_name,
        install_hint=hint,
    )
