"""FFmpeg Video Renderer: Smooth Ken Burns (30fps), Stopmotion (10fps + jitter), Auto-Ducking BGM, and ASS Subtitles."""

from __future__ import annotations

import logging
import subprocess
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from .bgm_library import resolve_bgm_path
from .ffmpeg_check import check_ffmpeg
from .tts_engine import probe_duration

logger = logging.getLogger(__name__)


def _escape_ffmpeg_filter_path(path: Path) -> str:
    """Escape a filesystem path safely for FFmpeg filter arguments like ass='...'."""
    raw = path.resolve().as_posix()
    raw = raw.replace("\\", "\\\\").replace(":", "\\:").replace("'", "\\'")
    return raw


def _render_single_scene_clip(
    image_path: Path,
    duration_sec: float,
    out_clip: Path,
    width: int,
    height: int,
    visual_style: str,
    scene_index: int,
) -> Path:
    """Render one animated scene clip with either Smooth Ken Burns or Stopmotion 10 FPS + jitter."""
    dur = max(1.0, float(duration_sec))
    fps = 30
    total_frames = max(30, int(round(dur * fps)))

    if visual_style == "stopmotion":
        # Authentic handcrafted 10 FPS stopmotion cadence + subtle organic handheld jitter + warm tactile grade
        sm_fps = 10
        sm_frames = max(10, int(round(dur * sm_fps)))
        overscale_w = int(width * 1.16)
        overscale_h = int(height * 1.16)
        # Subtle discrete step zoom (1.0 -> 1.08) + organic sinusoidal frame-stepped jitter
        jitter_x = f"(iw-ow)/2+6*sin(on*2.3+{scene_index})"
        jitter_y = f"(ih-oh)/2+5*cos(on*1.9+{scene_index})"
        zoom_expr = f"1.02+0.07*(on/{sm_frames})"
        vf = (
            f"scale={overscale_w}:{overscale_h}:force_original_aspect_ratio=increase,"
            f"crop={overscale_w}:{overscale_h},"
            f"zoompan=z='{zoom_expr}':x='iw/2-(iw/zoom/2)+{width*0.008:.1f}*sin(on*2.7+{scene_index})':"
            f"y='ih/2-(ih/zoom/2)+{height*0.006:.1f}*cos(on*2.1+{scene_index})':"
            f"d={sm_frames}:s={width}x{height}:fps={sm_fps},"
            f"eq=contrast=1.06:saturation=1.12:brightness=0.01,"
            f"fps={fps},format=yuv420p"
        )
        _ = jitter_x, jitter_y
    else:
        # Smooth Ken Burns alternating camera moves (zoom-in, zoom-out, pan-right, pan-left)
        overscale_w = int(width * 1.25)
        overscale_h = int(height * 1.25)
        mode = scene_index % 4
        if mode == 0:
            # Smooth slow zoom-in toward center
            z = f"1.0+0.12*(on/{total_frames})"
            x = "iw/2-(iw/zoom/2)"
            y = "ih/2-(ih/zoom/2)"
        elif mode == 1:
            # Smooth slow zoom-out from slight punch-in
            z = f"1.12-0.12*(on/{total_frames})"
            x = "iw/2-(iw/zoom/2)"
            y = "ih/2-(ih/zoom/2)"
        elif mode == 2:
            # Gentle pan left-to-right with subtle zoom
            z = "1.10"
            x = f"(iw-iw/zoom)*(0.2+0.6*(on/{total_frames}))"
            y = "ih/2-(ih/zoom/2)"
        else:
            # Gentle pan right-to-left with subtle zoom
            z = "1.10"
            x = f"(iw-iw/zoom)*(0.8-0.6*(on/{total_frames}))"
            y = "ih/2-(ih/zoom/2)"

        grade = "eq=contrast=1.04:saturation=1.08" if visual_style == "cinematic" else "eq=contrast=1.02:saturation=1.05"
        vf = (
            f"scale={overscale_w}:{overscale_h}:force_original_aspect_ratio=increase,"
            f"crop={overscale_w}:{overscale_h},"
            f"zoompan=z='{z}':x='{x}':y='{y}':d={total_frames}:s={width}x{height}:fps={fps},"
            f"{grade},format=yuv420p"
        )

    cmd = [
        "ffmpeg",
        "-y",
        "-loop",
        "1",
        "-i",
        str(image_path),
        "-vf",
        vf,
        "-t",
        f"{dur:.3f}",
        "-r",
        str(fps),
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "20",
        "-an",
        str(out_clip),
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True, check=False)
    if proc.returncode != 0:
        raise RuntimeError(f"FFmpeg scene {scene_index + 1} render error: {proc.stderr[-600:]}")
    return out_clip


def _concat_video_clips(clip_paths: List[Path], out_video: Path) -> Path:
    concat_file = out_video.parent / "clips_concat.txt"
    lines = [f"file '{p.resolve().as_posix()}'" for p in clip_paths]
    concat_file.write_text("\n".join(lines) + "\n", encoding="utf-8")

    cmd = [
        "ffmpeg",
        "-y",
        "-f",
        "concat",
        "-safe",
        "0",
        "-i",
        str(concat_file),
        "-c",
        "copy",
        str(out_video),
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True, check=False)
    if proc.returncode != 0:
        raise RuntimeError(f"FFmpeg concat error: {proc.stderr[-600:]}")
    return out_video


def render_final_video(
    scene_images: List[Dict],
    scene_timings: List[Dict],
    narration_path: Path,
    ass_path: Path,
    work_dir: Path,
    aspect_ratio: str = "9:16",
    visual_style: str = "cinematic",
    bgm_track: str = "lofi_chill",
    bgm_volume: float = 0.22,
    progress_cb=None,
) -> Dict:
    """Assemble scene clips, mix narration + auto-ducked BGM, burn modern ASS subtitles, export MP4."""
    ff_status = check_ffmpeg()
    if not ff_status.available:
        raise RuntimeError(f"FFmpeg tidak ditemukan di sistem. {ff_status.install_hint}")

    width, height = (1080, 1920) if aspect_ratio == "9:16" else (1920, 1080)
    clips_dir = work_dir / "clips"
    clips_dir.mkdir(parents=True, exist_ok=True)

    # Map scene_number -> image_path
    image_map = {int(item["scene_number"]): Path(item["image_path"]) for item in scene_images}
    clip_paths: List[Path] = []
    total_scenes = max(1, len(scene_timings))

    for idx, timing in enumerate(scene_timings):
        scene_num = int(timing["scene_number"])
        img_path = image_map.get(scene_num) or Path(scene_images[min(idx, len(scene_images) - 1)]["image_path"])
        clip_out = clips_dir / f"clip_{scene_num:02d}.mp4"
        _render_single_scene_clip(
            image_path=img_path,
            duration_sec=float(timing["duration_sec"]),
            out_clip=clip_out,
            width=width,
            height=height,
            visual_style=visual_style,
            scene_index=idx,
        )
        clip_paths.append(clip_out)
        if progress_cb:
            progress_cb(idx + 1, total_scenes, f"Merender adegan {idx + 1}/{total_scenes}")

    stitched_video = work_dir / "stitched_raw.mp4"
    _concat_video_clips(clip_paths, stitched_video)

    total_duration = probe_duration(narration_path)
    bgm_path: Optional[Path] = resolve_bgm_path(bgm_track)
    clamped_bgm_vol = max(0.0, min(1.0, float(bgm_volume)))

    final_mp4 = work_dir / "final_video.mp4"
    escaped_ass = _escape_ffmpeg_filter_path(ass_path)
    video_filter = f"ass='{escaped_ass}'" if (ass_path.exists() and ff_status.has_ass_filter) else "null"

    fade_start = max(0.0, total_duration - 1.2)

    if bgm_path and bgm_path.exists() and clamped_bgm_vol > 0.01:
        # True sidechain auto-ducking: BGM ducks smoothly when voice narration is active
        filter_complex = (
            f"[0:v]{video_filter}[vout];"
            f"[1:a]aresample=44100,aformat=channel_layouts=stereo,asplit=2[voice_mix][voice_sc];"
            f"[2:a]aresample=44100,aformat=channel_layouts=stereo,volume={clamped_bgm_vol:.3f},"
            f"afade=t=in:st=0:d=1.0,afade=t=out:st={fade_start:.2f}:d=1.2[bgm_lvl];"
            f"[bgm_lvl][voice_sc]sidechaincompress=threshold=0.03:ratio=5:attack=40:release=320:makeup=1[bgm_ducked];"
            f"[voice_mix][bgm_ducked]amix=inputs=2:duration=first:dropout_transition=2:normalize=0,"
            f"alimiter=limit=0.95[aout]"
        )
        cmd = [
            "ffmpeg",
            "-y",
            "-i",
            str(stitched_video),
            "-i",
            str(narration_path),
            "-stream_loop",
            "-1",
            "-i",
            str(bgm_path),
            "-filter_complex",
            filter_complex,
            "-map",
            "[vout]",
            "-map",
            "[aout]",
            "-t",
            f"{total_duration:.3f}",
            "-c:v",
            "libx264",
            "-preset",
            "fast",
            "-crf",
            "20",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            "-b:a",
            "192k",
            "-movflags",
            "+faststart",
            str(final_mp4),
        ]
    else:
        cmd = [
            "ffmpeg",
            "-y",
            "-i",
            str(stitched_video),
            "-i",
            str(narration_path),
            "-vf",
            video_filter,
            "-map",
            "0:v",
            "-map",
            "1:a",
            "-t",
            f"{total_duration:.3f}",
            "-c:v",
            "libx264",
            "-preset",
            "fast",
            "-crf",
            "20",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            "-b:a",
            "192k",
            "-movflags",
            "+faststart",
            str(final_mp4),
        ]

    if progress_cb:
        progress_cb(total_scenes, total_scenes, "Menggabungkan audio auto-ducking & subtitle...")

    proc = subprocess.run(cmd, capture_output=True, text=True, check=False)
    if proc.returncode != 0:
        raise RuntimeError(f"FFmpeg final assembly error: {proc.stderr[-800:]}")

    final_duration = probe_duration(final_mp4)
    file_size_mb = round(final_mp4.stat().st_size / (1024 * 1024), 2)

    # Cleanup heavy intermediate stitched file to keep storage lean
    stitched_video.unlink(missing_ok=True)

    return {
        "video_path": str(final_mp4),
        "duration_seconds": round(final_duration, 2),
        "file_size_mb": file_size_mb,
        "resolution": f"{width}x{height}",
        "used_bgm": bgm_path.name if (bgm_path and bgm_path.exists() and clamped_bgm_vol > 0.01) else "none",
    }
