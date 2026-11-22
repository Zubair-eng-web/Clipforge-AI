"""Phase 14.3: a poster = the thumbnail the user applied. It is stored as clip.thumbnail_path, so every page that
uses /api/clips/{id}/thumbnail (gallery, library, players with poster=...) shows it automatically."""
import shutil
import uuid
from pathlib import Path

from sqlalchemy import select, update

from backend import config
from backend.database.models_phase14 import ClipPoster
from backend.services.paths import resolve_storage


def _rm(rel):
    if not rel:
        return
    try:
        resolve_storage(rel).unlink(missing_ok=True)
    except (ValueError, OSError):
        pass


def _sync_reels(db, clip_id: int, rel):
    try:
        from backend.database import models_phase12 as m12
        Reel = getattr(m12, "Reel", None)
        if Reel is not None and hasattr(Reel, "clip_id"):
            db.execute(update(Reel).where(Reel.clip_id == clip_id).values(thumbnail_path=rel))
            db.commit()
    except Exception:
        db.rollback()


def apply_poster_file(db, clip, src_file, source: str = "thumbnail") -> str:
    src_file = Path(src_file)
    ext = src_file.suffix.lower()
    if ext not in (".jpg", ".jpeg", ".png"):
        ext = ".jpg"
    (config.STORAGE_DIR / "thumbnails").mkdir(parents=True, exist_ok=True)
    rel = f"thumbnails/poster_{clip.id}_{uuid.uuid4().hex[:10]}{ext}"
    shutil.copyfile(src_file, config.STORAGE_DIR / rel)
    row = db.scalar(select(ClipPoster).where(ClipPoster.clip_id == clip.id))
    old = None
    if row is not None:
        old, row.file_path, row.source = row.file_path, rel, source
    else:
        db.add(ClipPoster(clip_id=clip.id, file_path=rel, source=source, original_thumbnail_path=clip.thumbnail_path))
    clip.thumbnail_path = rel
    db.commit()
    _rm(old)
    _sync_reels(db, clip.id, rel)
    return rel


def remove_poster(db, clip) -> bool:
    row = db.scalar(select(ClipPoster).where(ClipPoster.clip_id == clip.id))
    if row is None:
        return False
    orig = row.original_thumbnail_path
    try:
        ok = bool(orig) and resolve_storage(orig).is_file()
    except ValueError:
        ok = False
    clip.thumbnail_path = orig if ok else None
    _rm(row.file_path)
    db.delete(row)
    db.commit()
    _sync_reels(db, clip.id, clip.thumbnail_path)
    return True


def copy_poster(from_clip_id: int, to_clip_id: int) -> bool:
    """Used by export: the new clip keeps the poster the user chose."""
    from backend.database.db import SessionLocal
    from backend.database.models import Clip
    with SessionLocal() as db:
        row = db.scalar(select(ClipPoster).where(ClipPoster.clip_id == from_clip_id))
        dst = db.get(Clip, to_clip_id)
        if row is None or dst is None:
            return False
        p = resolve_storage(row.file_path)
        if not p.is_file():
            return False
        apply_poster_file(db, dst, p, "copied")
        return True