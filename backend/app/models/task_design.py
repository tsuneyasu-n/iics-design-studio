import uuid
from datetime import datetime, timezone

from sqlalchemy import String, Text, Integer, DateTime, ForeignKey
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class TaskDesign(Base):
    __tablename__ = "task_designs"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=lambda: uuid.uuid4().hex[:16])
    design_document_id: Mapped[str] = mapped_column(String(32), ForeignKey("design_documents.id", ondelete="CASCADE"), nullable=False)
    display_order: Mapped[int] = mapped_column(Integer, default=0)
    task_name: Mapped[str] = mapped_column(String(200), nullable=False)
    task_type: Mapped[str] = mapped_column(String(30), nullable=False)
    task_description: Mapped[str | None] = mapped_column(Text)
    source_connection_name: Mapped[str | None] = mapped_column(String(200))
    source_connection_type: Mapped[str | None] = mapped_column(String(50))
    source_object: Mapped[str | None] = mapped_column(String(200))
    target_connection_name: Mapped[str | None] = mapped_column(String(200))
    target_connection_type: Mapped[str | None] = mapped_column(String(50))
    target_object: Mapped[str | None] = mapped_column(String(200))
    target_operation: Mapped[str | None] = mapped_column(String(30))
    config_json: Mapped[str | None] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(20), default="draft")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=lambda: datetime.now(timezone.utc))
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc))

    design_document = relationship("DesignDocument", back_populates="tasks")


class TaskflowDesign(Base):
    __tablename__ = "taskflow_designs"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=lambda: uuid.uuid4().hex[:16])
    design_document_id: Mapped[str] = mapped_column(String(32), ForeignKey("design_documents.id", ondelete="CASCADE"), unique=True, nullable=False)
    taskflow_name: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str | None] = mapped_column(Text)
    execution_trigger: Mapped[str | None] = mapped_column(String(30))
    schedule_expression: Mapped[str | None] = mapped_column(String(200))
    steps_json: Mapped[str | None] = mapped_column(Text)
    parameters_json: Mapped[str | None] = mapped_column(Text)
    error_handling_json: Mapped[str | None] = mapped_column(Text)
    notifications_json: Mapped[str | None] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(20), default="draft")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=lambda: datetime.now(timezone.utc))
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc))

    design_document = relationship("DesignDocument", back_populates="taskflow")
