"""Standalone CLI & Agent Runner: Render a topic directly to MP4 + JSON metadata."""

from __future__ import annotations

import argparse
import asyncio
import json
import uuid
from pathlib import Path

from ..engine.config import MEDIA_DIR
from ..engine.ffmpeg_check import check_ffmpeg
from ..engine.pipeline import run_video_pipeline


async def _run(args: argparse.Namespace) -> None:
    ff = check_ffmpeg()
    if not ff.available:
        raise SystemExit(f"ERROR: FFmpeg belum terpasang. {ff.install_hint}")

    project_id = args.project_id or f"cli_{uuid.uuid4().hex[:8]}"
    out_dir = Path(args.output_dir) if args.output_dir else (MEDIA_DIR / project_id)

    async def log_progress(stage: str, pct: int, msg: str, _patch=None) -> None:
        print(f"[{pct:3d}%] ({stage}) {msg}", flush=True)

    result = await run_video_pipeline(
        project_id=project_id,
        topic=args.topic,
        work_dir=out_dir,
        aspect_ratio=args.aspect_ratio,
        visual_style=args.style,
        voice=args.voice,
        speech_rate=args.rate,
        duration_target=args.duration,
        bgm_track=args.bgm,
        bgm_volume=args.bgm_volume,
        language=args.language,
        on_progress=log_progress,
    )

    summary_path = out_dir / "render_result.json"
    summary_path.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    print("\n=== RENDER SELESAI ===")
    print(json.dumps(
        {
            "project_id": result["project_id"],
            "title": result["title"],
            "video_path": result["video_path"],
            "thumbnail_path": result["thumbnail_path"],
            "duration_seconds": result["duration_seconds"],
            "file_size_mb": result["file_size_mb"],
            "resolution": result["resolution"],
            "summary_json": str(summary_path),
        },
        ensure_ascii=False,
        indent=2,
    ))


def main() -> None:
    parser = argparse.ArgumentParser(description="AutoTube Studio CLI Video Generator")
    parser.add_argument("--topic", required=True, help="Topik video yang ingin dibuat")
    parser.add_argument("--aspect-ratio", choices=["9:16", "16:9"], default="9:16")
    parser.add_argument("--style", choices=["cinematic", "stopmotion", "educational"], default="cinematic")
    parser.add_argument("--voice", default="id-ID-ArdiNeural")
    parser.add_argument("--rate", type=int, default=0, help="Kecepatan suara (-35 sampai 45)")
    parser.add_argument("--duration", type=int, default=30, help="Target durasi detik (30/60/150)")
    parser.add_argument("--bgm", default="lofi_chill", help="Track BGM bawaan atau 'none'")
    parser.add_argument("--bgm-volume", type=float, default=0.22)
    parser.add_argument("--language", default="id", choices=["id", "en"])
    parser.add_argument("--project-id", default="")
    parser.add_argument("--output-dir", default="")
    args = parser.parse_args()
    asyncio.run(_run(args))


if __name__ == "__main__":
    main()
