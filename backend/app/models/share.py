import uuid
import secrets
from datetime import datetime, timezone

from sqlalchemy import String, Text, Integer, DateTime, ForeignKey
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class ShareToken(Base):
    """共有トークン - ソース/ターゲット担当者向けURL用"""
    __tablename__ = "share_tokens"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=lambda: uuid.uuid4().hex[:16])
    design_document_id: Mapped[str] = mapped_column(String(32), ForeignKey("design_documents.id", ondelete="CASCADE"), nullable=False)
    token: Mapped[str] = mapped_column(String(64), unique=True, nullable=False, default=lambda: secrets.token_urlsafe(32))
    role: Mapped[str] = mapped_column(String(20), nullable=False)  # "source" | "target" | "viewer"
    label: Mapped[str | None] = mapped_column(String(100))  # 担当者名やチーム名
    is_active: Mapped[int] = mapped_column(Integer, default=1)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=lambda: datetime.now(timezone.utc))
    last_accessed_at: Mapped[datetime | None] = mapped_column(DateTime)

    design_document = relationship("DesignDocument", back_populates="share_tokens")


class MappingComment(Base):
    """マッピング行ごとのコメント"""
    __tablename__ = "mapping_comments"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=lambda: uuid.uuid4().hex[:16])
    design_document_id: Mapped[str] = mapped_column(String(32), ForeignKey("design_documents.id", ondelete="CASCADE"), nullable=False)
    field_mapping_id: Mapped[str | None] = mapped_column(String(32), ForeignKey("field_mappings.id", ondelete="CASCADE"))
    author_role: Mapped[str] = mapped_column(String(20), nullable=False)  # "source" | "target" | "platform"
    author_name: Mapped[str] = mapped_column(String(100), nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=lambda: datetime.now(timezone.utc))

    design_document = relationship("DesignDocument", back_populates="comments")
    field_mapping = relationship("FieldMapping", back_populates="comments")
