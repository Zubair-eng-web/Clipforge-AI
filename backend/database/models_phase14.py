"""Phase 14 tables (new file, existing tables untouched)."""
from datetime import datetime
from typing import Optional

from sqlalchemy import DateTime, Float, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from backend.database.db import Base
from backend.database.models import utcnow


class ClipPoster(Base):
    __tablename__ = "clip_posters"
    id: Mapped[int] = mapped_column(primary_key=True)
    clip_id: Mapped[int] = mapped_column(ForeignKey("clips.id", ondelete="CASCADE"), unique=True, index=True)
    file_path: Mapped[str] = mapped_column(String(1000))
    source: Mapped[str] = mapped_column(String(20), default="thumbnail")  # thumbnail / frame / upload / copied
    original_thumbnail_path: Mapped[Optional[str]] = mapped_column(String(1000), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class ExportFile(Base):
    """Non-mp4 exports (mov, webm). mp4 exports become normal clips."""
    __tablename__ = "export_files"
    id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str] = mapped_column(String(300), default="Export")
    format: Mapped[str] = mapped_column(String(10), default="mov")
    file_path: Mapped[str] = mapped_column(String(1000))
    size_bytes: Mapped[int] = mapped_column(Integer, default=0)
    width: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    height: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    duration_sec: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)