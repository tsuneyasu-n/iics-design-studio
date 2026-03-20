from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from sqlalchemy import text, inspect

from app.config import settings
from app.database import Base, engine
from app.models.pattern import IntegrationPattern  # noqa: F401 - ensure table creation
from app.models.task_design import TaskDesign, TaskflowDesign  # noqa: F401 - ensure table creation
from app.routers import interfaces, hearing, design, patterns, share, task_design

# テーブル自動作成
Base.metadata.create_all(bind=engine)

# 既存テーブルへのカラム追加（マイグレーション）
def _migrate():
    insp = inspect(engine)
    with engine.begin() as conn:
        if "field_mappings" in insp.get_table_names():
            cols = {c["name"] for c in insp.get_columns("field_mappings")}
            if "is_required" not in cols:
                conn.execute(text("ALTER TABLE field_mappings ADD COLUMN is_required INTEGER DEFAULT 0"))
        if "design_documents" in insp.get_table_names():
            cols = {c["name"] for c in insp.get_columns("design_documents")}
            for col in ["source_file_properties", "target_file_properties", "iics_detail"]:
                if col not in cols:
                    conn.execute(text(f"ALTER TABLE design_documents ADD COLUMN {col} TEXT"))
        if "integration_patterns" in insp.get_table_names():
            cols = {c["name"] for c in insp.get_columns("integration_patterns")}
            for col in ["trigger_type", "scheduler", "frequency", "data_volume"]:
                if col not in cols:
                    conn.execute(text(f"ALTER TABLE integration_patterns ADD COLUMN {col} VARCHAR(100)"))
            if "infra_config" not in cols:
                conn.execute(text("ALTER TABLE integration_patterns ADD COLUMN infra_config TEXT"))

_migrate()

app = FastAPI(title="IICS Design Studio", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in settings.CORS_ORIGINS.split(",") if o.strip()],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["Content-Disposition"],
)

app.include_router(interfaces.router)
app.include_router(hearing.router)
app.include_router(design.router)
app.include_router(patterns.router)
app.include_router(share.router)
app.include_router(task_design.router)


@app.get("/api/health")
def health():
    return {"status": "ok"}
