"""Phase 14.4 export: preset, resolution, fps, format, quality, fit, trim. mp4 = new clip, mov/webm = file in exports/."""
import json
import re
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.database.db import get_db
from backend.database.models import Clip, Job
from backend.database.models_phase14 import ExportFile
from backend.exporter import encode as E
from backend.exporter.sources import resolve_source
from backend.services.paths import resolve_storage

router = APIRouter(prefix="/api/export", tags=["export"])
Preset = Literal["clip", "edited", "split", "reel", "short", "landscape", "square"]
Res = Literal["480", "720", "1080", "1440", "source"]
Fps = Literal[0, 24, 25, 30, 50, 60]
Fmt = Literal["mp4", "mov", "webm"]
Qual = Literal["low", "medium", "high", "max"]
Fit = Literal["fill", "fit", "blur"]
MEDIA = {"mp4": "video/mp4", "mov": "video/quicktime", "webm": "video/webm"}


class ExportBody(BaseModel):
    clip_id: Optional[int] = None
    video_id: Optional[int] = None
    start: float = Field(0.0, ge=0)
    end: Optional[float] = Field(None, gt=0)
    preset: Preset = "clip"
    resolution: Res = "source"
    fps: Fps = 0
    format: Fmt = "mp4"
    quality: Qual = "medium"
    fit: Fit = "blur"
    title: str = Field("", max_length=200)
    keep_poster: bool = True


def make_export(db: Session, b: ExportBody) -> dict:
    src = resolve_source(db, b.clip_id, b.video_id, b.start, b.end)
    w, h = E.plan_size(b.preset, src["w"], src["h"], b.resolution)
    dur = src["end"] - src["start"]
    title = (b.title.strip() or f"{src['title']} ({b.preset})")[:200]
    new = None
    if b.format == "mp4":
        base = src["base_start"]
        new = Clip(video_id=src["video_id"], title=title, start_sec=round(base + src["start"], 3),
                   end_sec=round(base + src["end"], 3), duration_sec=round(dur, 3), status="pending")
        db.add(new)
        db.flush()
    job = Job(type="export_render", video_id=src["video_id"], status="queued", payload=json.dumps({
        "source_kind": src["kind"], "source_id": src["id"], "start": src["start"], "end": src["end"],
        "width": w, "height": h, "fit": b.fit, "fps": b.fps, "format": b.format, "quality": b.quality,
        "title": title, "keep_poster": b.keep_poster, "new_clip_id": new.id if new else None}))
    db.add(job)
    db.commit()
    db.refresh(job)
    return {"job_id": job.id, "clip_id": new.id if new else None, "width": w, "height": h,
            "format": b.format, "duration_sec": round(dur, 3)}


@router.get("/options")
def options():
    return {"presets": list(E.RATIO_PRESETS) + list(E.KEEP_PRESETS), "ratio_presets": E.RATIO_PRESETS,
            "resolutions": list(E.RESOLUTIONS), "fps": list(E.FPS_CHOICES), "formats": list(E.FORMATS),
            "quality": list(E.QUALITY), "fit": ["fill", "fit", "blur"]}


@router.post("/start")
def start(body: ExportBody, db: Session = Depends(get_db)):
    return make_export(db, body)


def _file(t: ExportFile):
    try:
        p = resolve_storage(t.file_path)
    except ValueError:
        raise HTTPException(400, "Invalid stored path")
    if not p.is_file():
        raise HTTPException(404, "Export file is missing on disk")
    return p


@router.get("/files")
def files(limit: int = 100, db: Session = Depends(get_db)):
    rows = db.scalars(select(ExportFile).order_by(ExportFile.id.desc()).limit(min(max(limit, 1), 500))).all()
    return {"items": [{"id": t.id, "title": t.title, "format": t.format, "size_bytes": t.size_bytes,
                       "width": t.width, "height": t.height, "duration_sec": t.duration_sec,
                       "created_at": t.created_at.isoformat()} for t in rows]}


@router.get("/files/{fid}/download")
def download(fid: int, db: Session = Depends(get_db)):
    t = db.get(ExportFile, fid)
    if not t:
        raise HTTPException(404, "Export not found")
    safe = re.sub(r"[^\w\-. ()]+", "_", t.title).strip(" .") or "export"
    return FileResponse(_file(t), media_type=MEDIA.get(t.format, "application/octet-stream"),
                        filename=f"{safe[:80]}.{t.format}")


@router.delete("/files/{fid}")
def delete_file(fid: int, db: Session = Depends(get_db)):
    t = db.get(ExportFile, fid)
    if not t:
        raise HTTPException(404, "Export not found")
    try:
        resolve_storage(t.file_path).unlink(missing_ok=True)
    except (ValueError, OSError):
        pass
    db.delete(t)
    db.commit()
    return {"deleted": True, "id": fid}