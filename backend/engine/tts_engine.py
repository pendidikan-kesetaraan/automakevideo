"""Voiceover (edge-tts) and synchronized SRT/ASS subtitle generator."""

from __future__ import annotations

import asyncio
import logging
import subprocess
from dataclasses import dataclass
from pathlib import Path
from typing import Dict, List, Tuple

import edge_tts

from .ffmpeg_check import detect_subtitle_font

logger = logging.getLogger(__name__)

VOICE_CATALOG = [
    {
        "id": "id-ID-ArdiNeural",
        "label": "Ardi (Indonesia — Pria Natural)",
        "language": "id",
        "gender": "Male",
    },
    {
        "id": "id-ID-GadisNeural",
        "label": "Gadis (Indonesia — Wanita Natural)",
        "language": "id",
        "gender": "Female",
    },
    {
        "id": "en-US-AndrewNeural",
        "label": "Andrew (English US — Male Warm)",
        "language": "en",
        "gender": "Male",
    },
    {
        "id": "en-US-AriaNeural",
        "label": "Aria (English US — Female Expressive)",
        "language": "en",
        "gender": "Female",
    },
    {
        "id": "en-GB-RyanNeural",
        "label": "Ryan (English UK — Male Documentary)",
        "language": "en",
        "gender": "Male",
    },
    {
        "id": "en-US-AvaNeural",
        "label": "Ava (English US — Female Modern)",
        "language": "en",
        "gender": "Female",
    },
]


@dataclass
class SubtitleCue:
    start_sec: float
    end_sec: float
    text: str


@dataclass
class SceneAudioResult:
    scene_number: int
    audio_path: Path
    duration_sec: float
    cues: List[SubtitleCue]


def format_rate(rate_percent: int) -> str:
    """Convert integer speech speed delta (-30..40) to edge-tts rate string like '+10%'."""
    clamped = max(-35, min(45, int(rate_percent)))
    return f"+{clamped}%" if clamped >= 0 else f"{clamped}%"


def probe_duration(media_path: Path) -> float:
    """Measure exact media duration in seconds using ffprobe."""
    proc = subprocess.run(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "default=noprint_wrappers=1:nokey=1",
            str(media_path),
        ],
        capture_output=True,
        text=True,
        check=False,
    )
    if proc.returncode == 0 and proc.stdout.strip():
        try:
            return max(0.5, float(proc.stdout.strip()))
        except ValueError:
            pass
    return 3.0


def _group_words_into_cues(
    word_events: List[Tuple[float, float, str]],
    max_words: int,
    max_chars: int,
) -> List[SubtitleCue]:
    """Chunk timed word events into punchy, creator-friendly subtitle phrases."""
    cues: List[SubtitleCue] = []
    bucket: List[Tuple[float, float, str]] = []
    char_len = 0

    def flush() -> None:
        nonlocal bucket, char_len
        if not bucket:
            return
        text = " ".join(item[2].strip() for item in bucket if item[2].strip()).strip()
        if text:
            start = bucket[0][0]
            end = max(start + 0.25, bucket[-1][1])
            cues.append(SubtitleCue(start_sec=start, end_sec=end, text=text))
        bucket = []
        char_len = 0

    for start_s, end_s, word in word_events:
        w = word.strip()
        if not w:
            continue
        projected = char_len + len(w) + (1 if bucket else 0)
        if bucket and (len(bucket) >= max_words or projected > max_chars):
            flush()
        bucket.append((start_s, end_s, w))
        char_len += len(w) + (1 if len(bucket) > 1 else 0)
        if w.endswith((".", "!", "?", ";")) and len(bucket) >= 2:
            flush()

    flush()
    return cues


def _fallback_even_cues(text: str, duration_sec: float, max_words: int) -> List[SubtitleCue]:
    """Distribute subtitles evenly across a scene's audio duration when WordBoundary events are absent."""
    words = [w for w in text.strip().split() if w]
    if not words:
        return []
    chunks = [" ".join(words[i : i + max_words]) for i in range(0, len(words), max_words)]
    total_chars = sum(max(1, len(c)) for c in chunks)
    cursor = 0.0
    cues: List[SubtitleCue] = []
    for chunk in chunks:
        share = (max(1, len(chunk)) / total_chars) * duration_sec
        end = min(duration_sec, cursor + max(0.35, share))
        cues.append(SubtitleCue(start_sec=cursor, end_sec=end, text=chunk))
        cursor = end
    return cues


async def _synthesize_scene_edge_tts(
    text: str,
    voice: str,
    rate_str: str,
    out_mp3: Path,
    max_words: int,
    max_chars: int,
) -> Tuple[float, List[SubtitleCue]]:
    """Synthesize a single scene with edge-tts and capture word-level timestamps."""
    clean_text = " ".join(text.strip().split())
    communicate = edge_tts.Communicate(
        text=clean_text,
        voice=voice,
        rate=rate_str,
        boundary="WordBoundary",
    )

    word_events: List[Tuple[float, float, str]] = []
    audio_chunks = bytearray()

    async for chunk in communicate.stream():
        chunk_type = chunk.get("type")
        if chunk_type == "audio":
            audio_chunks.extend(chunk["data"])
        elif chunk_type in ("WordBoundary", "SentenceBoundary"):
            offset_sec = float(chunk.get("offset", 0)) / 10_000_000.0
            dur_sec = float(chunk.get("duration", 0)) / 10_000_000.0
            token = str(chunk.get("text", "")).strip()
            if token:
                word_events.append((offset_sec, offset_sec + max(0.1, dur_sec), token))

    if not audio_chunks:
        raise RuntimeError("edge-tts returned empty audio stream")

    out_mp3.write_bytes(bytes(audio_chunks))
    duration_sec = probe_duration(out_mp3)

    if word_events:
        cues = _group_words_into_cues(word_events, max_words=max_words, max_chars=max_chars)
    else:
        cues = _fallback_even_cues(clean_text, duration_sec, max_words=max_words)

    return duration_sec, cues


def _synthesize_fallback_silent_track(text: str, out_mp3: Path, max_words: int) -> Tuple[float, List[SubtitleCue]]:
    """Generate a timed quiet synthetic voice placeholder track only if edge-tts network is blocked."""
    words = max(4, len(text.split()))
    est_duration = max(2.5, min(18.0, words / 2.4))
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-f",
            "lavfi",
            "-i",
            f"anullsrc=r=44100:cl=stereo",
            "-t",
            f"{est_duration:.2f}",
            "-c:a",
            "libmp3lame",
            "-b:a",
            "128k",
            str(out_mp3),
        ],
        capture_output=True,
        check=True,
    )
    duration_sec = probe_duration(out_mp3)
    return duration_sec, _fallback_even_cues(text, duration_sec, max_words=max_words)


def _format_srt_time(seconds: float) -> str:
    ms = max(0, int(round(seconds * 1000)))
    h = ms // 3_600_000
    m = (ms % 3_600_000) // 60_000
    s = (ms % 60_000) // 1000
    rem = ms % 1000
    return f"{h:02d}:{m:02d}:{s:02d},{rem:03d}"


def _format_ass_time(seconds: float) -> str:
    cs = max(0, int(round(seconds * 100)))
    h = cs // 360_000
    m = (cs % 360_000) // 6_000
    s = (cs % 6_000) // 100
    rem = cs % 100
    return f"{h}:{m:02d}:{s:02d}.{rem:02d}"


def _escape_ass(text: str) -> str:
    return text.replace("\\", "\\\\").replace("{", "\\{").replace("}", "\\}").replace("\n", "\\N")


def write_srt(cues: List[SubtitleCue], out_path: Path) -> Path:
    lines: List[str] = []
    for idx, cue in enumerate(cues, start=1):
        lines.append(str(idx))
        lines.append(f"{_format_srt_time(cue.start_sec)} --> {_format_srt_time(cue.end_sec)}")
        lines.append(cue.text)
        lines.append("")
    out_path.write_text("\n".join(lines), encoding="utf-8")
    return out_path


def write_ass(cues: List[SubtitleCue], out_path: Path, aspect_ratio: str = "9:16") -> Path:
    """Write modern creator-style bold high-contrast ASS subtitles."""
    font_name = detect_subtitle_font()
    if aspect_ratio == "9:16":
        play_res_x, play_res_y = 1080, 1920
        font_size = 64
        margin_v = 340
        margin_lr = 85
        outline = 5
    else:
        play_res_x, play_res_y = 1920, 1080
        font_size = 56
        margin_v = 95
        margin_lr = 140
        outline = 4

    header = f"""[Script Info]
ScriptType: v4.00+
PlayResX: {play_res_x}
PlayResY: {play_res_y}
ScaledBorderAndShadow: yes
WrapStyle: 1

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Creator,{font_name},{font_size},&H00FFFFFF,&H0000D7FF,&H00101014,&H96000000,-1,0,0,0,100,100,0.5,0,1,{outline},3,2,{margin_lr},{margin_lr},{margin_v},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    event_lines: List[str] = []
    for cue in cues:
        start_str = _format_ass_time(cue.start_sec)
        end_str = _format_ass_time(cue.end_sec)
        # Subtle crisp pop-in animation using ASS \fscx/\fscy transform
        styled_text = (
            "{\\fscx92\\fscy92\\t(0,90,\\fscx100\\fscy100)}"
            + _escape_ass(cue.text.upper() if aspect_ratio == "9:16" else cue.text)
        )
        event_lines.append(f"Dialogue: 0,{start_str},{end_str},Creator,,0,0,0,,{styled_text}")

    out_path.write_text(header + "\n".join(event_lines) + "\n", encoding="utf-8")
    return out_path


def _concat_audio_with_gaps(scene_paths: List[Path], out_mp3: Path, gap_sec: float = 0.22) -> float:
    """Concatenate per-scene MP3s with natural breathing pauses into one clean narration.mp3."""
    if not scene_paths:
        raise ValueError("No scene audio files to concatenate")

    silence_path = out_mp3.parent / "_gap.mp3"
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-f",
            "lavfi",
            "-i",
            "anullsrc=r=44100:cl=stereo",
            "-t",
            f"{gap_sec:.3f}",
            "-c:a",
            "libmp3lame",
            "-b:a",
            "192k",
            str(silence_path),
        ],
        capture_output=True,
        check=True,
    )

    inputs: List[str] = []
    filter_parts: List[str] = []
    idx = 0
    for i, path in enumerate(scene_paths):
        inputs.extend(["-i", str(path)])
        filter_parts.append(f"[{idx}:a]aresample=44100,aformat=channel_layouts=stereo[a{idx}]")
        idx += 1
        if i < len(scene_paths) - 1:
            inputs.extend(["-i", str(silence_path)])
            filter_parts.append(f"[{idx}:a]aresample=44100,aformat=channel_layouts=stereo[a{idx}]")
            idx += 1

    concat_inputs = "".join(f"[a{k}]" for k in range(idx))
    filter_complex = ";".join(filter_parts) + f";{concat_inputs}concat=n={idx}:v=0:a=1[outa]"

    subprocess.run(
        [
            "ffmpeg",
            "-y",
            *inputs,
            "-filter_complex",
            filter_complex,
            "-map",
            "[outa]",
            "-c:a",
            "libmp3lame",
            "-b:a",
            "192k",
            str(out_mp3),
        ],
        capture_output=True,
        check=True,
    )
    silence_path.unlink(missing_ok=True)
    return probe_duration(out_mp3)


async def generate_voiceover_and_subtitles(
    scenes: List[Dict],
    work_dir: Path,
    voice: str = "id-ID-ArdiNeural",
    speech_rate: int = 0,
    aspect_ratio: str = "9:16",
) -> Dict:
    """Generate per-scene audio, concatenated narration.mp3, subtitles.srt, and subtitles.ass."""
    audio_dir = work_dir / "audio"
    audio_dir.mkdir(parents=True, exist_ok=True)
    rate_str = format_rate(speech_rate)
    max_words = 4 if aspect_ratio == "9:16" else 8
    max_chars = 24 if aspect_ratio == "9:16" else 52
    gap_sec = 0.22

    scene_timings: List[Dict] = []
    all_cues: List[SubtitleCue] = []
    scene_files: List[Path] = []
    used_fallback = False
    timeline_offset = 0.0

    for idx, scene in enumerate(scenes):
        scene_num = int(scene.get("scene_number", idx + 1))
        narration = str(scene.get("narration", "")).strip() or f"Adegan {scene_num}."
        scene_mp3 = audio_dir / f"scene_{scene_num:02d}.mp3"

        try:
            dur_sec, local_cues = await _synthesize_scene_edge_tts(
                text=narration,
                voice=voice,
                rate_str=rate_str,
                out_mp3=scene_mp3,
                max_words=max_words,
                max_chars=max_chars,
            )
        except Exception as exc:
            logger.warning("edge-tts failed for scene %d (%s); retrying once...", scene_num, exc)
            await asyncio.sleep(1.0)
            try:
                dur_sec, local_cues = await _synthesize_scene_edge_tts(
                    text=narration,
                    voice=voice,
                    rate_str=rate_str,
                    out_mp3=scene_mp3,
                    max_words=max_words,
                    max_chars=max_chars,
                )
            except Exception as exc2:
                logger.error("edge-tts retry failed for scene %d: %s — using timed fallback track", scene_num, exc2)
                used_fallback = True
                dur_sec, local_cues = _synthesize_fallback_silent_track(narration, scene_mp3, max_words=max_words)

        for cue in local_cues:
            all_cues.append(
                SubtitleCue(
                    start_sec=timeline_offset + cue.start_sec,
                    end_sec=timeline_offset + cue.end_sec,
                    text=cue.text,
                )
            )

        clip_duration = dur_sec + (gap_sec if idx < len(scenes) - 1 else 0.0)
        scene_timings.append(
            {
                "scene_number": scene_num,
                "start_sec": round(timeline_offset, 3),
                "duration_sec": round(clip_duration, 3),
                "speech_duration_sec": round(dur_sec, 3),
                "audio_path": str(scene_mp3),
            }
        )
        scene_files.append(scene_mp3)
        timeline_offset += clip_duration

    narration_mp3 = work_dir / "narration.mp3"
    total_duration = _concat_audio_with_gaps(scene_files, narration_mp3, gap_sec=gap_sec)

    srt_path = write_srt(all_cues, work_dir / "subtitles.srt")
    ass_path = write_ass(all_cues, work_dir / "subtitles.ass", aspect_ratio=aspect_ratio)

    return {
        "narration_path": str(narration_mp3),
        "srt_path": str(srt_path),
        "ass_path": str(ass_path),
        "total_duration": round(total_duration, 3),
        "scene_timings": scene_timings,
        "cue_count": len(all_cues),
        "tts_provider": "fallback_timed_silence" if used_fallback else "edge-tts",
    }
