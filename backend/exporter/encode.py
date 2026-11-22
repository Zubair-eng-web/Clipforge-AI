"""Phase 14 shared helpers: quality presets, size planning, encoder arguments (FFmpeg only)."""

QUALITY = {  # name: (crf, x264 preset, audio bitrate)
    "low": (28, "veryfast", "128k"),
    "medium": (23, "veryfast", "160k"),
    "high": (20, "fast", "192k"),
    "max": (17, "medium", "256k"),
}
FORMATS = ("mp4", "mov", "webm")
RESOLUTIONS = ("480", "720", "1080", "1440", "source")
FPS_CHOICES = (0, 24, 25, 30, 50, 60)  # 0 = keep source fps
RATIO_PRESETS = {"reel": "9:16", "short": "9:16", "landscape": "16:9", "square": "1:1"}
KEEP_PRESETS = ("clip", "edited", "split")


def even(n) -> int:
    n = int(round(n))
    n -= n % 2
    return max(n, 2)


def ratio_dims(ratio: str, short: int):
    s = even(short)
    if ratio == "9:16":
        return s, even(s * 16 / 9)
    if ratio == "16:9":
        return even(s * 16 / 9), s
    if ratio == "1:1":
        return s, s
    raise ValueError(f"Unknown ratio: {ratio}")


def keep_dims(w: int, h: int, resolution: str):
    """Same shape as the source. A number limits the SHORT side (never upscales)."""
    if resolution == "source":
        return even(w), even(h)
    short = min(w, h)
    target = min(int(resolution), short)
    k = target / short
    return even(w * k), even(h * k)


def plan_size(preset: str, w: int, h: int, resolution: str):
    if preset in RATIO_PRESETS:
        short = min(w, h) if resolution == "source" else int(resolution)
        return ratio_dims(RATIO_PRESETS[preset], max(short, 2))
    return keep_dims(w, h, resolution)


def enc_args(fmt: str, quality: str):
    if quality not in QUALITY:
        raise ValueError(f"Unknown quality: {quality}")
    crf, preset, ab = QUALITY[quality]
    if fmt in ("mp4", "mov"):
        return ["-c:v", "libx264", "-preset", preset, "-crf", str(crf), "-pix_fmt", "yuv420p",
                "-c:a", "aac", "-b:a", ab, "-movflags", "+faststart"]
    if fmt == "webm":
        return ["-c:v", "libvpx-vp9", "-deadline", "realtime", "-cpu-used", "8", "-row-mt", "1", "-b:v", "0",
                "-crf", str(min(crf + 10, 63)), "-pix_fmt", "yuv420p", "-c:a", "libopus", "-b:a", ab]
    raise ValueError(f"Unknown format: {fmt}")


def fit_chain(w: int, h: int, fit: str) -> str:
    if fit == "fit":
        return (f"scale={w}:{h}:force_original_aspect_ratio=decrease,"
                f"pad={w}:{h}:(ow-iw)/2:(oh-ih)/2:color=black")
    if fit == "fill":
        return f"scale={w}:{h}:force_original_aspect_ratio=increase,crop={w}:{h}"
    raise ValueError(f"Unknown fit: {fit}")