"""Phase 14 export engine: one range of one file -> one new file. Source is never modified."""
from backend.exporter.encode import enc_args, fit_chain
from backend.video_processing.ffmpeg_service import _run


def render(src, dst, *, start, end, w, h, fit="fill", fps=0, fmt="mp4", quality="medium", on_progress=None) -> float:
    dur = float(end) - float(start)
    if dur < 0.3:
        raise ValueError("The range must be at least 0.3 seconds long")
    w, h = int(w), int(h)
    tail = f",fps={int(fps)}" if fps else ""
    if fit == "blur":
        bw, bh = max(w // 8, 2), max(h // 8, 2)
        graph = (
            "[0:v]split=2[bg][fg];"
            f"[bg]scale={w}:{h}:force_original_aspect_ratio=increase,crop={w}:{h},"
            f"scale={bw}:{bh},boxblur=3:1,scale={w}:{h}[b];"
            f"[fg]scale={w}:{h}:force_original_aspect_ratio=decrease[f];"
            f"[b][f]overlay=(W-w)/2:(H-h)/2,setsar=1{tail},format=yuv420p[v]"
        )
    else:
        graph = f"[0:v]{fit_chain(w, h, fit)},setsar=1{tail},format=yuv420p[v]"
    args = ["-ss", f"{float(start):.3f}", "-i", str(src), "-t", f"{dur:.3f}",
            "-filter_complex", graph, "-map", "[v]", "-map", "0:a:0?", *enc_args(fmt, quality), str(dst)]
    _run(args, dur, on_progress)
    return dur