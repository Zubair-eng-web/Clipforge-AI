"""Phase 14.1 split-screen engine: two ranges side by side (vertical divider) or stacked (horizontal divider).
Audio: A, B, mix or none. Both parts start together and the output is as long as the SHORTER part."""
from backend.editor.ops import has_audio
from backend.exporter.encode import enc_args, even, fit_chain
from backend.video_processing.ffmpeg_service import _run

_A = "aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo"
LAYOUTS = ("vertical", "horizontal")


def build_split(a, b, dst, *, layout="vertical", split=0.5, w=1280, h=720, fit="fill", audio="a",
                vol_a=1.0, vol_b=1.0, fps=30, quality="medium", on_progress=None, max_sec=None) -> float:
    """a, b: {path, start, end}. Returns the output length in seconds."""
    if layout not in LAYOUTS:
        raise ValueError(f"Unknown layout: {layout}")
    if fit not in ("fill", "fit"):
        raise ValueError(f"Unknown fit: {fit}")
    if audio not in ("a", "b", "mix", "none"):
        raise ValueError(f"Unknown audio mode: {audio}")
    if not 0.2 <= float(split) <= 0.8:
        raise ValueError("split must be between 0.2 and 0.8")
    dur = min(float(a["end"]) - float(a["start"]), float(b["end"]) - float(b["start"]))
    if max_sec:
        dur = min(dur, float(max_sec))
    if dur < 0.5:
        raise ValueError("Both parts need at least 0.5 seconds")
    w, h = even(w), even(h)
    if layout == "vertical":
        wa = even(w * float(split))
        pa, pb, stack = (wa, h), (w - wa, h), "hstack"
    else:
        ha = even(h * float(split))
        pa, pb, stack = (w, ha), (w, h - ha), "vstack"
    tail = f",fps={int(fps)}" if fps else ""
    parts = [
        f"[0:v]{fit_chain(pa[0], pa[1], fit)},setsar=1{tail},format=yuv420p[va]",
        f"[1:v]{fit_chain(pb[0], pb[1], fit)},setsar=1{tail},format=yuv420p[vb]",
        f"[va][vb]{stack}=inputs=2[v]",
    ]
    srcs = []
    if audio in ("a", "mix") and has_audio(a["path"]):
        srcs.append((0, float(vol_a)))
    if audio in ("b", "mix") and has_audio(b["path"]):
        srcs.append((1, float(vol_b)))
    if len(srcs) == 1:
        i, v = srcs[0]
        parts.append(f"[{i}:a:0]{_A},volume={v:.2f},apad=whole_dur={dur:.3f}[a]")
    elif len(srcs) == 2:
        parts.append(f"[0:a:0]{_A},volume={srcs[0][1]:.2f}[a0]")
        parts.append(f"[1:a:0]{_A},volume={srcs[1][1]:.2f}[a1]")
        parts.append(f"[a0][a1]amix=inputs=2:normalize=0,alimiter=limit=0.95,apad=whole_dur={dur:.3f}[a]")
    maps = ["-map", "[v]"] + (["-map", "[a]"] if srcs else ["-an"])
    args = ["-ss", f"{float(a['start']):.3f}", "-t", f"{dur:.3f}", "-i", str(a["path"]),
            "-ss", f"{float(b['start']):.3f}", "-t", f"{dur:.3f}", "-i", str(b["path"]),
            "-filter_complex", ";".join(parts), *maps, *enc_args("mp4", quality), "-t", f"{dur:.3f}", str(dst)]
    _run(args, dur, on_progress)
    return dur