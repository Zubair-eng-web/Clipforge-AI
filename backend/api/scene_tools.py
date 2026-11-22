"""Phase 14.2 scene tools: unified scene timeline, merge (any order), save scenes or the full video as clip/reel/..."""
import json
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.api.clips import clip_dict
from backend.api.export import ExportBody, Fit, Fmt, Fps, Preset, Qual, Res, make_export
from backend.api.timeline import Transition
from typing import Literal
from backend.database.db import get_db
from backend.database.models import CategoryScene, Clip, Job, Scene, Video

router = APIRouter(prefix="/api/scene-tools", tags=["scene-tools"])
MAX_RANGES = 20


class Range(BaseModel):
    start: float = Field(ge=0)
    end: float = Field(gt=0)


class Pick(BaseModel):
    video_id: int
    scene_ids: Optional[list[int]] = Field(None, max_length=MAX_RANGES)  # AI category scene ids, in the order you want
    ranges: Optional[list[Range]] = Field(None, max_length=MAX_RANGES)   # or free ranges (raw cuts, adjusted scenes)


class MergeBody(Pick):
    transition: Transition = "none"
    transition_sec: float = Field(0.5, ge=0.2, le=2.0)
    ratio: Literal["first", "9:16", "1:1", "16:9"] = "first"
    title: str = Field("", max_length=200)


class SaveBody(Pick):
    full_video: bool = False
    preset: Preset = "clip"
    resolution: Res = "source"
    fps: Fps = 0
    format: Fmt = "mp4"
    quality: Qual = "medium"
    fit: Fit = "blur"
    title_prefix: str = Field("", max_length=120)


def _video(db, vid: int) -> Video:
    v = db.get(Video, vid)
    if v is None:
        raise HTTPException(404, "Video not found")
    if v.width is None:
        raise HTTPException(400, "This file is audio only")
    if not v.duration_sec:
        raise HTTPException(400, "This video has no known length")
    return v


def _ranges(db, v: Video, body: Pick, whole: bool = False):
    dur = float(v.duration_sec)
    if whole:
        raw = [(0.0, dur)]
    elif body.scene_ids:
        raw = []
        for sid in body.scene_ids:
            s = db.get(CategoryScene, sid)
            if s is None or s.video_id != v.id:
                raise HTTPException(404, f"Scene {sid} not found for this video")
            raw.append((float(s.start_sec), float(s.end_sec)))
    elif body.ranges:
        raw = [(r.start, r.end) for r in body.ranges]
    else:
        raise HTTPException(400, "Give scene_ids or ranges")
    out = []
    for a, b in raw:
        b = min(b, dur)
        if b - a < 0.3:
            raise HTTPException(400, f"A scene is shorter than 0.3 seconds ({a:g}-{b:g}) or outside the video")
        out.append((round(a, 3), round(b, 3)))
    return out


@router.get("/videos/{video_id}/timeline")
def timeline(video_id: int, db: Session = Depends(get_db)):
    v = _video(db, video_id)
    cuts = db.scalars(select(Scene).where(Scene.video_id == v.id).order_by(Scene.idx)).all()
    ai = db.scalars(select(CategoryScene).where(CategoryScene.video_id == v.id).order_by(CategoryScene.start_sec)).all()
    return {
        "video": {"id": v.id, "name": v.original_name, "duration_sec": v.duration_sec, "width": v.width, "height": v.height},
        "cuts": [{"idx": c.idx, "start_sec": c.start_sec, "end_sec": c.end_sec} for c in cuts],
        "ai": [{"id": s.id, "category": s.category, "start_sec": s.start_sec, "end_sec": s.end_sec,
                "confidence": s.confidence, "status": s.status, "description": s.description,
                "clip_id": s.clip_id} for s in ai],
    }


@router.post("/merge")
def merge(body: MergeBody, db: Session = Depends(get_db)):
    v = _video(db, body.video_id)
    rs = _ranges(db, v, body)
    if len(rs) < 2:
        raise HTTPException(400, "Pick at least 2 scenes to merge")
    t = body.transition_sec if body.transition != "none" else 0.0
    if t and any((b - a) < 2 * t - 1e-6 for a, b in rs):
        raise HTTPException(400, f"Every scene must be at least {2 * t:g}s for a {t:g}s transition")
    total = round(sum(b - a for a, b in rs) - (len(rs) - 1) * t, 3)
    title = body.title.strip() or f"Merged scenes ({len(rs)})"
    new = Clip(video_id=v.id, title=title[:200], start_sec=rs[0][0], end_sec=round(rs[0][0] + total, 3),
               duration_sec=total, status="pending")
    db.add(new)
    db.flush()
    job = Job(type="scene_merge", video_id=v.id, status="queued", payload=json.dumps({
        "video_id": v.id, "ranges": [{"start": a, "end": b} for a, b in rs], "new_clip_id": new.id,
        "ratio": body.ratio, "transition": body.transition, "transition_sec": body.transition_sec}))
    db.add(job)
    db.commit()
    db.refresh(new)
    db.refresh(job)
    return {"clip": clip_dict(new), "clip_id": new.id, "job_id": job.id, "duration_sec": total}


@router.post("/save")
def save(body: SaveBody, db: Session = Depends(get_db)):
    v = _video(db, body.video_id)
    rs = _ranges(db, v, body, whole=body.full_video)
    prefix = body.title_prefix.strip() or v.original_name.rsplit(".", 1)[0]
    items = []
    for i, (a, b) in enumerate(rs, 1):
        label = "full video" if body.full_video else f"scene {i:02d}"
        eb = ExportBody(video_id=v.id, start=a, end=b, preset=body.preset, resolution=body.resolution,
                        fps=body.fps, format=body.format, quality=body.quality, fit=body.fit,
                        title=f"{prefix} - {label} ({body.preset})")
        items.append({**make_export(db, eb), "start": a, "end": b})
    return {"items": items}