from pydantic import BaseModel
from datetime import datetime


class HearingGenerateRequest(BaseModel):
    interface_id: str
    source_system_type: str
    target_system_type: str


class HearingQuestionResponse(BaseModel):
    id: str
    category: str
    question_key: str
    question_text: str
    question_type: str
    options: str | None
    is_required: int
    display_order: int
    help_text: str | None
    answer: str | None

    model_config = {"from_attributes": True}


class HearingFormResponse(BaseModel):
    id: str
    interface_id: str
    status: str
    share_token: str | None
    questions: list[HearingQuestionResponse]
    created_at: datetime

    model_config = {"from_attributes": True}


class AnswerItem(BaseModel):
    question_id: str
    answer: str


class HearingSubmitRequest(BaseModel):
    hearing_form_id: str
    answers: list[AnswerItem]
