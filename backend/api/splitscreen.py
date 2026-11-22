"""Phase 14.1 split-screen API. A part is a ready clip OR a range of an original video."""
import json
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from backend import config
from backend.api.clips import clip_dict
from backend.database.db import get_db
from backend.database.models import Clip, Job
from backend.exporter.encode import ratio_dims
from backend.exporter.sources import resolve_source

router = APIRouter(prefix="/api/splitscreen", tags=["splitscreen"])
PREVIEW_SEC = 8.0


class Part(BaseModel):
    clip_id: Optional[int] = None
    video_id: Optional[int] = None
    start: float = Field(0.0, ge=0)
    end: Optional[float] = Field(None, gt=0)


class SplitBody(BaseModel):
    a: Part
    b: Part
    layout: Literal["vertical", "horizontal"] = "vertical"  # vertical = divider line is vertical (left | right)
    split: float = Field(0.5, ge=0.2, le=0.8)
    ratio: Literal["16:9", "9:16", "1:1"] = "16:9"
    resolution: Literal["480", "720", "1080"] = "720"
    fit: Literal["fill", "fit"] = "fill"
    audio: Literal["a", "b", "mix", "none"] = "a"
    volume_a: float = Field(1.0, ge=0, le=1.5)
    volume_b: float = Field(1.0, ge=0, le=1.5)
    fps: Literal[0, 24, 25, 30, 50, 60] = 30
    quality: Literal["low", "medium", "high", "max"] = "medium"
    title: str = Field("", max_length=200)


def _payload(db, body: SplitBody, preview: bool):
    sa = resolve_source(db, body.a.clip_id, body.a.video_id, body.a.start, body.a.end)
    sb = resolve_source(db, body.b.clip_id, body.b.video_id, body.b.start, body.b.end)
    dur = min(sa["end"] - sa["start"], sb["end"] - sb["start"])
    if dur < 0.5:
        raise HTTPException(400, "Both parts need at least 0.5 seconds")
    res = "480" if preview else body.resolution
    w, h = ratio_dims(body.ratio, int(res))
    if preview:
        dur = min(dur, PREVIEW_SEC)
    pay = {
        "a": {k: sa[k] for k in ("kind", "id", "start", "end")},
        "b": {k: sb[k] for k in ("kind", "id", "start", "end")},
        "layout": body.layout, "split": body.split, "width": w, "height": h, "fit": body.fit,
        "audio": body.audio, "volume_a": body.volume_a, "volume_b": body.volume_b, "fps": body.fps,
        "quality": "low" if preview else body.quality, "preview": preview,
        "max_sec": PREVIEW_SEC if preview else None,
    }
    return pay, sa, sb, dur


@router.post("/create")
def create(body: SplitBody, db: Session = Depends(get_db)):
    pay, sa, sb, dur = _payload(db, body, False)
    title = body.title.strip() or f"Split screen ({sa['title'][:40]} + {sb['title'][:40]})"
    new = Clip(video_id=sa["video_id"], title=title[:200], start_sec=round(sa["base_start"] + sa["start"], 3),
               end_sec=round(sa["base_start"] + sa["start"] + dur, 3), duration_sec=round(dur, 3), status="pending")
    db.add(new)
    db.flush()
    pay["new_clip_id"] = new.id
    job = Job(type="splitscreen_create", video_id=sa["video_id"], status="queued", payload=json.dumps(pay))
    db.add(job)
    db.commit()
    db.refresh(new)
    db.refresh(job)
    return {"clip": clip_dict(new), "clip_id": new.id, "job_id": job.id, "duration_sec": round(dur, 3),
            "width": pay["width"], "height": pay["height"]}


@router.post("/preview")
def preview(body: SplitBody, db: Session = Depends(get_db)):
    pay, sa, _sb, dur = _payload(db, body, True)
    job = Job(type="splitscreen_create", video_id=sa["video_id"], status="queued", payload=json.dumps(pay))
    db.add(job)
    db.commit()
    db.refresh(job)
    return {"job_id": job.id, "duration_sec": round(dur, 3)}


@router.get("/preview/{job_id}")
def preview_file(job_id: int, db: Session = Depends(get_db)):
    job = db.get(Job, job_id)
    if job is None or job.type != "splitscreen_create":
        raise HTTPException(404, "Preview not found")
    if job.status != "completed":
        raise HTTPException(409, f"Preview is {job.status}")
    p = config.STORAGE_DIR / "temporary" / f"split_preview_{job_id}.mp4"
    if not p.is_file():
        raise HTTPException(404, "Preview file was cleaned up. Render it again.")
    return FileResponse(p, media_type="video/mp4")