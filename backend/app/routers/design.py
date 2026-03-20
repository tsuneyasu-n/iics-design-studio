from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.models.design_doc import DesignDocument, FieldMapping
from app.models.interface import Interface
from app.schemas.design_doc import (
    DesignGenerateRequest,
    DesignDocResponse,
    MappingsUpdateRequest,
)
from app.services.design_generator import generate_design_document, match_fields
from app.services.excel_exporter import export_design_document
from app.services.ai_service import is_ai_available, suggest_field_mappings

router = APIRouter(prefix="/api/design", tags=["design"])


@router.post("/generate", response_model=DesignDocResponse, status_code=201)
def generate(data: DesignGenerateRequest, db: Session = Depends(get_db)):
    try:
        doc = generate_design_document(db, data.interface_id, data.hearing_form_id)
        return doc
    except ValueError as e:
        raise HTTPException(400, str(e))


@router.get("/export/{id}")
def export_excel(id: str, db: Session = Depends(get_db)):
    doc = (
        db.query(DesignDocument)
        .options(
            joinedload(DesignDocument.mappings),
            joinedload(DesignDocument.tasks),
            joinedload(DesignDocument.taskflow),
        )
        .filter(DesignDocument.id == id)
        .first()
    )
    if not doc:
        raise HTTPException(404, "設計書が見つかりません")

    interface = db.get(Interface, doc.interface_id)
    if not interface:
        raise HTTPException(404, "インターフェースが見つかりません")

    output = export_design_document(interface, doc)
    filename = f"{interface.interface_id}_design.xlsx"
    filename_jp = quote(f"{interface.interface_id}_設計書.xlsx")

    return StreamingResponse(
        output,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f"attachment; filename={filename}; filename*=UTF-8''{filename_jp}"},
    )


@router.get("/by-interface/{interface_id}", response_model=DesignDocResponse)
def get_design_by_interface(interface_id: str, db: Session = Depends(get_db)):
    doc = db.query(DesignDocument).filter(
        DesignDocument.interface_id == interface_id
    ).order_by(DesignDocument.version.desc()).first()
    if not doc:
        raise HTTPException(404, "設計書が見つかりません")
    return doc


@router.get("/{id}", response_model=DesignDocResponse)
def get_design(id: str, db: Session = Depends(get_db)):
    doc = db.get(DesignDocument, id)
    if not doc:
        raise HTTPException(404, "設計書が見つかりません")
    return doc


@router.post("/{id}/regenerate-mappings", response_model=DesignDocResponse)
def regenerate_mappings(id: str, db: Session = Depends(get_db)):
    """既存のsource_fields/target_fieldsからマッピングを再生成"""
    import json

    doc = db.get(DesignDocument, id)
    if not doc:
        raise HTTPException(404, "設計書が見つかりません")

    source_fields = json.loads(doc.source_fields) if doc.source_fields else []
    target_fields = json.loads(doc.target_fields) if doc.target_fields else []

    if not source_fields or not target_fields:
        raise HTTPException(400, "ソースまたはターゲットのフィールド定義がありません")

    # 既存マッピング削除
    db.query(FieldMapping).filter(FieldMapping.design_document_id == id).delete()

    # 再マッチング
    field_mappings = match_fields(source_fields, target_fields)

    for i, m in enumerate(field_mappings):
        mapping = FieldMapping(
            design_document_id=id,
            display_order=i + 1,
            source_field_name=m["source_field_name"],
            source_field_type=m["source_field_type"],
            source_field_length=m.get("source_field_length", ""),
            source_field_precision=m.get("source_field_precision", ""),
            target_field_name=m["target_field_name"],
            target_field_type=m["target_field_type"],
            target_field_length=m.get("target_field_length", ""),
            target_field_precision=m.get("target_field_precision", ""),
            transformation_logic=m["transformation_logic"],
            transformation_type=m["transformation_type"],
            is_key_field=m["is_key_field"],
            is_required=m.get("is_required", 0),
            notes=m["notes"],
        )
        db.add(mapping)

    doc.status = "mapping"
    db.commit()
    db.refresh(doc)
    return doc


@router.get("/ai-status")
def ai_status():
    return {"available": is_ai_available()}


@router.post("/{id}/ai-suggest")
def ai_suggest_mappings(id: str, db: Session = Depends(get_db)):
    """AIでフィールドマッピングを提案する"""
    if not is_ai_available():
        raise HTTPException(400, "CLAUDE_API_KEYが設定されていません。.envファイルにCLAUDE_API_KEYを設定してください。")

    doc = db.get(DesignDocument, id)
    if not doc:
        raise HTTPException(404, "設計書が見つかりません")

    import json
    source_fields = json.loads(doc.source_fields) if doc.source_fields else []
    target_fields = json.loads(doc.target_fields) if doc.target_fields else []

    try:
        suggestions = suggest_field_mappings(
            source_fields=source_fields,
            target_fields=target_fields,
            source_object=doc.source_object or "",
            target_object=doc.target_object or "",
        )
        return {"suggestions": suggestions}
    except Exception as e:
        raise HTTPException(500, f"AI提案エラー: {str(e)}")


@router.put("/{id}/file-properties", response_model=DesignDocResponse)
def update_file_properties(id: str, data: dict, db: Session = Depends(get_db)):
    import json
    doc = db.get(DesignDocument, id)
    if not doc:
        raise HTTPException(404, "設計書が見つかりません")
    if "source" in data:
        doc.source_file_properties = json.dumps(data["source"], ensure_ascii=False)
    if "target" in data:
        doc.target_file_properties = json.dumps(data["target"], ensure_ascii=False)
    db.commit()
    db.refresh(doc)
    return doc


@router.get("/{id}/test-spec")
def get_test_spec(id: str, db: Session = Depends(get_db)):
    """マッピング定義からテストケース仕様を自動生成"""
    doc = db.get(DesignDocument, id)
    if not doc:
        raise HTTPException(404, "設計書が見つかりません")

    fields = []
    for m in doc.mappings:
        if "未マッピング" in m.source_field_name or "未マッピング" in m.target_field_name:
            continue
        cases = _generate_test_cases(m)
        fields.append({
            "source_field": m.source_field_name,
            "target_field": m.target_field_name,
            "source_type": f"{m.source_field_type or ''}({m.source_field_length or ''})" if m.source_field_type else "",
            "target_type": f"{m.target_field_type or ''}({m.target_field_length or ''})" if m.target_field_type else "",
            "is_required": m.is_required == 1,
            "is_key": m.is_key_field == 1,
            "test_cases": cases,
        })
    return {"fields": fields}


def _generate_test_cases(m: FieldMapping) -> list[dict]:
    cases = []
    ft = (m.source_field_type or "").lower()
    length = m.source_field_length
    precision = m.source_field_precision

    string_types = {"string", "varchar", "nvarchar", "char", "text", "nchar"}
    numeric_types = {"integer", "int", "bigint", "smallint", "number", "decimal", "float", "double", "numeric"}
    date_types = {"date", "datetime", "timestamp", "time"}

    # 正常系
    if ft in string_types:
        cases.append({"case": "正常系", "description": "通常の文字列", "test_value": "テスト太郎", "expected": "正常"})
    elif ft in numeric_types:
        cases.append({"case": "正常系", "description": "通常の数値", "test_value": "12345", "expected": "正常"})
    elif ft in date_types:
        cases.append({"case": "正常系", "description": "通常の日付", "test_value": "2025-01-15", "expected": "正常"})
    else:
        cases.append({"case": "正常系", "description": "通常値", "test_value": "テストデータ", "expected": "正常"})

    # 最大桁
    if length and length.isdigit():
        ln = int(length)
        if ft in string_types:
            cases.append({"case": "最大桁", "description": f"最大桁数({ln}桁)", "test_value": "A" * ln, "expected": "正常"})
            cases.append({"case": "桁超過", "description": f"桁数超過({ln+1}桁)", "test_value": "A" * (ln + 1), "expected": "エラーまたは切り捨て"})
        elif ft in numeric_types:
            if precision and precision.isdigit():
                p = int(precision)
                max_int = "9" * (ln - p)
                max_dec = "9" * p
                cases.append({"case": "最大桁", "description": f"最大桁数({ln},{p})", "test_value": f"{max_int}.{max_dec}", "expected": "正常"})
            else:
                cases.append({"case": "最大桁", "description": f"最大桁数({ln}桁)", "test_value": "9" * ln, "expected": "正常"})

    # NULL/必須
    if m.is_required:
        cases.append({"case": "必須チェック", "description": "NULL/空文字", "test_value": "", "expected": "エラー"})
    else:
        cases.append({"case": "NULL許容", "description": "NULL値", "test_value": "NULL", "expected": "正常"})

    # 境界値（数値）
    if ft in numeric_types:
        cases.append({"case": "境界値", "description": "ゼロ", "test_value": "0", "expected": "正常"})
        cases.append({"case": "境界値", "description": "負数", "test_value": "-1", "expected": "正常"})

    # 特殊文字（文字列）
    if ft in string_types:
        cases.append({"case": "特殊文字", "description": "特殊文字含む", "test_value": "テスト'\"&<>\\", "expected": "正常"})

    # 日付境界
    if ft in date_types:
        cases.append({"case": "境界値", "description": "最小日付", "test_value": "1900-01-01", "expected": "正常"})
        cases.append({"case": "境界値", "description": "最大日付", "test_value": "2099-12-31", "expected": "正常"})
        cases.append({"case": "不正フォーマット", "description": "不正な日付形式", "test_value": "2025/13/32", "expected": "エラー"})

    # 変換ロジック確認
    if m.transformation_logic and m.transformation_logic.strip():
        cases.append({"case": "変換確認", "description": f"変換: {m.transformation_logic}", "test_value": "変換対象値", "expected": "変換後の値を確認"})

    return cases


@router.get("/{id}/test-spec-full")
def get_test_spec_full(id: str, db: Session = Depends(get_db)):
    """包括的なテスト仕様書を自動生成"""
    import json
    from datetime import date

    doc = (
        db.query(DesignDocument)
        .options(
            joinedload(DesignDocument.mappings),
            joinedload(DesignDocument.tasks),
            joinedload(DesignDocument.taskflow),
        )
        .filter(DesignDocument.id == id)
        .first()
    )
    if not doc:
        raise HTTPException(404, "設計書が見つかりません")

    interface = db.get(Interface, doc.interface_id)

    # --- Parse JSON fields safely ---
    def _parse_json(val):
        if not val:
            return {}
        try:
            parsed = json.loads(val)
            return parsed if isinstance(parsed, dict) else {}
        except (json.JSONDecodeError, TypeError):
            return {}

    def _parse_json_list(val):
        if not val:
            return []
        try:
            parsed = json.loads(val)
            return parsed if isinstance(parsed, list) else []
        except (json.JSONDecodeError, TypeError):
            return []

    source_conn = _parse_json(doc.source_connection)
    target_conn = _parse_json(doc.target_connection)
    error_handling = _parse_json(doc.error_handling)
    processing_method = doc.processing_method or ""

    # =============================
    # 1. テスト概要
    # =============================
    test_overview = {
        "interface_name": interface.name if interface else "",
        "interface_id": interface.interface_id if interface else "",
        "pattern_name": doc.pattern_name or "",
        "task_type": doc.task_type or "",
        "processing_method": processing_method,
        "source_system": interface.source_system_type if interface else "",
        "target_system": interface.target_system_type if interface else "",
        "source_object": doc.source_object or "",
        "target_object": doc.target_object or "",
        "test_scope": "単体テスト",
        "test_date": date.today().isoformat(),
    }

    # =============================
    # 2. テスト環境
    # =============================
    test_environment = {
        "source_connection": source_conn,
        "target_connection": target_conn,
        "runtime_environment": "開発環境",
        "iics_org": "IICS開発組織",
    }

    # =============================
    # 3. テストシナリオ生成
    # =============================
    scenarios = []
    tc_counter = [0]

    def _next_id():
        tc_counter[0] += 1
        return f"TC-{tc_counter[0]:03d}"

    # --- a) 接続テスト ---
    src_name = source_conn.get("name") or source_conn.get("connection_name") or doc.source_object or "Source"
    tgt_name = target_conn.get("name") or target_conn.get("connection_name") or doc.target_object or "Target"

    scenarios.append({
        "scenario_id": _next_id(),
        "category": "接続テスト",
        "scenario_name": "Source接続確認",
        "description": f"ソースシステム({src_name})への接続が正常に行えることを確認",
        "preconditions": "ソース接続が設定済み",
        "test_steps": ["IICSでSource接続をテスト実行", "接続成功を確認"],
        "expected_result": "接続成功",
        "priority": "高",
        "status": "未実施",
    })
    scenarios.append({
        "scenario_id": _next_id(),
        "category": "接続テスト",
        "scenario_name": "Target接続確認",
        "description": f"ターゲットシステム({tgt_name})への接続が正常に行えることを確認",
        "preconditions": "ターゲット接続が設定済み",
        "test_steps": ["IICSでTarget接続をテスト実行", "接続成功を確認"],
        "expected_result": "接続成功",
        "priority": "高",
        "status": "未実施",
    })
    scenarios.append({
        "scenario_id": _next_id(),
        "category": "接続テスト",
        "scenario_name": "認証テスト",
        "description": "認証情報（ユーザー/パスワード、APIキー等）が正しく機能することを確認",
        "preconditions": "認証情報が設定済み",
        "test_steps": ["認証情報を使用して接続テスト実行", "認証成功を確認", "不正な認証情報でのエラーを確認"],
        "expected_result": "正しい認証情報で接続成功、不正な認証情報でエラー",
        "priority": "高",
        "status": "未実施",
    })

    # --- b) 正常系シナリオ ---
    if "全件" in processing_method:
        scenarios.append({
            "scenario_id": _next_id(),
            "category": "正常系シナリオ",
            "scenario_name": "初回全件連携",
            "description": "ターゲットが空の状態でソースの全件データを連携する",
            "preconditions": "ターゲットテーブルが空、ソースにテストデータが存在",
            "test_steps": [
                "ターゲットテーブルをクリア",
                "ソースにテストデータを投入",
                "マッピングタスクを実行",
                "ターゲットのデータ件数・内容を確認",
            ],
            "expected_result": "ソースの全件がターゲットに正しく連携される",
            "priority": "高",
            "status": "未実施",
        })

    if "差分" in processing_method:
        scenarios.append({
            "scenario_id": _next_id(),
            "category": "正常系シナリオ",
            "scenario_name": "差分連携",
            "description": "前回連携以降に更新されたデータのみ連携する",
            "preconditions": "初回全件連携が完了済み、ソースに差分データが存在",
            "test_steps": [
                "ソースに新規・更新データを追加",
                "差分連携タスクを実行",
                "新規・更新データのみがターゲットに反映されたことを確認",
            ],
            "expected_result": "差分データのみが正しく連携される",
            "priority": "高",
            "status": "未実施",
        })

    # Always add these standard scenarios
    scenarios.append({
        "scenario_id": _next_id(),
        "category": "正常系シナリオ",
        "scenario_name": "空テーブル連携（0件）",
        "description": "ソースデータが0件の場合の動作を確認",
        "preconditions": "ソースにデータが存在しない",
        "test_steps": [
            "ソースデータを全件削除",
            "マッピングタスクを実行",
            "タスクが正常終了することを確認",
            "ターゲットに影響がないことを確認",
        ],
        "expected_result": "タスクが正常終了し、ターゲットに影響なし",
        "priority": "中",
        "status": "未実施",
    })
    scenarios.append({
        "scenario_id": _next_id(),
        "category": "正常系シナリオ",
        "scenario_name": "1件のみ連携",
        "description": "ソースデータが1件の場合の最小ケースを確認",
        "preconditions": "ソースに1件のテストデータが存在",
        "test_steps": [
            "ソースに1件のみテストデータを投入",
            "マッピングタスクを実行",
            "ターゲットに1件正しく連携されることを確認",
        ],
        "expected_result": "1件が正しくターゲットに連携される",
        "priority": "中",
        "status": "未実施",
    })
    scenarios.append({
        "scenario_id": _next_id(),
        "category": "正常系シナリオ",
        "scenario_name": "大量データ連携",
        "description": "想定最大件数でのデータ連携が正常に完了することを確認",
        "preconditions": "ソースに想定最大件数のテストデータが存在",
        "test_steps": [
            "ソースに想定最大件数のテストデータを投入",
            "マッピングタスクを実行",
            "全件がターゲットに正しく連携されることを確認",
            "処理時間を記録",
        ],
        "expected_result": "全件が正しく連携され、処理時間が許容範囲内",
        "priority": "高",
        "status": "未実施",
    })

    # --- c) フィールドマッピングテスト ---
    valid_mappings = [m for m in doc.mappings
                      if "未マッピング" not in m.source_field_name and "未マッピング" not in m.target_field_name]

    field_test_cases = []
    for m in valid_mappings:
        cases = _generate_test_cases(m)
        field_test_cases.append({
            "source_field": m.source_field_name,
            "target_field": m.target_field_name,
            "source_type": f"{m.source_field_type or ''}({m.source_field_length or ''})" if m.source_field_type else "",
            "target_type": f"{m.target_field_type or ''}({m.target_field_length or ''})" if m.target_field_type else "",
            "is_required": m.is_required == 1,
            "is_key": m.is_key_field == 1,
            "test_cases": cases,
        })

    scenarios.append({
        "scenario_id": _next_id(),
        "category": "フィールドマッピングテスト",
        "scenario_name": "全フィールドマッピング確認",
        "description": f"全{len(valid_mappings)}フィールドのマッピングが正しく動作することを確認",
        "preconditions": "テストデータが投入済み",
        "test_steps": [
            "各フィールドの型変換が正しいことを確認",
            "各フィールドの桁数制約が正しいことを確認",
            "NULL/必須チェックが正しく動作することを確認",
            "詳細はfield_test_casesセクションを参照",
        ],
        "expected_result": "全フィールドが仕様通りにマッピングされる",
        "priority": "高",
        "status": "未実施",
    })

    # --- d) 変換ロジックテスト ---
    transform_mappings = [m for m in valid_mappings if m.transformation_logic and m.transformation_logic.strip()]
    for m in transform_mappings:
        scenarios.append({
            "scenario_id": _next_id(),
            "category": "変換ロジックテスト",
            "scenario_name": f"{m.source_field_name} → {m.target_field_name} 変換確認",
            "description": f"変換ロジック「{m.transformation_logic}」が正しく動作することを確認",
            "preconditions": f"ソースフィールド {m.source_field_name} にテストデータが存在",
            "test_steps": [
                f"ソースに変換対象の値を投入（{m.source_field_name}）",
                "マッピングタスクを実行",
                f"ターゲットの {m.target_field_name} に変換後の値が正しく格納されていることを確認",
                "境界値・異常値での変換結果を確認",
            ],
            "expected_result": f"変換ロジック「{m.transformation_logic}」に従い正しく変換される",
            "priority": "高",
            "status": "未実施",
        })

    # --- e) エラーハンドリングテスト ---
    # Also check task-level config_json for error handling
    task_error_config = {}
    for task in (doc.tasks or []):
        if task.config_json:
            tc = _parse_json(task.config_json)
            if tc.get("error_handling") or tc.get("errorHandling"):
                task_error_config = tc.get("error_handling") or tc.get("errorHandling") or {}
                break

    scenarios.append({
        "scenario_id": _next_id(),
        "category": "エラーハンドリングテスト",
        "scenario_name": "エラー行スキップ確認",
        "description": "データエラーが発生した行がスキップされ、正常行が処理されることを確認",
        "preconditions": "ソースデータに正常行とエラー行（型不正、桁超過等）が混在",
        "test_steps": [
            "正常データとエラーデータを混在させたテストデータを投入",
            "マッピングタスクを実行",
            "正常行がターゲットに連携されていることを確認",
            "エラー行がスキップされていることを確認",
        ],
        "expected_result": "エラー行がスキップされ、正常行のみ連携される",
        "priority": "高",
        "status": "未実施",
    })
    scenarios.append({
        "scenario_id": _next_id(),
        "category": "エラーハンドリングテスト",
        "scenario_name": "エラー閾値超過時の動作",
        "description": "エラー件数が閾値を超えた場合にタスクが停止することを確認",
        "preconditions": "エラー閾値が設定済み、ソースにエラー閾値を超えるエラーデータが存在",
        "test_steps": [
            "エラー閾値を超えるエラーデータを投入",
            "マッピングタスクを実行",
            "エラー閾値超過でタスクが停止することを確認",
            "セッションログにエラー情報が記録されていることを確認",
        ],
        "expected_result": "エラー閾値超過でタスク停止、エラーログに詳細が記録される",
        "priority": "高",
        "status": "未実施",
    })
    scenarios.append({
        "scenario_id": _next_id(),
        "category": "エラーハンドリングテスト",
        "scenario_name": "エラーログ出力確認",
        "description": "エラー発生時にセッションログおよびエラーファイルに詳細が出力されることを確認",
        "preconditions": "エラーを含むテストデータが存在",
        "test_steps": [
            "エラーデータを投入しタスクを実行",
            "IICSセッションログを確認",
            "エラー行の内容、フィールド名、エラー原因が記録されていることを確認",
            "エラーファイル（存在する場合）の内容を確認",
        ],
        "expected_result": "エラー詳細（行番号、フィールド名、エラー内容）がログに出力される",
        "priority": "中",
        "status": "未実施",
    })

    # --- f) 重複・キー制約テスト ---
    key_fields = [m for m in valid_mappings if m.is_key_field == 1]
    if key_fields:
        key_names = ", ".join([m.target_field_name for m in key_fields])
        scenarios.append({
            "scenario_id": _next_id(),
            "category": "重複・キー制約テスト",
            "scenario_name": "重複キーテスト",
            "description": f"キーフィールド（{key_names}）が重複するデータの動作を確認",
            "preconditions": f"ソースにキーフィールド（{key_names}）が重複するデータが存在",
            "test_steps": [
                "同一キー値のデータを複数件投入",
                "マッピングタスクを実行",
                "重複キー時の動作（エラー/上書き/スキップ）を確認",
            ],
            "expected_result": "設定に従い、重複キーが適切に処理される",
            "priority": "高",
            "status": "未実施",
        })

    # Check for UPSERT/DELETE operations in tasks
    for task in (doc.tasks or []):
        op = (task.target_operation or "").upper()
        if "UPSERT" in op or "UPDATE" in op:
            scenarios.append({
                "scenario_id": _next_id(),
                "category": "重複・キー制約テスト",
                "scenario_name": f"UPSERT確認（{task.task_name}）",
                "description": "既存レコードが更新され、新規レコードが挿入されることを確認",
                "preconditions": "ターゲットに既存データが存在、ソースに更新データと新規データが存在",
                "test_steps": [
                    "ターゲットに既存データを投入",
                    "ソースに既存キーの更新データと新規キーのデータを投入",
                    "タスクを実行",
                    "既存レコードが更新されていることを確認",
                    "新規レコードが挿入されていることを確認",
                ],
                "expected_result": "既存レコードは更新、新規レコードは挿入される",
                "priority": "高",
                "status": "未実施",
            })
        if "DELETE" in op:
            scenarios.append({
                "scenario_id": _next_id(),
                "category": "重複・キー制約テスト",
                "scenario_name": f"削除テスト（{task.task_name}）",
                "description": "削除対象データが正しく削除されることを確認",
                "preconditions": "ターゲットに削除対象データが存在",
                "test_steps": [
                    "ターゲットに削除対象データを投入",
                    "削除タスクを実行",
                    "対象データが削除されていることを確認",
                    "対象外データが影響を受けていないことを確認",
                ],
                "expected_result": "削除対象のみが削除され、他のデータは影響なし",
                "priority": "高",
                "status": "未実施",
            })

    # --- g) Taskflowテスト ---
    taskflow = doc.taskflow
    if taskflow:
        steps = _parse_json_list(taskflow.steps_json) or _parse_json(taskflow.steps_json)
        step_names = []
        if isinstance(steps, list):
            step_names = [s.get("name") or s.get("task_name") or f"Step{i+1}" for i, s in enumerate(steps) if isinstance(s, dict)]

        scenarios.append({
            "scenario_id": _next_id(),
            "category": "Taskflowテスト",
            "scenario_name": "Taskflow正常完了テスト",
            "description": f"Taskflow「{taskflow.taskflow_name}」の全ステップが正常に完了することを確認",
            "preconditions": "全タスクの前提条件を満たすテストデータが存在",
            "test_steps": [
                "Taskflowを実行",
                *[f"ステップ「{name}」が正常完了することを確認" for name in step_names],
                "Taskflow全体が正常終了することを確認",
            ] if step_names else [
                "Taskflowを実行",
                "全ステップが正常完了することを確認",
                "Taskflow全体が正常終了することを確認",
            ],
            "expected_result": "Taskflowの全ステップが正常に完了する",
            "priority": "高",
            "status": "未実施",
        })
        scenarios.append({
            "scenario_id": _next_id(),
            "category": "Taskflowテスト",
            "scenario_name": "リトライテスト",
            "description": "タスク失敗時のリトライ動作を確認",
            "preconditions": "リトライ設定が有効、一時的なエラーが発生する環境",
            "test_steps": [
                "一時的にソース/ターゲット接続を不安定にする",
                "Taskflowを実行",
                "リトライが設定回数まで実行されることを確認",
                "リトライ成功時にTaskflowが正常完了することを確認",
            ],
            "expected_result": "リトライが正しく動作し、一時エラー後に復旧する",
            "priority": "中",
            "status": "未実施",
        })
        scenarios.append({
            "scenario_id": _next_id(),
            "category": "Taskflowテスト",
            "scenario_name": "通知テスト",
            "description": "Taskflow完了/失敗時の通知が正しく送信されることを確認",
            "preconditions": "通知設定が有効",
            "test_steps": [
                "Taskflowを正常実行し完了通知を確認",
                "Taskflowを意図的に失敗させ失敗通知を確認",
                "通知内容（件名、本文、宛先）が正しいことを確認",
            ],
            "expected_result": "完了/失敗時に適切な通知が送信される",
            "priority": "中",
            "status": "未実施",
        })
        scenarios.append({
            "scenario_id": _next_id(),
            "category": "Taskflowテスト",
            "scenario_name": "タイムアウトテスト",
            "description": "Taskflowのタイムアウト設定が正しく動作することを確認",
            "preconditions": "タイムアウト設定が有効、大量データまたは遅延環境",
            "test_steps": [
                "処理時間がタイムアウト値を超えるテストデータを投入",
                "Taskflowを実行",
                "タイムアウトでTaskflowが停止することを確認",
                "タイムアウトエラーがログに記録されることを確認",
            ],
            "expected_result": "タイムアウト時にTaskflowが停止し、エラーがログに記録される",
            "priority": "中",
            "status": "未実施",
        })

    # --- h) 性能テスト ---
    iics_detail = _parse_json(doc.iics_detail)
    has_perf_tuning = bool(iics_detail.get("performance_tuning") or iics_detail.get("performanceTuning")
                          or iics_detail.get("session_properties") or iics_detail.get("sessionProperties"))

    # Also check task config for performance settings
    if not has_perf_tuning:
        for task in (doc.tasks or []):
            tc = _parse_json(task.config_json)
            if tc.get("performance") or tc.get("session_properties") or tc.get("dtm_buffer_size"):
                has_perf_tuning = True
                break

    if has_perf_tuning:
        scenarios.append({
            "scenario_id": _next_id(),
            "category": "性能テスト",
            "scenario_name": "想定データ件数での処理時間",
            "description": "想定される本番データ件数での処理時間を測定する",
            "preconditions": "想定最大件数のテストデータが存在",
            "test_steps": [
                "想定最大件数のテストデータを投入",
                "タスクを実行し処理時間を記録",
                "処理時間が許容範囲内であることを確認",
                "メモリ使用量・CPU使用率を確認",
            ],
            "expected_result": "処理時間が許容範囲内に収まる",
            "priority": "高",
            "status": "未実施",
        })
        scenarios.append({
            "scenario_id": _next_id(),
            "category": "性能テスト",
            "scenario_name": "SLA時間内完了確認",
            "description": "SLAで定められた時間内にデータ連携が完了することを確認",
            "preconditions": "本番相当データ量のテストデータ、SLA値が定義済み",
            "test_steps": [
                "本番相当のデータ量を投入",
                "タスクを実行し処理時間を測定",
                "SLA時間内に完了することを確認",
                "複数回実行し処理時間のばらつきを確認",
            ],
            "expected_result": "SLA時間内に安定して完了する",
            "priority": "高",
            "status": "未実施",
        })

    # =============================
    # 4. テストデータ仕様
    # =============================
    test_data_spec = {
        "source_object": doc.source_object or "",
        "target_object": doc.target_object or "",
        "scenarios": [],
    }

    # Categorize scenarios for data spec
    category_data_reqs = {
        "接続テスト": {
            "data_requirement": "テストデータ不要（接続テストのみ）",
            "source_preparation": "接続情報の設定",
            "expected_target": "N/A",
        },
        "正常系シナリオ": {
            "data_requirement": "正常値のテストデータ（1件、複数件、最大件数）",
            "source_preparation": "各シナリオに応じたテストデータをソースに投入",
            "expected_target": "ソースデータがマッピング定義に従い正しく変換されたデータ",
        },
        "フィールドマッピングテスト": {
            "data_requirement": "各フィールドの型・桁数の境界値を含むテストデータ",
            "source_preparation": "正常値、最大桁、NULL、特殊文字、桁超過等のパターンを含むデータ",
            "expected_target": "各フィールドが仕様通りにマッピングされたデータ",
        },
        "変換ロジックテスト": {
            "data_requirement": "変換対象の入力値と期待される出力値のペア",
            "source_preparation": "変換ロジックの入力となる各種パターンのデータ",
            "expected_target": "変換ロジックに従い変換されたデータ",
        },
        "エラーハンドリングテスト": {
            "data_requirement": "エラーを発生させるテストデータ（型不正、桁超過、必須NULL等）",
            "source_preparation": "正常行とエラー行を混在させたデータ",
            "expected_target": "正常行のみがターゲットに連携、エラー行はスキップ",
        },
        "重複・キー制約テスト": {
            "data_requirement": "重複キー、更新データ、削除対象データ",
            "source_preparation": "既存データとの重複を含むテストデータ",
            "expected_target": "UPSERT/DELETE操作の結果に応じたデータ",
        },
        "Taskflowテスト": {
            "data_requirement": "Taskflowの全ステップを通過するテストデータ",
            "source_preparation": "各タスクの入力データ",
            "expected_target": "全ステップ正常完了後のデータ",
        },
        "性能テスト": {
            "data_requirement": "想定最大件数のテストデータ（本番相当量）",
            "source_preparation": "大量データ生成ツール等で本番相当のデータを準備",
            "expected_target": "全件が正しく連携されたデータ",
        },
    }

    seen_categories = set()
    for s in scenarios:
        cat = s["category"]
        if cat not in seen_categories:
            seen_categories.add(cat)
            reqs = category_data_reqs.get(cat, {
                "data_requirement": "テストデータの準備が必要",
                "source_preparation": "シナリオに応じたデータを準備",
                "expected_target": "仕様に従ったデータ",
            })
            test_data_spec["scenarios"].append({
                "category": cat,
                **reqs,
            })

    # Add field-specific data for key fields
    if key_fields:
        test_data_spec["key_fields"] = [
            {
                "field_name": m.target_field_name,
                "field_type": m.target_field_type or "",
                "note": "キーフィールド：重複テスト時に同一値のデータを準備すること",
            }
            for m in key_fields
        ]

    # Add transformation-specific data
    if transform_mappings:
        test_data_spec["transformation_fields"] = [
            {
                "source_field": m.source_field_name,
                "target_field": m.target_field_name,
                "logic": m.transformation_logic,
                "note": "変換前後の値ペアを準備すること",
            }
            for m in transform_mappings
        ]

    return {
        "test_overview": test_overview,
        "test_environment": test_environment,
        "test_scenarios": scenarios,
        "field_test_cases": field_test_cases,
        "test_data_spec": test_data_spec,
    }


@router.get("/{id}/test-data-csv")
def export_test_data_csv(
    id: str,
    encoding: str = Query(None, description="Override encoding"),
    delimiter: str = Query(None, description="Override delimiter"),
    has_header: bool = Query(None, description="Override header presence"),
    qualifier: str = Query(None, description="Override text qualifier"),
    line_ending: str = Query(None, description="Override line ending"),
    db: Session = Depends(get_db),
):
    """マッピング定義からCSVテストデータファイル（ソース投入用＋ターゲット期待値）を生成しZIPで返す"""
    import csv
    import io
    import json
    import zipfile
    import random
    from datetime import datetime, timedelta

    doc = db.get(DesignDocument, id)
    if not doc:
        raise HTTPException(404, "設計書が見つかりません")

    interface = db.get(Interface, doc.interface_id)
    iface_name = interface.interface_id if interface else "test"

    # --- ファイルプロパティの読み取り ---
    def _parse_json_safe(val):
        if not val:
            return {}
        try:
            parsed = json.loads(val)
            return parsed if isinstance(parsed, dict) else {}
        except (json.JSONDecodeError, TypeError):
            return {}

    source_props = _parse_json_safe(doc.source_file_properties)
    target_props = _parse_json_safe(doc.target_file_properties)

    # --- 日本語オプション値 → 実際の値へのマッピング ---
    ENCODING_MAP = {
        "UTF-8": "utf-8",
        "UTF-8 (BOM付き)": "utf-8-sig",
        "Shift_JIS": "shift_jis",
        "EUC-JP": "euc-jp",
    }
    DELIMITER_MAP = {
        "カンマ（,）": ",",
        "タブ（\\t）": "\t",
        "タブ": "\t",
        "パイプ（|）": "|",
        "セミコロン（;）": ";",
    }
    HEADER_MAP = {
        "あり（1行目）": True,
        "あり": True,
        "なし": False,
    }
    QUALIFIER_MAP = {
        "ダブルクォート（\"）": "double",
        "ダブルクォート": "double",
        "なし": "none",
        "シングルクォート（'）": "single",
        "シングルクォート": "single",
    }
    LINE_ENDING_MAP = {
        "CRLF（Windows）": "\r\n",
        "CRLF": "\r\n",
        "LF（Unix/Mac）": "\n",
        "LF": "\n",
    }

    # デフォルト値
    DEFAULT_ENCODING = "utf-8-sig"
    DEFAULT_DELIMITER = ","
    DEFAULT_HAS_HEADER = True
    DEFAULT_QUALIFIER = "double"
    DEFAULT_LINE_ENDING = "\r\n"

    def resolve_encoding(props_val, override):
        if override:
            return ENCODING_MAP.get(override, override)
        if props_val:
            return ENCODING_MAP.get(props_val, props_val)
        return DEFAULT_ENCODING

    def resolve_delimiter(props_val, override):
        if override:
            return DELIMITER_MAP.get(override, override)
        if props_val:
            return DELIMITER_MAP.get(props_val, props_val)
        return DEFAULT_DELIMITER

    def resolve_has_header(props_val, override):
        if override is not None:
            return override
        if props_val is not None:
            if isinstance(props_val, bool):
                return props_val
            return HEADER_MAP.get(props_val, DEFAULT_HAS_HEADER)
        return DEFAULT_HAS_HEADER

    def resolve_qualifier(props_val, override):
        if override:
            return QUALIFIER_MAP.get(override, override)
        if props_val:
            return QUALIFIER_MAP.get(props_val, props_val)
        return DEFAULT_QUALIFIER

    def resolve_line_ending(props_val, override):
        if override:
            return LINE_ENDING_MAP.get(override, override)
        if props_val:
            return LINE_ENDING_MAP.get(props_val, props_val)
        return DEFAULT_LINE_ENDING

    # ソース側のフォーマット設定を決定
    src_encoding = resolve_encoding(source_props.get("csv_encoding"), encoding)
    src_delimiter = resolve_delimiter(source_props.get("csv_delimiter"), delimiter)
    src_has_header = resolve_has_header(source_props.get("csv_has_header"), has_header)
    src_qualifier = resolve_qualifier(source_props.get("csv_qualifier"), qualifier)
    src_line_ending = resolve_line_ending(source_props.get("csv_line_ending"), line_ending)

    # ターゲット側のフォーマット設定を決定
    tgt_encoding = resolve_encoding(target_props.get("csv_encoding"), encoding)
    tgt_delimiter = resolve_delimiter(target_props.get("csv_delimiter"), delimiter)
    tgt_has_header = resolve_has_header(target_props.get("csv_has_header"), has_header)
    tgt_qualifier = resolve_qualifier(target_props.get("csv_qualifier"), qualifier)
    tgt_line_ending = resolve_line_ending(target_props.get("csv_line_ending"), line_ending)

    # qualifier → csv quoting設定
    def get_quoting_and_quotechar(qual):
        if qual == "double":
            return csv.QUOTE_ALL, '"'
        elif qual == "single":
            return csv.QUOTE_ALL, "'"
        else:  # "none"
            return csv.QUOTE_NONE, None

    # 表示用ラベル（README用）
    def encoding_label(enc):
        reverse = {v: k for k, v in ENCODING_MAP.items()}
        return reverse.get(enc, enc)

    def delimiter_label(dlm):
        reverse = {v: k for k, v in DELIMITER_MAP.items()}
        return reverse.get(dlm, dlm)

    def qualifier_label(qual):
        return {"double": "ダブルクォート", "single": "シングルクォート", "none": "なし"}.get(qual, qual)

    def line_ending_label(le):
        return {"\r\n": "CRLF（Windows）", "\n": "LF（Unix/Mac）"}.get(le, le)

    # マッピング済みフィールドのみ
    valid_mappings = [m for m in doc.mappings
                      if "未マッピング" not in m.source_field_name and "未マッピング" not in m.target_field_name]

    if not valid_mappings:
        raise HTTPException(400, "マッピング済みフィールドがありません")

    # --- テストデータ行を生成 ---
    def gen_value(field_type: str, length: str, precision: str, case_type: str, field_name: str) -> str:
        ft = (field_type or "").lower()
        ln = int(length) if length and length.isdigit() else 50
        pr = int(precision) if precision and precision.isdigit() else 0

        string_types = {"string", "varchar", "nvarchar", "char", "text", "nchar", "id"}
        numeric_types = {"integer", "int", "bigint", "smallint", "number", "decimal", "float", "double", "numeric", "currency"}
        date_types = {"date", "datetime", "timestamp", "time"}
        bool_types = {"boolean", "bool", "checkbox"}

        if case_type == "null":
            return ""

        if case_type == "max_length":
            if ft in string_types:
                return "A" * min(ln, 255)
            elif ft in numeric_types:
                if pr > 0:
                    return "9" * max(ln - pr - 1, 1) + "." + "9" * pr
                return "9" * min(ln, 18)

        if case_type == "boundary_zero":
            return "0"
        if case_type == "boundary_negative":
            return "-1"
        if case_type == "special_chars":
            return "テスト'\"&<>\\データ"
        if case_type == "min_date":
            return "1900-01-01"
        if case_type == "max_date":
            return "2099-12-31"
        if case_type == "invalid_date":
            return "2025/13/32"
        if case_type == "overflow":
            if ft in string_types:
                return "X" * (min(ln, 255) + 10)
            elif ft in numeric_types:
                return "9" * (min(ln, 18) + 1)

        # 正常値生成
        fn = (field_name or "").lower()
        if ft in bool_types:
            return random.choice(["true", "false", "1", "0"])
        if "id" in fn and (ft in string_types or "id" in ft):
            return f"00{random.randint(10000, 99999)}ABCDEF"[:min(ln, 18)]
        if "name" in fn or "名" in fn:
            names = ["山田太郎", "田中花子", "佐藤一郎", "鈴木美咲", "高橋健太"]
            return random.choice(names) if case_type == "normal" else f"テスト{random.randint(1,99)}"
        if "email" in fn or "メール" in fn:
            return f"test{random.randint(1,99)}@example.com"
        if "phone" in fn or "電話" in fn or "tel" in fn:
            return f"03-{random.randint(1000,9999)}-{random.randint(1000,9999)}"
        if "address" in fn or "住所" in fn:
            return "東京都千代田区丸の内1-1-1"
        if "date" in fn or "日" in fn or ft in date_types:
            base = datetime(2025, 1, 1) + timedelta(days=random.randint(0, 365))
            return base.strftime("%Y-%m-%d")
        if ft in numeric_types:
            if pr > 0:
                return f"{random.randint(1, 10**(min(ln-pr, 6)))}.{''.join([str(random.randint(0,9)) for _ in range(pr)])}"
            return str(random.randint(1, 10**min(ln, 6)))
        if ft in string_types:
            return f"テストデータ_{random.randint(100, 999)}"
        return f"data_{random.randint(1, 999)}"

    # テストケースのパターン定義
    test_patterns = [
        ("TC-001", "正常系：基本データ", "normal"),
        ("TC-002", "正常系：別パターン", "normal"),
        ("TC-003", "正常系：別パターン2", "normal"),
        ("TC-004", "境界値：最大桁数", "max_length"),
        ("TC-005", "境界値：NULL/空文字（必須項目はエラー期待）", "null"),
        ("TC-006", "境界値：数値ゼロ", "boundary_zero"),
        ("TC-007", "境界値：負数", "boundary_negative"),
        ("TC-008", "異常系：特殊文字", "special_chars"),
        ("TC-009", "異常系：桁超過", "overflow"),
        ("TC-010", "境界値：最小日付", "min_date"),
    ]

    num_rows = len(test_patterns)

    # --- CSV生成ヘルパー ---
    def build_csv_bytes(headers, rows, enc, dlm, with_header, qual, le):
        quoting, quotechar = get_quoting_and_quotechar(qual)
        buf = io.StringIO()
        # QUOTE_NONE の場合は escapechar が必要
        writer_kwargs = dict(delimiter=dlm, quoting=quoting, lineterminator="\n")
        if quotechar:
            writer_kwargs["quotechar"] = quotechar
        if quoting == csv.QUOTE_NONE:
            writer_kwargs["escapechar"] = "\\"
        writer = csv.writer(buf, **writer_kwargs)
        if with_header:
            writer.writerow(headers)
        for row in rows:
            writer.writerow(row)
        text = buf.getvalue()
        # 改行コードの変換（csv.writerは\nで書き出し → 必要に応じて\r\nへ変換）
        if le == "\r\n":
            text = text.replace("\n", "\r\n")
        # エンコーディング
        if enc == "utf-8-sig":
            return b'\xef\xbb\xbf' + text.encode("utf-8")
        else:
            return text.encode(enc, errors="replace")

    # ソース用データ行の生成
    src_headers = ["テストケースID", "テストケース説明"] + [m.source_field_name for m in valid_mappings]
    src_rows = []
    for tc_id, tc_desc, tc_type in test_patterns:
        row = [tc_id, tc_desc]
        for m in valid_mappings:
            val = gen_value(m.source_field_type, m.source_field_length, m.source_field_precision, tc_type, m.source_field_name)
            row.append(val)
        src_rows.append(row)

    # ターゲット期待値データ行の生成
    tgt_headers = ["テストケースID", "テストケース説明", "期待結果"] + [m.target_field_name for m in valid_mappings]
    tgt_rows = []
    for tc_id, tc_desc, tc_type in test_patterns:
        if tc_type == "null":
            has_required = any(m.is_required for m in valid_mappings)
            expected = "エラー（必須項目NULL）" if has_required else "正常（NULL許容）"
        elif tc_type == "overflow":
            expected = "エラーまたは切り捨て"
        elif tc_type in ("normal", "max_length", "boundary_zero", "boundary_negative", "special_chars", "min_date", "max_date"):
            expected = "正常"
        else:
            expected = "確認要"

        row = [tc_id, tc_desc, expected]
        for m in valid_mappings:
            if tc_type == "null" and m.is_required:
                row.append("【エラー期待】")
            elif tc_type == "null":
                row.append("NULL")
            elif tc_type == "overflow":
                row.append("【エラーまたは切り捨て】")
            elif m.transformation_logic and m.transformation_logic.strip():
                src_val = gen_value(m.source_field_type, m.source_field_length, m.source_field_precision, tc_type, m.source_field_name)
                row.append(f"[変換確認] {m.transformation_logic}: {src_val}")
            else:
                row.append(gen_value(m.target_field_type or m.source_field_type,
                                    m.target_field_length or m.source_field_length,
                                    m.target_field_precision or m.source_field_precision,
                                    tc_type, m.target_field_name))
        tgt_rows.append(row)

    # CSV バイト列を生成
    src_bytes = build_csv_bytes(src_headers, src_rows, src_encoding, src_delimiter, src_has_header, src_qualifier, src_line_ending)
    tgt_bytes = build_csv_bytes(tgt_headers, tgt_rows, tgt_encoding, tgt_delimiter, tgt_has_header, tgt_qualifier, tgt_line_ending)

    # README テストデータ仕様
    src_filename = f"{iface_name}_source_testdata.csv"
    tgt_filename = f"{iface_name}_target_expected.csv"
    readme_text = f"""\
=== テストデータ仕様 ===

■ ソーステストデータ ({src_filename})
  文字コード: {encoding_label(src_encoding)}
  区切り文字: {delimiter_label(src_delimiter)}
  ヘッダー行: {"あり" if src_has_header else "なし"}
  テキスト修飾子: {qualifier_label(src_qualifier)}
  改行コード: {line_ending_label(src_line_ending)}
  データ件数: {num_rows}件

■ ターゲット期待値データ ({tgt_filename})
  文字コード: {encoding_label(tgt_encoding)}
  区切り文字: {delimiter_label(tgt_delimiter)}
  ヘッダー行: {"あり" if tgt_has_header else "なし"}
  テキスト修飾子: {qualifier_label(tgt_qualifier)}
  改行コード: {line_ending_label(tgt_line_ending)}
  データ件数: {num_rows}件
"""

    # ZIP化
    zip_buffer = io.BytesIO()
    with zipfile.ZipFile(zip_buffer, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr(src_filename, src_bytes)
        zf.writestr(tgt_filename, tgt_bytes)

        # テストケース概要シート（常にBOM UTF-8、カンマ区切り）
        bom = "\ufeff"
        summary_buffer = io.StringIO()
        summary_writer = csv.writer(summary_buffer, quoting=csv.QUOTE_ALL)
        summary_writer.writerow(["テストケースID", "テストケース説明", "テスト種別", "期待結果", "実行結果", "備考"])
        for tc_id, tc_desc, tc_type in test_patterns:
            kind = {"normal": "正常系", "max_length": "境界値", "null": "境界値",
                    "boundary_zero": "境界値", "boundary_negative": "境界値",
                    "special_chars": "異常系", "overflow": "異常系",
                    "min_date": "境界値", "max_date": "境界値", "invalid_date": "異常系"}.get(tc_type, "その他")
            expected = "正常" if tc_type in ("normal", "max_length", "boundary_zero", "boundary_negative", "special_chars", "min_date") else "エラー/確認"
            summary_writer.writerow([tc_id, tc_desc, kind, expected, "", ""])
        zf.writestr(f"{iface_name}_test_summary.csv", bom + summary_buffer.getvalue())

        # README仕様ファイル
        zf.writestr("README_テストデータ仕様.txt", readme_text.encode("utf-8-sig"))

    zip_buffer.seek(0)
    filename = f"{iface_name}_testdata.zip"
    return StreamingResponse(
        zip_buffer,
        media_type="application/zip",
        headers={"Content-Disposition": f"attachment; filename*=UTF-8''{quote(filename)}"},
    )


@router.put("/{id}/mermaid")
def update_mermaid(id: str, data: dict, db: Session = Depends(get_db)):
    """設計書のMermaidダイアグラムを更新"""
    doc = db.get(DesignDocument, id)
    if not doc:
        raise HTTPException(404, "設計書が見つかりません")
    doc.mermaid_diagram = data.get("mermaid_diagram", "")
    db.commit()
    return {"status": "ok", "mermaid_diagram": doc.mermaid_diagram}


@router.put("/{id}/iics-detail")
def update_iics_detail(id: str, data: dict, db: Session = Depends(get_db)):
    """設計書のIICS詳細設計情報を更新"""
    import json as _json
    doc = db.get(DesignDocument, id)
    if not doc:
        raise HTTPException(404, "設計書が見つかりません")
    doc.iics_detail = _json.dumps(data.get("iics_detail", {}), ensure_ascii=False)
    db.commit()
    return {"status": "ok", "iics_detail": doc.iics_detail}


@router.put("/{id}/mappings", response_model=DesignDocResponse)
def update_mappings(id: str, data: MappingsUpdateRequest, db: Session = Depends(get_db)):
    doc = db.get(DesignDocument, id)
    if not doc:
        raise HTTPException(404, "設計書が見つかりません")

    db.query(FieldMapping).filter(FieldMapping.design_document_id == id).delete()

    for i, m in enumerate(data.mappings):
        mapping = FieldMapping(
            design_document_id=id,
            display_order=i + 1,
            **m.model_dump(),
        )
        db.add(mapping)

    db.commit()
    db.refresh(doc)
    return doc
