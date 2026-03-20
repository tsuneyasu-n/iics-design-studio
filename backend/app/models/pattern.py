import uuid
from datetime import datetime, timezone

from sqlalchemy import String, Text, Integer, DateTime
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class IntegrationPattern(Base):
    __tablename__ = "integration_patterns"

    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=lambda: uuid.uuid4().hex[:16])
    pattern_id: Mapped[str] = mapped_column(String(20), unique=True, nullable=False)
    pattern_name: Mapped[str] = mapped_column(String(200), nullable=False)
    source_type: Mapped[str] = mapped_column(String(50), nullable=False)
    target_type: Mapped[str] = mapped_column(String(50), nullable=False)
    task_type: Mapped[str] = mapped_column(String(50), default="Mapping")
    description: Mapped[str | None] = mapped_column(Text)
    recommended_processing: Mapped[str | None] = mapped_column(String(50))
    data_flow: Mapped[str | None] = mapped_column(Text)  # JSON array
    iics_components: Mapped[str | None] = mapped_column(Text)  # JSON array
    notes: Mapped[str | None] = mapped_column(Text)  # JSON array
    mermaid: Mapped[str | None] = mapped_column(Text)
    # 実行方式: schedule(スケジュール実行), file_trigger(ファイルトリガー), event(イベント駆動), manual(手動), realtime(リアルタイム)
    trigger_type: Mapped[str | None] = mapped_column(String(50))
    # スケジューラー: JP1, cron, shell, IICS_schedule, other
    scheduler: Mapped[str | None] = mapped_column(String(100))
    # 連携頻度: リアルタイム, 日次, 週次, 月次, 随時 等
    frequency: Mapped[str | None] = mapped_column(String(100))
    # データ量目安
    data_volume: Mapped[str | None] = mapped_column(String(100))
    # IICS周辺システム構成 (JSON)
    infra_config: Mapped[str | None] = mapped_column(Text)
    display_order: Mapped[int] = mapped_column(Integer, default=0)
    is_custom: Mapped[int] = mapped_column(Integer, default=0)  # 0=built-in, 1=user-created
    created_at: Mapped[datetime] = mapped_column(DateTime, default=lambda: datetime.now(timezone.utc))
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=lambda: datetime.now(timezone.utc))
