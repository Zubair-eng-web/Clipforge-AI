"""Phase 14.3 poster API: Apply Thumbnail = the clip's poster image everywhere (via /api/clips/{id}/thumbnail)."""
import uuid
from typing import Optional

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from backend import config
from backend.database.db import get_db
from backend.database.models import Clip, Thumbnail, Video
from backend.database.models_phase14 import ClipPoster
from backend.posters import service as S
from backend.services.paths import resolve_storage
from backend.video_processing.ffmpeg_service import FfmpegError, grab_frame
from backend.video_processing.frames import grab_frame_hd

router = APIRouter(prefix="/api/posters", tags=["posters"])
MAX_BYTES = 15 * 1024 * 1024


class ApplyBody(BaseModel):
    thumbnail_id: Optional[int] = None  # a saved Thumbnail Studio image
    time: Optional[float] = Field(None, ge=0)  # or a frame of the clip at this second


def _clip(db, cid: int) -> Clip:
    c = db.get(Clip, cid)
    if not c:
        raise HTTPException(404, "Clip not found")
    return c


def _status(db, c: Clip) -> dict:
    row = db.scalar(select(ClipPoster).where(ClipPoster.clip_id == c.id))
    return {"clip_id": c.id, "has_poster": row is not None, "source": row.source if row else None,
            "version": row.file_path if row else None, "url": f"/api/clips/{c.id}/thumbnail"}


@router.get("/video/{video_id}")
def video_poster(video_id: int, db: Session = Depends(get_db)):
    """Cached still frame (10% into the video) for the Video Editing hub."""
    v = db.get(Video, video_id)
    if not v:
        raise HTTPException(404, "Video not found")
    if v.width is None:
        raise HTTPException(404, "Audio-only file has no picture")
    dst = config.STORAGE_DIR / f"thumbnails/vposter_{v.id}.jpg"
    if not dst.is_file():
        try:
            grab_frame(resolve_storage(v.stored_path), dst, float(v.duration_sec or 0.0) * 0.1)
        except (FfmpegError, ValueError) as e:
            raise HTTPException(500, f"Could not read a frame: {e}")
    return FileResponse(dst, media_type="image/jpeg")


@router.get("/{clip_id}")
def poster_status(clip_id: int, db: Session = Depends(get_db)):
    return _status(db, _clip(db, clip_id))


@router.get("/{clip_id}/file")
def poster_file(clip_id: int, db: Session = Depends(get_db)):
    _clip(db, clip_id)
    row = db.scalar(select(ClipPoster).where(ClipPoster.clip_id == clip_id))
    if row is None:
        raise HTTPException(404, "No poster applied")
    p = resolve_storage(row.file_path)
    if not p.is_file():
        raise HTTPException(404, "Poster file is missing on disk")
    return FileResponse(p, media_type="image/png" if p.suffix == ".png" else "image/jpeg")


@router.post("/{clip_id}/apply")
def apply(clip_id: int, body: ApplyBody, db: Session = Depends(get_db)):
    c = _clip(db, clip_id)
    if (body.thumbnail_id is None) == (body.time is None):
        raise HTTPException(400, "Give exactly one of thumbnail_id or time")
    if body.thumbnail_id is not None:
        t = db.get(Thumbnail, body.thumbnail_id)
        if t is None:
            raise HTTPException(404, "Thumbnail not found")
        p = resolve_storage(t.file_path)
        if not p.is_file():
            raise HTTPException(404, "Thumbnail file is missing on disk")
        S.apply_poster_file(db, c, p, "thumbnail")
    else:
        if c.status != "ready" or not c.file_path:
            raise HTTPException(409, "The clip is not ready yet")
        src = resolve_storage(c.file_path)
        if not src.is_file():
            raise HTTPException(404, "Clip file is missing on disk")
        at = min(max(body.time, 0.0), max((c.duration_sec or 0.0) - 0.05, 0.0))
        tmp = config.STORAGE_DIR / "temporary" / f"{uuid.uuid4().hex}.jpg"
        tmp.parent.mkdir(parents=True, exist_ok=True)
        try:
            grab_frame_hd(src, tmp, at, 1280)
            S.apply_poster_file(db, c, tmp, "frame")
        except FfmpegError as e:
            raise HTTPException(500, f"Could not read a frame: {e}")
        finally:
            tmp.unlink(missing_ok=True)
    return _status(db, c)


@router.post("/{clip_id}/upload")
def upload(clip_id: int, file: UploadFile = File(...), db: Session = Depends(get_db)):
    c = _clip(db, clip_id)
    data = file.file.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise HTTPException(413, "Image is larger than 15 MB")
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        ext = ".png"
    elif data.startswith(b"\xff\xd8\xff"):
        ext = ".jpg"
    else:
        raise HTTPException(400, "Only PNG or JPEG images are accepted")
    tmp = config.STORAGE_DIR / "temporary" / f"{uuid.uuid4().hex}{ext}"
    tmp.parent.mkdir(parents=True, exist_ok=True)
    tmp.write_bytes(data)
    try:
        S.apply_poster_file(db, c, tmp, "upload")
    finally:
        tmp.unlink(missing_ok=True)
    return _status(db, c)


@router.delete("/{clip_id}")
def remove(clip_id: int, db: Session = Depends(get_db)):
    c = _clip(db, clip_id)
    S.remove_poster(db, c)
    return _status(db, c)