from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.hearing import HearingForm, HearingQuestion
from app.models.interface import Interface
from app.schemas.hearing import (
    HearingGenerateRequest,
    HearingFormResponse,
    HearingSubmitRequest,
)
from app.services.hearing_generator import generate_hearing_form

router = APIRouter(prefix="/api/hearing", tags=["hearing"])


@router.post("/generate", response_model=HearingFormResponse, status_code=201)
def generate_form(data: HearingGenerateRequest, db: Session = Depends(get_db)):
    interface = db.get(Interface, data.interface_id)
    if not interface:
        raise HTTPException(404, "インターフェースが見つかりません")

    # 既存フォームがあれば削除
    existing = db.query(HearingForm).filter(HearingForm.interface_id == data.interface_id).first()
    if existing:
        db.delete(existing)
        db.commit()

    form = generate_hearing_form(
        db,
        interface_id=data.interface_id,
        source_system_type=data.source_system_type,
        target_system_type=data.target_system_type,
    )

    interface.status = "hearing"
    db.commit()

    return form


@router.get("/{form_id}", response_model=HearingFormResponse)
def get_form(form_id: str, db: Session = Depends(get_db)):
    form = db.get(HearingForm, form_id)
    if not form:
        raise HTTPException(404, "ヒアリングフォームが見つかりません")
    return form


@router.get("/by-interface/{interface_id}", response_model=HearingFormResponse)
def get_form_by_interface(interface_id: str, db: Session = Depends(get_db)):
    form = db.query(HearingForm).filter(HearingForm.interface_id == interface_id).first()
    if not form:
        raise HTTPException(404, "ヒアリングフォームが見つかりません")
    return form


@router.post("/submit")
def submit_answers(data: HearingSubmitRequest, db: Session = Depends(get_db)):
    form = db.get(HearingForm, data.hearing_form_id)
    if not form:
        raise HTTPException(404, "ヒアリングフォームが見つかりません")

    now = datetime.now(timezone.utc)
    for answer in data.answers:
        question = db.get(HearingQuestion, answer.question_id)
        if question and question.hearing_form_id == form.id:
            question.answer = answer.answer
            question.answered_at = now

    form.status = "answered"
    form.updated_at = now
    db.commit()

    return {"status": "ok", "message": "回答を保存しました"}
