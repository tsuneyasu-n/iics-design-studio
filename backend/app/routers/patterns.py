import json
from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.pattern import IntegrationPattern
from app.templates.patterns import INTEGRATION_PATTERNS

router = APIRouter(prefix="/api/patterns", tags=["patterns"])


# --- Pydantic schemas ---
class PatternCreate(BaseModel):
    pattern_id: str
    pattern_name: str
    source_type: str
    target_type: str
    task_type: str = "Mapping"
    description: str | None = None
    recommended_processing: str | None = None
    data_flow: list[dict] | None = None
    iics_components: list[str] | None = None
    notes: list[str] | None = None
    mermaid: str | None = None
    trigger_type: str | None = None
    scheduler: str | None = None
    frequency: str | None = None
    data_volume: str | None = None
    infra_config: dict | None = None


class PatternUpdate(BaseModel):
    pattern_name: str | None = None
    source_type: str | None = None
    target_type: str | None = None
    task_type: str | None = None
    description: str | None = None
    recommended_processing: str | None = None
    data_flow: list[dict] | None = None
    iics_components: list[str] | None = None
    notes: list[str] | None = None
    mermaid: str | None = None
    trigger_type: str | None = None
    scheduler: str | None = None
    frequency: str | None = None
    data_volume: str | None = None
    infra_config: dict | None = None


def _to_response(p: IntegrationPattern) -> dict:
    return {
        "id": p.id,
        "pattern_id": p.pattern_id,
        "pattern_name": p.pattern_name,
        "source_type": p.source_type,
        "target_type": p.target_type,
        "task_type": p.task_type,
        "description": p.description,
        "recommended_processing": p.recommended_processing,
        "data_flow": json.loads(p.data_flow) if p.data_flow else [],
        "iics_components": json.loads(p.iics_components) if p.iics_components else [],
        "notes": json.loads(p.notes) if p.notes else [],
        "mermaid": p.mermaid,
        "trigger_type": p.trigger_type,
        "scheduler": p.scheduler,
        "frequency": p.frequency,
        "data_volume": p.data_volume,
        "infra_config": json.loads(p.infra_config) if p.infra_config else {},
        "display_order": p.display_order,
        "is_custom": p.is_custom,
    }


def _seed_defaults(db: Session):
    """初回起動時にデフォルトパターンをDBに投入"""
    count = db.query(IntegrationPattern).count()
    if count > 0:
        return
    for i, (key, p) in enumerate(INTEGRATION_PATTERNS.items()):
        row = IntegrationPattern(
            pattern_id=p["pattern_id"],
            pattern_name=p["pattern_name"],
            source_type=p["source_type"],
            target_type=p["target_type"],
            task_type=p["task_type"],
            description=p.get("description"),
            recommended_processing=p.get("recommended_processing"),
            data_flow=json.dumps(p.get("data_flow", []), ensure_ascii=False),
            iics_components=json.dumps(p.get("iics_components", []), ensure_ascii=False),
            notes=json.dumps(p.get("notes", []), ensure_ascii=False),
            mermaid=p.get("mermaid"),
            display_order=i,
            is_custom=0,
        )
        db.add(row)
    db.commit()


@router.get("")
def list_patterns(db: Session = Depends(get_db)):
    _seed_defaults(db)
    rows = db.query(IntegrationPattern).order_by(IntegrationPattern.display_order).all()
    return [_to_response(r) for r in rows]


@router.get("/{pattern_db_id}")
def get_pattern_by_id(pattern_db_id: str, db: Session = Depends(get_db)):
    _seed_defaults(db)
    row = db.query(IntegrationPattern).filter(IntegrationPattern.id == pattern_db_id).first()
    if not row:
        raise HTTPException(404, "パターンが見つかりません")
    return _to_response(row)


@router.get("/{source_type}/{target_type}")
def get_pattern_detail(source_type: str, target_type: str, db: Session = Depends(get_db)):
    _seed_defaults(db)
    row = db.query(IntegrationPattern).filter(
        IntegrationPattern.source_type == source_type,
        IntegrationPattern.target_type == target_type,
    ).first()
    if not row:
        raise HTTPException(404, f"{source_type} → {target_type} のパターンは未定義です")
    return _to_response(row)


@router.post("", status_code=201)
def create_pattern(data: PatternCreate, db: Session = Depends(get_db)):
    _seed_defaults(db)
    # Check unique pattern_id
    existing = db.query(IntegrationPattern).filter(IntegrationPattern.pattern_id == data.pattern_id).first()
    if existing:
        raise HTTPException(409, f"パターンID {data.pattern_id} は既に存在します")
    max_order = db.query(IntegrationPattern).count()
    row = IntegrationPattern(
        pattern_id=data.pattern_id,
        pattern_name=data.pattern_name,
        source_type=data.source_type,
        target_type=data.target_type,
        task_type=data.task_type,
        description=data.description,
        recommended_processing=data.recommended_processing,
        data_flow=json.dumps(data.data_flow or [], ensure_ascii=False),
        iics_components=json.dumps(data.iics_components or [], ensure_ascii=False),
        notes=json.dumps(data.notes or [], ensure_ascii=False),
        mermaid=data.mermaid,
        trigger_type=data.trigger_type,
        scheduler=data.scheduler,
        frequency=data.frequency,
        data_volume=data.data_volume,
        infra_config=json.dumps(data.infra_config or {}, ensure_ascii=False) if data.infra_config else None,
        display_order=max_order,
        is_custom=1,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return _to_response(row)


@router.put("/{pattern_db_id}")
def update_pattern(pattern_db_id: str, data: PatternUpdate, db: Session = Depends(get_db)):
    row = db.query(IntegrationPattern).filter(IntegrationPattern.id == pattern_db_id).first()
    if not row:
        raise HTTPException(404, "パターンが見つかりません")
    if data.pattern_name is not None:
        row.pattern_name = data.pattern_name
    if data.source_type is not None:
        row.source_type = data.source_type
    if data.target_type is not None:
        row.target_type = data.target_type
    if data.task_type is not None:
        row.task_type = data.task_type
    if data.description is not None:
        row.description = data.description
    if data.recommended_processing is not None:
        row.recommended_processing = data.recommended_processing
    if data.data_flow is not None:
        row.data_flow = json.dumps(data.data_flow, ensure_ascii=False)
    if data.iics_components is not None:
        row.iics_components = json.dumps(data.iics_components, ensure_ascii=False)
    if data.notes is not None:
        row.notes = json.dumps(data.notes, ensure_ascii=False)
    if data.mermaid is not None:
        row.mermaid = data.mermaid
    if data.trigger_type is not None:
        row.trigger_type = data.trigger_type
    if data.scheduler is not None:
        row.scheduler = data.scheduler
    if data.frequency is not None:
        row.frequency = data.frequency
    if data.data_volume is not None:
        row.data_volume = data.data_volume
    if data.infra_config is not None:
        row.infra_config = json.dumps(data.infra_config, ensure_ascii=False)
    row.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(row)
    return _to_response(row)


@router.delete("/{pattern_db_id}", status_code=204)
def delete_pattern(pattern_db_id: str, db: Session = Depends(get_db)):
    row = db.query(IntegrationPattern).filter(IntegrationPattern.id == pattern_db_id).first()
    if not row:
        raise HTTPException(404, "パターンが見つかりません")
    db.delete(row)
    db.commit()
    return None
