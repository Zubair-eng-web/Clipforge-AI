"""Phase 14 jobs: export_render, splitscreen_create, scene_merge. All results are NEW files."""
import logging
import uuid

from backend import config
from backend.database.db import SessionLocal
from backend.database.models import Clip, Video
from backend.database.models_phase14 import ExportFile
from backend.editor.timeline import build_timeline
from backend.exporter.engine import render
from backend.reframing.reframe import RATIOS
from backend.services.paths import resolve_storage
from backend.splitscreen.engine import build_split
from backend.video_processing.ffmpeg_service import cut_clip
from backend.video_processing.ffprobe import probe
from backend.workers.caption_handlers import _set_clip
from backend.workers.editor_handlers import _finish_clip, _targets
from backend.workers.runner import JobCancelled, JobContext, register

log = logging.getLogger("clipforge.phase14")


def _src_path(kind: str, sid):
    with SessionLocal() as db:
        if kind == "clip":
            c = db.get(Clip, int(sid))
            rel = c.file_path if c else None
        else:
            v = db.get(Video, int(sid))
            rel = v.stored_path if v else None
    if not rel:
        raise RuntimeError("Source file is missing")
    p = resolve_storage(rel)
    if not p.is_file():
        raise RuntimeError("Source file is missing on disk")
    return p


def _cleanup(new_id, status, *paths):
    for p in paths:
        if p is not None:
            try:
                p.unlink(missing_ok=True)
            except OSError:
                pass
    if new_id:
        _set_clip(int(new_id), status=status)


@register("export_render")
def export_render(ctx: JobContext) -> None:
    p = ctx.payload
    new_id = p.get("new_clip_id")
    fmt = p.get("format", "mp4")
    try:
        src = _src_path(p["source_kind"], p["source_id"])
    except Exception:
        _cleanup(new_id, "failed")
        raise
    if new_id:
        _set_clip(int(new_id), status="processing")
        name, dst, thumb = _targets()
    else:
        name = uuid.uuid4().hex
        dst = config.STORAGE_DIR / "exports" / f"{name}.{fmt}"
        dst.parent.mkdir(parents=True, exist_ok=True)
        thumb = None
    try:
        total = render(src, dst, start=float(p["start"]), end=float(p["end"]), w=int(p["width"]),
                       h=int(p["height"]), fit=p.get("fit", "fill"), fps=int(p.get("fps") or 0), fmt=fmt,
                       quality=p.get("quality", "medium"), on_progress=ctx.progress)
        if new_id:
            _finish_clip(int(new_id), name, dst, thumb, total)
            if p.get("keep_poster") and p.get("source_kind") == "clip":
                try:
                    from backend.posters.service import copy_poster
                    copy_poster(int(p["source_id"]), int(new_id))
                except Exception:
                    log.exception("poster copy failed (export itself is fine)")
        else:
            info = probe(dst)
            with SessionLocal() as db:
                db.add(ExportFile(title=(p.get("title") or "Export")[:300], format=fmt,
                                  file_path=f"exports/{name}.{fmt}", size_bytes=dst.stat().st_size,
                                  width=info["width"], height=info["height"],
                                  duration_sec=info["duration_sec"] or total))
                db.commit()
    except JobCancelled:
        _cleanup(new_id, "cancelled", dst, thumb)
        raise
    except Exception:
        _cleanup(new_id, "failed", dst, thumb)
        raise


@register("splitscreen_create")
def splitscreen_create(ctx: JobContext) -> None:
    p = ctx.payload
    new_id = p.get("new_clip_id")
    preview = bool(p.get("preview"))
    try:
        pa = _src_path(p["a"]["kind"], p["a"]["id"])
        pb = _src_path(p["b"]["kind"], p["b"]["id"])
    except Exception:
        _cleanup(new_id, "failed")
        raise
    if preview:
        name = f"split_preview_{ctx.job_id}"
        dst = config.STORAGE_DIR / "temporary" / f"{name}.mp4"
        dst.parent.mkdir(parents=True, exist_ok=True)
        thumb = None
    else:
        _set_clip(int(new_id), status="processing")
        name, dst, thumb = _targets()
    try:
        total = build_split(
            {"path": pa, "start": p["a"]["start"], "end": p["a"]["end"]},
            {"path": pb, "start": p["b"]["start"], "end": p["b"]["end"]},
            dst, layout=p.get("layout", "vertical"), split=float(p.get("split", 0.5)),
            w=int(p["width"]), h=int(p["height"]), fit=p.get("fit", "fill"), audio=p.get("audio", "a"),
            vol_a=float(p.get("volume_a", 1.0)), vol_b=float(p.get("volume_b", 1.0)),
            fps=int(p.get("fps") or 0), quality=p.get("quality", "medium"),
            on_progress=ctx.progress, max_sec=p.get("max_sec"))
        if not preview:
            _finish_clip(int(new_id), name, dst, thumb, total)
    except JobCancelled:
        _cleanup(new_id, "cancelled", dst, thumb)
        raise
    except Exception:
        _cleanup(new_id, "failed", dst, thumb)
        raise


@register("scene_merge")
def scene_merge(ctx: JobContext) -> None:
    """Ranges of an ORIGINAL video -> each range is cut fast (seek first), then joined by the timeline engine."""
    p = ctx.payload
    new_id = int(p["new_clip_id"])
    with SessionLocal() as db:
        v = db.get(Video, int(p["video_id"]))
        if v is None:
            _cleanup(new_id, "failed")
            raise RuntimeError("Source video not found")
        rel, vw, vh = v.stored_path, v.width, v.height
    src = resolve_storage(rel)
    if not src.is_file():
        _cleanup(new_id, "failed")
        raise RuntimeError("Source video file is missing on disk")
    _set_clip(new_id, status="processing")
    name, dst, thumb = _targets()
    tmps = []
    try:
        ranges = p["ranges"]
        n = len(ranges)
        segs = []
        tdir = config.STORAGE_DIR / "temporary"
        tdir.mkdir(parents=True, exist_ok=True)
        for i, r in enumerate(ranges):
            t = tdir / f"merge_{uuid.uuid4().hex}.mp4"
            tmps.append(t)
            cut_clip(src, t, float(r["start"]), float(r["end"]), "accurate",
                     lambda x, i=i: ctx.progress((i + x) / n * 0.5))
            d = float(r["end"]) - float(r["start"])
            real = float(probe(t)["duration_sec"] or d)
            segs.append({"path": t, "start": 0.0, "end": min(d, real)})
        ratio = p.get("ratio", "first")
        if ratio == "first":
            fw, fh = vw, vh
            if not fw or not fh:
                i0 = probe(src)
                fw, fh = i0["width"], i0["height"]
        else:
            fw, fh = RATIOS[ratio]
        total = build_timeline(segs, dst, fw, fh, p.get("transition", "none"),
                               float(p.get("transition_sec", 0.5)), lambda x: ctx.progress(0.5 + x * 0.5))
        _finish_clip(new_id, name, dst, thumb, total)
    except JobCancelled:
        _cleanup(new_id, "cancelled", dst, thumb)
        raise
    except Exception:
        _cleanup(new_id, "failed", dst, thumb)
        raise
    finally:
        for t in tmps:
            t.unlink(missing_ok=True)