from pydantic import BaseModel
from datetime import datetime


# --- Share Token ---
class ShareTokenCreate(BaseModel):
    role: str  # "source" | "target" | "viewer"
    label: str | None = None


class ShareTokenResponse(BaseModel):
    id: str
    token: str
    role: str
    label: str | None
    is_active: int
    created_at: datetime
    last_accessed_at: datetime | None
    share_url: str | None = None

    model_config = {"from_attributes": True}


class ShareTokensCreateRequest(BaseModel):
    """ソース・ターゲット同時発行"""
    source_label: str | None = None
    target_label: str | None = None


class ShareTokensResponse(BaseModel):
    source: ShareTokenResponse
    target: ShareTokenResponse


# --- Field Definition (structured) ---
class FieldDefinition(BaseModel):
    name: str
    type: str = "string"
    length: str = ""
    precision: str = ""
    nullable: str = ""
    description: str = ""


class FieldsUpdateRequest(BaseModel):
    fields: list[FieldDefinition]
    object_name: str | None = None


# --- Comment ---
class CommentCreate(BaseModel):
    field_mapping_id: str | None = None
    author_name: str
    content: str


class CommentResponse(BaseModel):
    id: str
    field_mapping_id: str | None
    author_role: str
    author_name: str
    content: str
    created_at: datetime

    model_config = {"from_attributes": True}


# --- Share Page View ---
class SharePageResponse(BaseModel):
    """共有ページ用レスポンス"""
    design_id: str
    interface_name: str
    interface_id: str
    role: str
    status: str
    source_status: str
    target_status: str
    source_object: str | None
    target_object: str | None
    source_fields: list[FieldDefinition]
    target_fields: list[FieldDefinition]
    mappings: list[dict] | None = None  # viewer/platform用
    comments: list[CommentResponse] = []
