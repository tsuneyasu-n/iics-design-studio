"""共有URL・コラボレーション機能"""

import json
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.design_doc import DesignDocument, FieldMapping
from app.models.interface import Interface
from app.models.share import ShareToken, MappingComment
from app.schemas.share import (
    ShareTokensCreateRequest,
    ShareTokensResponse,
    ShareTokenResponse,
    FieldsUpdateRequest,
    FieldDefinition,
    CommentCreate,
    CommentResponse,
    SharePageResponse,
)

router = APIRouter(prefix="/api/share", tags=["share"])

FRONTEND_BASE = "http://localhost:3000"


def _token_to_response(token: ShareToken) -> ShareTokenResponse:
    resp = ShareTokenResponse.model_validate(token)
    resp.share_url = f"{FRONTEND_BASE}/share/{token.token}"
    return resp


# --- 共有トークン発行 (基盤担当用) ---

@router.post("/tokens/{design_id}", response_model=ShareTokensResponse, status_code=201)
def create_share_tokens(design_id: str, data: ShareTokensCreateRequest, db: Session = Depends(get_db)):
    """ソース・ターゲット用の共有トークンを同時発行"""
    doc = db.get(DesignDocument, design_id)
    if not doc:
        raise HTTPException(404, "設計書が見つかりません")

    # 既存トークンを無効化
    db.query(ShareToken).filter(
        ShareToken.design_document_id == design_id,
        ShareToken.is_active == 1,
    ).update({"is_active": 0})

    source_token = ShareToken(
        design_document_id=design_id,
        role="source",
        label=data.source_label,
    )
    target_token = ShareToken(
        design_document_id=design_id,
        role="target",
        label=data.target_label,
    )
    db.add(source_token)
    db.add(target_token)

    # ステータス更新
    doc.status = "fields_pending"
    doc.source_status = "pending"
    doc.target_status = "pending"

    db.commit()
    db.refresh(source_token)
    db.refresh(target_token)

    return ShareTokensResponse(
        source=_token_to_response(source_token),
        target=_token_to_response(target_token),
    )


@router.get("/tokens/{design_id}", response_model=list[ShareTokenResponse])
def list_share_tokens(design_id: str, db: Session = Depends(get_db)):
    """設計書の共有トークン一覧"""
    tokens = db.query(ShareToken).filter(
        ShareToken.design_document_id == design_id,
        ShareToken.is_active == 1,
    ).all()
    return [_token_to_response(t) for t in tokens]


# --- 共有ページ (トークンでアクセス) ---

def _get_token_and_doc(token: str, db: Session) -> tuple[ShareToken, DesignDocument]:
    share = db.query(ShareToken).filter(
        ShareToken.token == token,
        ShareToken.is_active == 1,
    ).first()
    if not share:
        raise HTTPException(404, "無効なトークンです")

    doc = db.get(DesignDocument, share.design_document_id)
    if not doc:
        raise HTTPException(404, "設計書が見つかりません")

    # アクセス日時更新
    share.last_accessed_at = datetime.now(timezone.utc)
    db.commit()

    return share, doc


def _parse_fields_json(fields_json: str | None) -> list[FieldDefinition]:
    if not fields_json:
        return []
    try:
        fields = json.loads(fields_json)
        return [FieldDefinition(
            name=f.get("name", ""),
            type=f.get("type", "string"),
            length=f.get("length", ""),
            precision=f.get("precision", ""),
            nullable=f.get("nullable", ""),
            description=f.get("description", ""),
        ) for f in fields]
    except (json.JSONDecodeError, TypeError):
        return []


@router.get("/page/{token}", response_model=SharePageResponse)
def get_share_page(token: str, db: Session = Depends(get_db)):
    """共有ページのデータ取得"""
    share, doc = _get_token_and_doc(token, db)
    interface = db.get(Interface, doc.interface_id)

    comments = db.query(MappingComment).filter(
        MappingComment.design_document_id == doc.id,
    ).order_by(MappingComment.created_at).all()

    # マッピング情報（全ロールで閲覧可能）
    mappings_data = None
    if doc.mappings:
        mappings_data = [
            {
                "id": m.id,
                "display_order": m.display_order,
                "source_field_name": m.source_field_name,
                "source_field_type": m.source_field_type,
                "target_field_name": m.target_field_name,
                "target_field_type": m.target_field_type,
                "transformation_logic": m.transformation_logic,
                "notes": m.notes,
            }
            for m in doc.mappings
        ]

    return SharePageResponse(
        design_id=doc.id,
        interface_name=interface.name if interface else "",
        interface_id=interface.interface_id if interface else "",
        role=share.role,
        status=doc.status or "draft",
        source_status=doc.source_status or "pending",
        target_status=doc.target_status or "pending",
        source_object=doc.source_object,
        target_object=doc.target_object,
        source_fields=_parse_fields_json(doc.source_fields),
        target_fields=_parse_fields_json(doc.target_fields),
        mappings=mappings_data,
        comments=[CommentResponse.model_validate(c) for c in comments],
    )


# --- フィールド定義更新 (ソース/ターゲット担当用) ---

@router.put("/page/{token}/fields")
def update_fields(token: str, data: FieldsUpdateRequest, db: Session = Depends(get_db)):
    """共有ページからフィールド定義を更新"""
    share, doc = _get_token_and_doc(token, db)

    if share.role not in ("source", "target"):
        raise HTTPException(403, "閲覧専用トークンではフィールドを更新できません")

    fields_json = json.dumps([f.model_dump() for f in data.fields], ensure_ascii=False)
    now = datetime.now(timezone.utc)

    if share.role == "source":
        doc.source_fields = fields_json
        if data.object_name:
            doc.source_object = data.object_name
        doc.source_status = "submitted"
        doc.source_submitted_at = now
    else:
        doc.target_fields = fields_json
        if data.object_name:
            doc.target_object = data.object_name
        doc.target_status = "submitted"
        doc.target_submitted_at = now

    # 両方揃ったらステータス更新
    if doc.source_status == "submitted" and doc.target_status == "submitted":
        doc.status = "fields_ready"

    doc.updated_at = now
    db.commit()
    db.refresh(doc)

    return {"status": "ok", "design_status": doc.status, "source_status": doc.source_status, "target_status": doc.target_status}


# --- DDL / CSV パース ---

@router.post("/parse-ddl")
def parse_ddl(data: dict):
    """DDLテキストからフィールド一覧をパース"""
    ddl_text = data.get("text", "")
    fields = _parse_ddl_text(ddl_text)
    return {"fields": [f.model_dump() for f in fields]}


@router.post("/parse-csv")
def parse_csv(data: dict):
    """CSVテキストからフィールド一覧をパース"""
    csv_text = data.get("text", "")
    fields = _parse_csv_text(csv_text)
    return {"fields": [f.model_dump() for f in fields]}


def _parse_ddl_text(text: str) -> list[FieldDefinition]:
    """CREATE TABLE文やカラム定義からフィールドを抽出"""
    import re
    fields = []

    # CREATE TABLE (...) の中身を抽出
    create_match = re.search(r'CREATE\s+TABLE\s+\w+[\.\w]*\s*\((.*)\)', text, re.DOTALL | re.IGNORECASE)
    if create_match:
        body = create_match.group(1)
    else:
        body = text

    for line in body.split("\n"):
        line = line.strip().rstrip(",")
        if not line or line.upper().startswith(("PRIMARY", "CONSTRAINT", "INDEX", "UNIQUE", "FOREIGN", "CHECK", ")")):
            continue

        # column_name TYPE(length,precision) [NOT NULL] [COMMENT 'xxx']
        col_match = re.match(
            r'[`"\[]?(\w+)[`"\]]?\s+'
            r'(\w+)'
            r'(?:\s*\(\s*(\d+)(?:\s*,\s*(\d+))?\s*\))?'
            r'(.*)',
            line, re.IGNORECASE
        )
        if col_match:
            name = col_match.group(1)
            col_type = col_match.group(2).lower()
            length = col_match.group(3) or ""
            precision = col_match.group(4) or ""
            rest = col_match.group(5) or ""
            nullable = "NO" if "NOT NULL" in rest.upper() else ""
            desc_match = re.search(r"COMMENT\s+'([^']*)'", rest, re.IGNORECASE)
            description = desc_match.group(1) if desc_match else ""

            fields.append(FieldDefinition(
                name=name, type=col_type, length=length,
                precision=precision, nullable=nullable, description=description,
            ))

    return fields


def _parse_csv_text(text: str) -> list[FieldDefinition]:
    """CSV/TSVテキストからフィールドを抽出 (ヘッダー行: name,type,length,precision,nullable,description)"""
    import csv
    import io

    reader = csv.reader(io.StringIO(text.strip()), delimiter="," if "," in text else "\t")
    rows = list(reader)
    if not rows:
        return []

    # ヘッダー検出
    header = [h.strip().lower() for h in rows[0]]
    has_header = "name" in header or "field" in header or "column" in header

    if has_header:
        name_idx = next((i for i, h in enumerate(header) if h in ("name", "field", "column", "field_name", "column_name")), 0)
        type_idx = next((i for i, h in enumerate(header) if h in ("type", "data_type", "datatype")), -1)
        len_idx = next((i for i, h in enumerate(header) if h in ("length", "len", "size")), -1)
        prec_idx = next((i for i, h in enumerate(header) if h in ("precision", "prec", "scale")), -1)
        null_idx = next((i for i, h in enumerate(header) if h in ("nullable", "null", "not_null")), -1)
        desc_idx = next((i for i, h in enumerate(header) if h in ("description", "desc", "comment", "remarks")), -1)
        data_rows = rows[1:]
    else:
        name_idx, type_idx, len_idx, prec_idx, null_idx, desc_idx = 0, 1, 2, 3, 4, 5
        data_rows = rows

    fields = []
    for row in data_rows:
        if not row or not row[name_idx].strip():
            continue
        fields.append(FieldDefinition(
            name=row[name_idx].strip(),
            type=row[type_idx].strip() if type_idx >= 0 and type_idx < len(row) else "string",
            length=row[len_idx].strip() if len_idx >= 0 and len_idx < len(row) else "",
            precision=row[prec_idx].strip() if prec_idx >= 0 and prec_idx < len(row) else "",
            nullable=row[null_idx].strip() if null_idx >= 0 and null_idx < len(row) else "",
            description=row[desc_idx].strip() if desc_idx >= 0 and desc_idx < len(row) else "",
        ))

    return fields


# --- コメント ---

@router.post("/page/{token}/comments", response_model=CommentResponse, status_code=201)
def add_comment(token: str, data: CommentCreate, db: Session = Depends(get_db)):
    """コメント追加"""
    share, doc = _get_token_and_doc(token, db)

    comment = MappingComment(
        design_document_id=doc.id,
        field_mapping_id=data.field_mapping_id,
        author_role=share.role,
        author_name=data.author_name,
        content=data.content,
    )
    db.add(comment)
    db.commit()
    db.refresh(comment)
    return comment


@router.get("/page/{token}/comments", response_model=list[CommentResponse])
def list_comments(token: str, db: Session = Depends(get_db)):
    """コメント一覧"""
    share, doc = _get_token_and_doc(token, db)
    comments = db.query(MappingComment).filter(
        MappingComment.design_document_id == doc.id,
    ).order_by(MappingComment.created_at).all()
    return [CommentResponse.model_validate(c) for c in comments]


# --- 承認 ---

@router.post("/page/{token}/approve")
def approve(token: str, db: Session = Depends(get_db)):
    """ソース/ターゲット担当の承認"""
    share, doc = _get_token_and_doc(token, db)

    if share.role == "source":
        doc.source_status = "approved"
    elif share.role == "target":
        doc.target_status = "approved"
    else:
        raise HTTPException(403, "閲覧専用トークンでは承認できません")

    # 両方承認したら確定
    if doc.source_status == "approved" and doc.target_status == "approved":
        doc.status = "approved"

    db.commit()
    return {"status": "ok", "design_status": doc.status, "source_status": doc.source_status, "target_status": doc.target_status}
