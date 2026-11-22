"""Resolve a source (ready clip OR original video) plus a range. Used by export, split-screen, scene tools."""
from pathlib import Path

from fastapi import HTTPException

from backend.api.editor import _ready
from backend.database.models import Video
from backend.services.paths import resolve_storage
from backend.video_processing.ffprobe import probe


def resolve_source(db, clip_id, video_id, start=0.0, end=None) -> dict:
    if (clip_id is None) == (video_id is None):
        raise HTTPException(400, "Give exactly one of clip_id or video_id")
    if clip_id is not None:
        c = _ready(db, clip_id)
        rel, w, h, dur = c.file_path, c.width, c.height, float(c.duration_sec or 0.0)
        kind, sid, vid, base, title = "clip", c.id, c.video_id, float(c.start_sec or 0.0), c.title
    else:
        v = db.get(Video, video_id)
        if v is None:
            raise HTTPException(404, "Video not found")
        if v.width is None:
            raise HTTPException(400, "This file is audio only")
        rel, w, h, dur = v.stored_path, v.width, v.height, float(v.duration_sec or 0.0)
        kind, sid, vid, base, title = "video", v.id, v.id, 0.0, Path(v.original_name).stem
    if not (w and h and dur):
        try:
            info = probe(resolve_storage(rel))
            w, h, dur = w or info["width"], h or info["height"], dur or float(info["duration_sec"] or 0.0)
        except Exception:
            raise HTTPException(400, "Could not read this video file")
    start = float(start or 0.0)
    end = dur if end is None else min(float(end), dur)
    if end - start < 0.3:
        raise HTTPException(400, "The range must be at least 0.3 seconds long and inside the video")
    return {"kind": kind, "id": sid, "video_id": vid, "base_start": base, "title": title or "video",
            "w": int(w), "h": int(h), "dur": dur, "start": start, "end": end}