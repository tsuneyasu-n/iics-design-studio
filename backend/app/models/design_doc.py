import uuid
from datetime import datetime, timezone

from sqlalchemy import String, Text, Integer, DateTime, ForeignKey
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class DesignDocument(Base):
    __tablename__ = "design_documents"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=lambda: uuid.uuid4().hex[:16])
    interface_id: Mapped[str] = mapped_column(String(32), ForeignKey("interfaces.id", ondelete="CASCADE"), nullable=False)
    version: Mapped[int] = mapped_column(Integer, default=1)
    processing_method: Mapped[str | None] = mapped_column(String(20))
    error_handling: Mapped[str | None] = mapped_column(Text)  # JSON
    notes: Mapped[str | None] = mapped_column(Text)
    source_connection: Mapped[str | None] = mapped_column(Text)  # JSON
    source_object: Mapped[str | None] = mapped_column(String(200))
    source_fields: Mapped[str | None] = mapped_column(Text)  # JSON
    target_connection: Mapped[str | None] = mapped_column(Text)  # JSON
    target_object: Mapped[str | None] = mapped_column(String(200))
    target_fields: Mapped[str | None] = mapped_column(Text)  # JSON
    suggested_pattern: Mapped[str | None] = mapped_column(String(30))
    pattern_id: Mapped[str | None] = mapped_column(String(20))
    pattern_name: Mapped[str | None] = mapped_column(String(100))
    task_type: Mapped[str | None] = mapped_column(String(50))
    data_flow: Mapped[str | None] = mapped_column(Text)  # JSON
    iics_components: Mapped[str | None] = mapped_column(Text)  # JSON
    pattern_notes: Mapped[str | None] = mapped_column(Text)  # JSON
    mermaid_diagram: Mapped[str | None] = mapped_column(Text)
    # IICS詳細設計（JSON: Taskflow設定、接続詳細、Session Properties、エラー処理等）
    iics_detail: Mapped[str | None] = mapped_column(Text)
    # ファイル定義（JSON）
    source_file_properties: Mapped[str | None] = mapped_column(Text)
    target_file_properties: Mapped[str | None] = mapped_column(Text)
    # ステータス管理
    status: Mapped[str] = mapped_column(String(30), default="draft")
    # draft → fields_pending → fields_ready → mapping → review → approved
    source_status: Mapped[str] = mapped_column(String(20), default="pending")  # pending / submitted / approved
    target_status: Mapped[str] = mapped_column(String(20), default="pending")  # pending / submitted / approved
    source_submitted_at: Mapped[datetime | None] = mapped_column(DateTime)
    target_submitted_at: Mapped[datetime | None] = mapped_column(DateTime)

    created_at: Mapped[datetime] = mapped_column(DateTime, default=lambda: datetime.now(timezone.utc))
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=lambda: datetime.now(timezone.utc))

    interface = relationship("Interface", back_populates="design_documents")
    mappings = relationship("FieldMapping", back_populates="design_document", cascade="all, delete-orphan", order_by="FieldMapping.display_order")
    share_tokens = relationship("ShareToken", back_populates="design_document", cascade="all, delete-orphan")
    comments = relationship("MappingComment", back_populates="design_document", cascade="all, delete-orphan")
    tasks = relationship("TaskDesign", back_populates="design_document", cascade="all, delete-orphan", order_by="TaskDesign.display_order")
    taskflow = relationship("TaskflowDesign", back_populates="design_document", uselist=False, cascade="all, delete-orphan")


class FieldMapping(Base):
    __tablename__ = "field_mappings"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=lambda: uuid.uuid4().hex[:16])
    design_document_id: Mapped[str] = mapped_column(String(32), ForeignKey("design_documents.id", ondelete="CASCADE"), nullable=False)
    display_order: Mapped[int] = mapped_column(Integer, nullable=False)
    source_field_name: Mapped[str] = mapped_column(String(200), nullable=False)
    source_field_type: Mapped[str | None] = mapped_column(String(50))
    source_field_length: Mapped[str | None] = mapped_column(String(20))
    source_field_precision: Mapped[str | None] = mapped_column(String(20))
    target_field_name: Mapped[str] = mapped_column(String(200), nullable=False)
    target_field_type: Mapped[str | None] = mapped_column(String(50))
    target_field_length: Mapped[str | None] = mapped_column(String(20))
    target_field_precision: Mapped[str | None] = mapped_column(String(20))
    transformation_logic: Mapped[str | None] = mapped_column(Text)
    transformation_type: Mapped[str | None] = mapped_column(String(20))
    is_key_field: Mapped[int] = mapped_column(Integer, default=0)
    is_required: Mapped[int] = mapped_column(Integer, default=0)
    notes: Mapped[str | None] = mapped_column(Text)

    design_document = relationship("DesignDocument", back_populates="mappings")
    comments = relationship("MappingComment", back_populates="field_mapping", cascade="all, delete-orphan")


# Import at bottom to avoid circular imports
from app.models.task_design import TaskDesign, TaskflowDesign  # noqa: E402, F401
