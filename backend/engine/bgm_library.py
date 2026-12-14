"""Built-in royalty-free background music synthesizer and custom MP3 library."""

from __future__ import annotations

import logging
import subprocess
from pathlib import Path
from typing import Dict, List, Optional

from .config import BGM_DIR, CUSTOM_BGM_DIR

logger = logging.getLogger(__name__)

BUILTIN_BGM_TRACKS = [
    {
        "id": "none",
        "name": "Tanpa Musik Latar",
        "mood": "Clean Voiceover",
        "builtin": True,
        "filter": None,
    },
    {
        "id": "lofi_chill",
        "name": "Lo-Fi Study Warmth (Bawaan)",
        "mood": "Santai & Fokus",
        "builtin": True,
        "filter": (
            "aevalsrc=0.18*sin(2*PI*220*t)*(0.6+0.4*sin(2*PI*0.25*t))"
            "+0.12*sin(2*PI*277.18*t)*(0.5+0.5*sin(2*PI*0.18*t))"
            "+0.10*sin(2*PI*329.63*t)"
            "+0.08*sin(2*PI*110*t):s=44100:d=32,"
            "lowpass=f=1100,aecho=0.7:0.75:140:0.35,afade=t=in:st=0:d=2,afade=t=out:st=29.5:d=2.5"
        ),
    },
    {
        "id": "cinematic_pulse",
        "name": "Cinematic Deep Pulse (Bawaan)",
        "mood": "Dramatis & Dokumenter",
        "builtin": True,
        "filter": (
            "aevalsrc=0.22*sin(2*PI*73.42*t)*(0.55+0.45*sin(2*PI*0.5*t))"
            "+0.14*sin(2*PI*146.83*t)*(0.6+0.4*sin(2*PI*0.125*t))"
            "+0.09*sin(2*PI*220*t)*(0.5+0.5*sin(2*PI*0.25*t))"
            "+0.06*sin(2*PI*293.66*t):s=44100:d=32,"
            "lowpass=f=900,aecho=0.8:0.8:220:0.4,afade=t=in:st=0:d=2,afade=t=out:st=29.5:d=2.5"
        ),
    },
    {
        "id": "edu_soft_ambient",
        "name": "Edukasi Soft Ambient (Bawaan)",
        "mood": "Cerita & Penjelasan",
        "builtin": True,
        "filter": (
            "aevalsrc=0.16*sin(2*PI*261.63*t)*(0.5+0.5*sin(2*PI*0.2*t))"
            "+0.13*sin(2*PI*329.63*t)*(0.6+0.4*sin(2*PI*0.15*t))"
            "+0.11*sin(2*PI*392.00*t)*(0.5+0.5*sin(2*PI*0.1*t))"
            "+0.08*sin(2*PI*130.81*t):s=44100:d=32,"
            "lowpass=f=1400,aecho=0.6:0.7:160:0.3,afade=t=in:st=0:d=2,afade=t=out:st=29.5:d=2.5"
        ),
    },
    {
        "id": "tech_minimal",
        "name": "Tech Minimal Horizon (Bawaan)",
        "mood": "Teknologi & Modern",
        "builtin": True,
        "filter": (
            "aevalsrc=0.15*sin(2*PI*196.00*t)*(0.65+0.35*sin(2*PI*1.0*t))"
            "+0.12*sin(2*PI*293.66*t)*(0.5+0.5*sin(2*PI*0.5*t))"
            "+0.09*sin(2*PI*392.00*t)*(0.5+0.5*sin(2*PI*0.25*t))"
            "+0.09*sin(2*PI*98.00*t):s=44100:d=32,"
            "lowpass=f=1500,aecho=0.6:0.65:120:0.3,afade=t=in:st=0:d=1.5,afade=t=out:st=29.5:d=2.5"
        ),
    },
]


def ensure_builtin_bgm(track_id: str) -> Optional[Path]:
    """Ensure the requested built-in royalty-free BGM track exists on disk."""
    if not track_id or track_id == "none":
        return None

    spec = next((t for t in BUILTIN_BGM_TRACKS if t["id"] == track_id), None)
    if spec is None or not spec["filter"]:
        return None

    BGM_DIR.mkdir(parents=True, exist_ok=True)
    out_path = BGM_DIR / f"{track_id}.mp3"
    if out_path.exists() and out_path.stat().st_size > 8000:
        return out_path

    try:
        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-f",
                "lavfi",
                "-i",
                spec["filter"],
                "-ac",
                "2",
                "-c:a",
                "libmp3lame",
                "-b:a",
                "160k",
                str(out_path),
            ],
            capture_output=True,
            check=True,
        )
        return out_path
    except Exception as exc:
        logger.warning("Failed to synthesize builtin BGM '%s': %s", track_id, exc)
        return None


def resolve_bgm_path(bgm_track: str) -> Optional[Path]:
    """Resolve either a built-in BGM track ID or an uploaded custom MP3 filename."""
    if not bgm_track or bgm_track == "none":
        return None

    if bgm_track.startswith("custom:"):
        fname = Path(bgm_track.split("custom:", 1)[1]).name
        candidate = CUSTOM_BGM_DIR / fname
        return candidate if candidate.exists() else None

    # Direct file match in custom directory
    direct_custom = CUSTOM_BGM_DIR / Path(bgm_track).name
    if direct_custom.exists():
        return direct_custom

    return ensure_builtin_bgm(bgm_track)


def list_bgm_tracks() -> List[Dict]:
    """List built-in tracks plus any user-uploaded custom MP3 files."""
    tracks = [
        {
            "id": t["id"],
            "name": t["name"],
            "mood": t["mood"],
            "builtin": True,
        }
        for t in BUILTIN_BGM_TRACKS
    ]
    CUSTOM_BGM_DIR.mkdir(parents=True, exist_ok=True)
    for mp3 in sorted(CUSTOM_BGM_DIR.glob("*.mp3")):
        tracks.append(
            {
                "id": f"custom:{mp3.name}",
                "name": f"{mp3.stem} (Upload)",
                "mood": "Custom MP3",
                "builtin": False,
            }
        )
    return tracks
