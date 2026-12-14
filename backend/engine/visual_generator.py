"""Multi-provider visual generator: Gemini Image API -> Pexels -> Pollinations.ai -> Local Procedural Canvas."""

from __future__ import annotations

import base64
import hashlib
import io
import logging
import math
import random
from pathlib import Path
from typing import Dict, List, Optional, Tuple
from urllib.parse import quote

import requests
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageOps

from .config import get_config

logger = logging.getLogger(__name__)


def resolution_for_aspect(aspect_ratio: str) -> Tuple[int, int]:
    return (1080, 1920) if aspect_ratio == "9:16" else (1920, 1080)


def _normalize_image(img: Image.Image, target_size: Tuple[int, int]) -> Image.Image:
    rgb = img.convert("RGB")
    return ImageOps.fit(rgb, target_size, method=Image.Resampling.LANCZOS, centering=(0.5, 0.5))


def _try_gemini_image(prompt: str, aspect_ratio: str, api_key: str, model_name: str) -> Optional[Image.Image]:
    if not api_key:
        return None
    try:
        from google import genai

        client = genai.Client(api_key=api_key)
        interaction = client.interactions.create(
            model=model_name,
            input=prompt,
            response_modalities=["image"],
            response_format={
                "type": "image",
                "aspect_ratio": aspect_ratio,
                "image_size": "1K",
            },
            store=False,
        )
        out_img = getattr(interaction, "output_image", None)
        if out_img and getattr(out_img, "data", None):
            raw = base64.b64decode(out_img.data)
            return Image.open(io.BytesIO(raw))
    except Exception as exc:
        logger.warning("Gemini image generation skipped (%s): %s", model_name, exc)
    return None


def _try_pexels_photo(keywords: str, aspect_ratio: str, pexels_key: str, scene_index: int) -> Optional[Image.Image]:
    if not pexels_key:
        return None
    orientation = "portrait" if aspect_ratio == "9:16" else "landscape"
    try:
        resp = requests.get(
            "https://api.pexels.com/v1/search",
            headers={"Authorization": pexels_key},
            params={
                "query": keywords or "cinematic abstract background",
                "orientation": orientation,
                "per_page": 6,
            },
            timeout=20,
        )
        resp.raise_for_status()
        photos = resp.json().get("photos") or []
        if not photos:
            return None
        chosen = photos[scene_index % len(photos)]
        src = chosen.get("src", {})
        img_url = src.get("large2x") or src.get("large") or src.get("original")
        if not img_url:
            return None
        img_resp = requests.get(img_url, timeout=25)
        img_resp.raise_for_status()
        return Image.open(io.BytesIO(img_resp.content))
    except Exception as exc:
        logger.warning("Pexels photo fetch failed for '%s': %s", keywords, exc)
        return None


def _try_pollinations_image(prompt: str, aspect_ratio: str, seed: int) -> Optional[Image.Image]:
    width, height = (768, 1344) if aspect_ratio == "9:16" else (1344, 768)
    encoded = quote(prompt[:420], safe="")
    url = f"https://image.pollinations.ai/prompt/{encoded}?width={width}&height={height}&seed={seed}&nologo=true&enhance=true"
    try:
        resp = requests.get(
            url,
            timeout=30,
            headers={"User-Agent": "AutoTubeStudio/1.0"},
        )
        content_type = resp.headers.get("content-type", "")
        if resp.status_code == 200 and "image" in content_type and len(resp.content) > 5000:
            return Image.open(io.BytesIO(resp.content))
        logger.warning("Pollinations returned status=%s content-type=%s", resp.status_code, content_type)
    except Exception as exc:
        logger.warning("Pollinations image request failed: %s", exc)
    return None


def _try_openverse_photo(keywords: str, aspect_ratio: str, scene_index: int) -> Optional[Image.Image]:
    """Free, zero-API-key CC-licensed high-resolution photography fallback via Openverse API."""
    aspect_param = "tall" if aspect_ratio == "9:16" else "wide"
    query = " ".join((keywords or "cinematic landscape").split()[:4])
    try:
        resp = requests.get(
            "https://api.openverse.org/v1/images/",
            params={
                "q": query,
                "aspect_ratio": aspect_param,
                "license_type": "commercial",
                "page_size": 8,
            },
            headers={"User-Agent": "AutoTubeStudio/1.0"},
            timeout=15,
        )
        if resp.status_code != 200:
            return None
        results = resp.json().get("results") or []
        if not results:
            return None
        for offset in range(min(4, len(results))):
            item = results[(scene_index + offset) % len(results)]
            img_url = item.get("url") or item.get("thumbnail")
            if not img_url:
                continue
            try:
                img_resp = requests.get(img_url, timeout=18, headers={"User-Agent": "AutoTubeStudio/1.0"})
                if img_resp.status_code == 200 and len(img_resp.content) > 8000:
                    img = Image.open(io.BytesIO(img_resp.content))
                    if img.width >= 480 and img.height >= 480:
                        return img
            except Exception:
                continue
    except Exception as exc:
        logger.warning("Openverse photo fetch failed for '%s': %s", query, exc)
    return None


def _render_procedural_canvas(
    prompt: str,
    target_size: Tuple[int, int],
    visual_style: str,
    scene_number: int,
    mood: str = "cinematic",
) -> Image.Image:
    """High-craft deterministic procedural artwork fallback so rendering never fails offline."""
    w, h = target_size
    seed_int = int(hashlib.sha256(f"{prompt}:{scene_number}:{visual_style}".encode()).hexdigest()[:8], 16)
    rng = random.Random(seed_int)

    palettes = {
        "dramatic": [(14, 18, 28), (44, 24, 34), (218, 68, 55), (245, 166, 35)],
        "curious": [(12, 22, 32), (20, 52, 74), (45, 180, 178), (240, 210, 140)],
        "informative": [(15, 23, 34), (26, 46, 68), (56, 152, 236), (245, 180, 75)],
        "inspiring": [(22, 18, 26), (72, 36, 30), (235, 118, 52), (255, 214, 130)],
        "uplifting": [(16, 26, 26), (24, 62, 54), (38, 196, 133), (250, 210, 110)],
    }
    colors = palettes.get(mood.lower(), palettes["dramatic"])
    c_top, c_bot, c_accent1, c_accent2 = colors

    # Base vertical gradient
    img = Image.new("RGB", (w, h), c_top)
    draw = ImageDraw.Draw(img)
    for y in range(0, h, 2):
        t = y / max(1, h - 1)
        r = int(c_top[0] + (c_bot[0] - c_top[0]) * t)
        g = int(c_top[1] + (c_bot[1] - c_top[1]) * t)
        b = int(c_top[2] + (c_bot[2] - c_top[2]) * t)
        draw.line([(0, y), (w, y), (0, y + 1), (w, y + 1)], fill=(r, g, b))

    # Atmospheric studio lighting orbs (blurred overlay)
    glow = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    gdraw = ImageDraw.Draw(glow)
    for idx in range(4):
        cx = int(w * rng.uniform(0.15, 0.85))
        cy = int(h * rng.uniform(0.15, 0.72))
        rad = int(min(w, h) * rng.uniform(0.22, 0.48))
        col = c_accent1 if idx % 2 == 0 else c_accent2
        alpha = rng.randint(42, 88)
        gdraw.ellipse([cx - rad, cy - rad, cx + rad, cy + rad], fill=(*col, alpha))

    glow = glow.filter(ImageFilter.GaussianBlur(radius=max(40, min(w, h) // 14)))
    img = Image.alpha_composite(img.convert("RGBA"), glow).convert("RGB")

    # Style-specific geometric foreground depth
    fg = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    fdraw = ImageDraw.Draw(fg)
    if visual_style == "stopmotion":
        # Tactile sculpted miniature hills / stacked clay rings
        for layer in range(5):
            y_base = int(h * (0.48 + layer * 0.09))
            points = [(0, h)]
            for x in range(0, w + 40, 40):
                wave = math.sin((x / w) * math.pi * (1.8 + layer * 0.4) + seed_int + layer) * (h * 0.035)
                points.append((x, int(y_base + wave)))
            points.append((w, h))
            shade = tuple(max(8, min(245, int(c_bot[k] + (c_accent1[k] - c_bot[k]) * (0.18 * layer)))) for k in range(3))
            fdraw.polygon(points, fill=(*shade, 215))
    else:
        # Clean architectural studio depth rings & light beams
        cx, cy = int(w * rng.uniform(0.35, 0.65)), int(h * rng.uniform(0.28, 0.52))
        for ring in range(1, 6):
            rr = int(min(w, h) * (0.10 * ring))
            fdraw.ellipse(
                [cx - rr, cy - rr, cx + rr, cy + rr],
                outline=(*c_accent2, max(18, 70 - ring * 10)),
                width=3,
            )
        # Subtle horizon silhouette
        horizon_y = int(h * 0.68)
        fdraw.rectangle([0, horizon_y, w, h], fill=(10, 12, 16, 130))

    img = Image.alpha_composite(img.convert("RGBA"), fg).convert("RGB")

    # Subtle vignette for high subtitle readability
    vig = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    vdraw = ImageDraw.Draw(vig)
    vdraw.rectangle([0, int(h * 0.62), w, h], fill=(8, 10, 14, 115))
    vig = vig.filter(ImageFilter.GaussianBlur(radius=60))
    img = Image.alpha_composite(img.convert("RGBA"), vig).convert("RGB")
    return img


def _load_bold_font(size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    font_candidates = [
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
        "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
        "C:/Windows/Fonts/arialbd.ttf",
    ]
    for path_str in font_candidates:
        if Path(path_str).exists():
            try:
                return ImageFont.truetype(path_str, size=size)
            except Exception:
                continue
    return ImageFont.load_default()


def create_thumbnail(hero_image_path: Path, title: str, out_path: Path) -> Path:
    """Create a 1280x720 YouTube-ready thumbnail from the hero scene with crisp studio typography."""
    base = Image.open(hero_image_path).convert("RGB")
    thumb = ImageOps.fit(base, (1280, 720), method=Image.Resampling.LANCZOS, centering=(0.5, 0.45))

    # Bottom gradient scrim for readable title
    scrim = Image.new("RGBA", (1280, 720), (0, 0, 0, 0))
    sdraw = ImageDraw.Draw(scrim)
    for y in range(300, 720):
        alpha = int(((y - 300) / 420) * 215)
        sdraw.line([(0, y), (1280, y)], fill=(10, 12, 16, alpha))
    thumb = Image.alpha_composite(thumb.convert("RGBA"), scrim).convert("RGB")

    draw = ImageDraw.Draw(thumb)
    font = _load_bold_font(56)
    clean_title = title.replace("#Shorts", "").replace("#shorts", "").strip()
    words = clean_title.split()
    lines: List[str] = []
    cur = ""
    for word in words:
        trial = f"{cur} {word}".strip()
        if len(trial) <= 28:
            cur = trial
        else:
            if cur:
                lines.append(cur)
            cur = word
        if len(lines) >= 2:
            break
    if cur and len(lines) < 3:
        lines.append(cur)

    # Red studio accent bar
    y_start = 720 - 58 - len(lines) * 68
    draw.rounded_rectangle([64, y_start - 20, 152, y_start - 10], radius=5, fill=(230, 57, 70))

    for i, line in enumerate(lines):
        y = y_start + i * 68
        draw.text((67, y + 3), line, font=font, fill=(0, 0, 0))
        draw.text((64, y), line, font=font, fill=(250, 250, 252))

    thumb.save(out_path, format="JPEG", quality=92, optimize=True)
    return out_path


def generate_scene_visuals(
    scenes: List[Dict],
    work_dir: Path,
    aspect_ratio: str = "9:16",
    visual_style: str = "cinematic",
    title: str = "AutoTube Studio",
    progress_cb=None,
) -> Dict:
    """Generate/fetch high-resolution scene images and thumbnail with automatic multi-provider fallback."""
    cfg = get_config()
    target_size = resolution_for_aspect(aspect_ratio)
    img_dir = work_dir / "visuals"
    img_dir.mkdir(parents=True, exist_ok=True)

    scene_images: List[Dict] = []
    providers_used: List[str] = []
    total = max(1, len(scenes))

    for idx, scene in enumerate(scenes):
        scene_num = int(scene.get("scene_number", idx + 1))
        visual_prompt = str(scene.get("visual_prompt", "")).strip() or f"Cinematic storytelling scene {scene_num}"
        keywords = str(scene.get("stock_keywords", "")).strip() or visual_prompt[:48]
        mood = str(scene.get("mood", "dramatic"))
        out_path = img_dir / f"scene_{scene_num:02d}.jpg"

        img: Optional[Image.Image] = None
        provider = ""

        # Tier 1: Gemini Image Generation (if API key set and enabled)
        if cfg.gemini_api_key and cfg.enable_gemini_images:
            img = _try_gemini_image(visual_prompt, aspect_ratio, cfg.gemini_api_key, cfg.gemini_image_model)
            if img is not None:
                provider = cfg.gemini_image_model

        # Tier 2: Pexels Stock Photography (if Pexels API key set)
        if img is None and cfg.pexels_api_key:
            img = _try_pexels_photo(keywords, aspect_ratio, cfg.pexels_api_key, idx)
            if img is not None:
                provider = "pexels"

        # Tier 3: Pollinations.ai (Free, zero API key)
        if img is None:
            seed = int(hashlib.md5(f"{title}:{scene_num}:{visual_prompt}".encode()).hexdigest()[:7], 16)
            img = _try_pollinations_image(visual_prompt, aspect_ratio, seed)
            if img is not None:
                provider = "pollinations.ai"

        # Tier 4: Openverse CC-licensed Photography (Free, zero API key)
        if img is None:
            img = _try_openverse_photo(keywords, aspect_ratio, idx)
            if img is not None:
                provider = "openverse"

        # Tier 5: Procedural Studio Artwork Fallback (guaranteed offline resilience)
        if img is None:
            img = _render_procedural_canvas(visual_prompt, target_size, visual_style, scene_num, mood=mood)
            provider = "procedural_studio"

        normalized = _normalize_image(img, target_size)
        normalized.save(out_path, format="JPEG", quality=93, optimize=True)

        providers_used.append(provider)
        scene_images.append(
            {
                "scene_number": scene_num,
                "image_path": str(out_path),
                "provider": provider,
            }
        )
        if progress_cb:
            progress_cb(idx + 1, total, provider)

    thumbnail_path = work_dir / "thumbnail.jpg"
    create_thumbnail(Path(scene_images[0]["image_path"]), title=title, out_path=thumbnail_path)

    return {
        "scene_images": scene_images,
        "thumbnail_path": str(thumbnail_path),
        "providers_used": list(dict.fromkeys(providers_used)),
    }
