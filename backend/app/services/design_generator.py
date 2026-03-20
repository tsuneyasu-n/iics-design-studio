import json
import re

from sqlalchemy.orm import Session

from app.models.hearing import HearingForm
from app.models.design_doc import DesignDocument, FieldMapping
from app.models.interface import Interface
from app.templates.patterns import get_pattern
from app.routers.task_design import generate_task_designs

# ソース/ターゲットのシステム種別 → 表示用ラベル・アイコン
_SYSTEM_INFO: dict[str, dict[str, str]] = {
    "csv":        {"icon": "📁", "label": "ファイル",      "action_src": "読み込み", "action_tgt": "書き出し"},
    "salesforce":  {"icon": "☁️",  "label": "Salesforce",   "action_src": "SOQL実行", "action_tgt": "Upsert/Insert"},
    "database":    {"icon": "🗄️", "label": "データベース",  "action_src": "SQL実行",  "action_tgt": "MERGE/INSERT"},
    "rest_api":    {"icon": "🌐", "label": "REST API",     "action_src": "GET実行",  "action_tgt": "POST/PUT実行"},
    "s4hana":      {"icon": "🏢", "label": "SAP S/4HANA",  "action_src": "OData/RFC", "action_tgt": "BAPI/IDoc"},
    "kafka":       {"icon": "📨", "label": "Kafka/MQ",     "action_src": "Subscribe", "action_tgt": "Publish"},
    "snowflake":   {"icon": "❄️",  "label": "Snowflake",    "action_src": "SQL実行",  "action_tgt": "COPY INTO"},
    "bigquery":    {"icon": "📊", "label": "BigQuery",     "action_src": "SQL実行",  "action_tgt": "INSERT/MERGE"},
}

_PROCESSING_LABELS: dict[str, str] = {
    "full_replace": "全件洗替",
    "differential": "差分更新",
    "append": "追記",
}


def _generate_design_mermaid(
    source_type: str,
    target_type: str,
    source_object: str | None,
    target_object: str | None,
    task_type: str,
    processing_method: str | None,
) -> str:
    """設計書用の具体的なデータ処理フロー図を生成する。

    IICSインポートレベルの詳細設計 — 実際のオブジェクト名・接続方式・
    処理内容・エラー処理を具体的に記載する。
    """
    src = _SYSTEM_INFO.get(source_type, {"icon": "📦", "label": source_type, "action_src": "データ取得", "action_tgt": "データ書込"})
    tgt = _SYSTEM_INFO.get(target_type, {"icon": "📦", "label": target_type, "action_src": "データ取得", "action_tgt": "データ書込"})

    src_obj = source_object or src["label"]
    tgt_obj = target_object or tgt["label"]
    proc_label = _PROCESSING_LABELS.get(processing_method or "", processing_method or "処理")

    # 接続方式の推定
    conn_info = {
        "csv": "File",
        "salesforce": "Salesforce",
        "database": "JDBC",
        "rest_api": "REST/SOAP",
        "s4hana": "SAP OData",
        "kafka": "Kafka",
        "snowflake": "Snowflake",
        "bigquery": "BigQuery",
    }
    src_conn = conn_info.get(source_type, "Connector")
    tgt_conn = conn_info.get(target_type, "Connector")

    return f"""graph LR
    SRC["{src['icon']} <b>{src['label']}</b><br/>{src_obj}<br/><small>{src_conn} 接続</small>"]

    subgraph TASK["📦 Mapping Task"]
        direction LR
        TX["🔣 変換・マッピング<br/><small>抽出フィルタ → 式・Lookup → {proc_label}</small>"]
    end

    TGT["{tgt['icon']} <b>{tgt['label']}</b><br/>{tgt_obj}<br/><small>{tgt_conn} 接続</small>"]
    TF["📋 Taskflow<br/><small>実行制御・スケジュール</small>"]
    ERR["⚠️ エラー処理<br/><small>リトライ・通知・ログ</small>"]
    SRC -->|"{src['action_src']}"| TX
    TX -->|"{proc_label}"| TGT
    TF -.->|"実行開始"| TASK
    TX -.->|"エラー行"| ERR
    TF -.->|"完了/失敗"| ERR
    style SRC fill:#e3f2fd,stroke:#1565c0,stroke-width:2px,rx:10
    style TASK fill:#fffde7,stroke:#f9a825,stroke-width:2px,rx:10
    style TX fill:#fff3e0,stroke:#ef6c00,stroke-width:2px,rx:8
    style TGT fill:#e8f5e9,stroke:#2e7d32,stroke-width:2px,rx:10
    style TF fill:#f3e5f5,stroke:#7b1fa2,stroke-width:1px,rx:8
    style ERR fill:#ffebee,stroke:#c62828,stroke-width:1px,rx:8"""


def parse_field_list(text: str) -> list[dict]:
    """テキスト形式のフィールド一覧をパースする。

    対応形式:
    1. 改行区切り（各行: フィールド名, データ型, 桁数, 必須/NULL, 説明）
    2. カンマ区切りの単純リスト（1行にフィールド名だけを列挙）
    """
    fields = []
    if not text:
        return fields

    lines = [l.strip() for l in text.strip().split("\n") if l.strip()]

    if len(lines) == 1:
        # 1行の場合：カンマ区切りのフィールド名リストか、1フィールドの詳細定義か判定
        parts = [p.strip() for p in lines[0].split(",")]
        # 全パーツが識別子風（型名や桁数っぽくない）なら単純リストとして扱う
        looks_like_simple_list = len(parts) > 2 and all(
            re.match(r"^[A-Za-z_][A-Za-z0-9_]*$", p) for p in parts
        )
        if looks_like_simple_list:
            for name in parts:
                fields.append({"name": name, "type": "string", "length": "", "nullable": "", "description": ""})
            return fields

    for line in lines:
        parts = [p.strip() for p in line.split(",")]
        field = {
            "name": parts[0] if len(parts) > 0 else "",
            "type": parts[1] if len(parts) > 1 else "string",
            "length": parts[2] if len(parts) > 2 else "",
            "nullable": parts[3] if len(parts) > 3 else "",
            "description": parts[4] if len(parts) > 4 else "",
        }
        if field["name"]:
            fields.append(field)
    return fields


def guess_transformation_type(source_type: str, target_type: str) -> str:
    """ソースとターゲットの型から変換種別を推定する"""
    source_type = (source_type or "").lower()
    target_type = (target_type or "").lower()

    if source_type == target_type:
        return "direct"

    # 文字列型の変換
    string_types = {"string", "varchar", "nvarchar", "char", "text", "nchar"}
    if source_type in string_types and target_type in string_types:
        return "direct"

    # 数値型の変換
    numeric_types = {"integer", "int", "bigint", "smallint", "number", "decimal", "float", "double", "numeric"}
    if source_type in numeric_types and target_type in numeric_types:
        return "type_cast"

    # 日付型の変換
    date_types = {"date", "datetime", "timestamp", "time"}
    if source_type in date_types and target_type in date_types:
        return "type_cast"

    # 型が異なる場合
    if source_type in string_types and target_type in numeric_types:
        return "type_cast"
    if source_type in numeric_types and target_type in string_types:
        return "type_cast"

    return "formula"


def generate_transformation_logic(source_field: dict, target_field: dict, trans_type: str) -> str:
    """変換ロジックの雛形を生成する"""
    if trans_type == "direct":
        return ""

    source_type = (source_field.get("type") or "").lower()
    target_type = (target_field.get("type") or "").lower()

    string_types = {"string", "varchar", "nvarchar", "char", "text", "nchar"}
    numeric_types = {"integer", "int", "bigint", "smallint", "number", "decimal", "float", "double", "numeric"}
    date_types = {"date", "datetime", "timestamp", "time"}

    if trans_type == "type_cast":
        if source_type in string_types and target_type in numeric_types:
            return f"TO_NUMBER({source_field['name']})"
        if source_type in numeric_types and target_type in string_types:
            return f"TO_CHAR({source_field['name']})"
        if source_type in date_types and target_type in string_types:
            return f"TO_CHAR({source_field['name']}, 'YYYY-MM-DD')"
        if source_type in string_types and target_type in date_types:
            return f"TO_DATE({source_field['name']}, 'YYYY-MM-DD')"
        return f"CAST({source_field['name']} AS {target_type.upper()})"

    return "要確認: 変換ロジックを定義してください"


def _is_not_nullable(field: dict) -> bool:
    """フィールド定義からNOT NULL（必須）かどうかを判定する"""
    nullable = field.get("nullable", "")
    if isinstance(nullable, bool):
        return not nullable
    nullable_str = str(nullable).upper().strip()
    return nullable_str in ("NOT NULL", "NO", "FALSE", "0", "N")


def match_fields(source_fields: list[dict], target_fields: list[dict]) -> list[dict]:
    """ソースとターゲットのフィールドを名前ベースでマッチングする"""
    mappings = []

    # 正規化した名前でインデックス作成
    def normalize(name: str) -> str:
        return re.sub(r"[_\-\s]", "", name.lower().replace("__c", ""))

    target_map = {}
    for tf in target_fields:
        norm = normalize(tf["name"])
        target_map[norm] = tf

    matched_targets = set()

    for sf in source_fields:
        norm_source = normalize(sf["name"])
        matched_target = target_map.get(norm_source)

        if matched_target:
            trans_type = guess_transformation_type(sf.get("type", ""), matched_target.get("type", ""))
            logic = generate_transformation_logic(sf, matched_target, trans_type)
            # nullable判定: "NOT NULL"やFalseなら必須
            is_req = 1 if _is_not_nullable(sf) or _is_not_nullable(matched_target) else 0
            mappings.append({
                "source_field_name": sf["name"],
                "source_field_type": sf.get("type", ""),
                "source_field_length": sf.get("length", ""),
                "source_field_precision": sf.get("precision", ""),
                "target_field_name": matched_target["name"],
                "target_field_type": matched_target.get("type", ""),
                "target_field_length": matched_target.get("length", ""),
                "target_field_precision": matched_target.get("precision", ""),
                "transformation_type": trans_type,
                "transformation_logic": logic,
                "is_key_field": 0,
                "is_required": is_req,
                "notes": "",
            })
            matched_targets.add(normalize(matched_target["name"]))
        else:
            mappings.append({
                "source_field_name": sf["name"],
                "source_field_type": sf.get("type", ""),
                "source_field_length": sf.get("length", ""),
                "source_field_precision": sf.get("precision", ""),
                "target_field_name": "（未マッピング）",
                "target_field_type": "",
                "target_field_length": "",
                "target_field_precision": "",
                "transformation_type": "",
                "transformation_logic": "",
                "is_key_field": 0,
                "is_required": 1 if _is_not_nullable(sf) else 0,
                "notes": "自動マッチング失敗",
            })

    for tf in target_fields:
        if normalize(tf["name"]) not in matched_targets:
            mappings.append({
                "source_field_name": "（未マッピング）",
                "source_field_type": "",
                "source_field_length": "",
                "source_field_precision": "",
                "target_field_name": tf["name"],
                "target_field_type": tf.get("type", ""),
                "target_field_length": tf.get("length", ""),
                "target_field_precision": tf.get("precision", ""),
                "transformation_type": "",
                "transformation_logic": "",
                "is_key_field": 0,
                "is_required": 1 if _is_not_nullable(tf) else 0,
                "notes": "自動マッチング失敗",
            })

    return mappings


def get_answer(questions, key_suffix: str) -> str | None:
    """質問リストから指定キーの回答を取得する"""
    for q in questions:
        if q.question_key.endswith(key_suffix):
            return q.answer
    return None


def generate_design_document(db: Session, interface_id: str, hearing_form_id: str) -> DesignDocument:
    """ヒアリング回答から設計書を自動生成する"""

    interface = db.get(Interface, interface_id)
    form = db.get(HearingForm, hearing_form_id)

    if not interface or not form:
        raise ValueError("インターフェースまたはヒアリングフォームが見つかりません")

    questions = form.questions
    source_qs = [q for q in questions if q.question_key.startswith("source_")]
    target_qs = [q for q in questions if q.question_key.startswith("target_")]

    # ソース情報の構造化
    source_fields_text = get_answer(source_qs, "_fields")
    source_fields = parse_field_list(source_fields_text or "")

    # ターゲット情報の構造化
    target_fields_text = get_answer(target_qs, "_fields")
    target_fields = parse_field_list(target_fields_text or "")

    # ソース接続情報
    source_connection = {}
    for q in source_qs:
        if q.category == "source_connection" and q.answer:
            source_connection[q.question_key.replace("source_", "")] = q.answer

    # ターゲット接続情報
    target_connection = {}
    for q in target_qs:
        if q.category == "target_connection" and q.answer:
            target_connection[q.question_key.replace("target_", "")] = q.answer

    # ソースオブジェクト名
    source_object = (
        get_answer(source_qs, "_object_name")
        or get_answer(source_qs, "_table_name")
        or get_answer(source_qs, "_endpoint")
        or get_answer(source_qs, "_path")
        or ""
    )

    # ターゲットオブジェクト名
    target_object = (
        get_answer(target_qs, "_object_name")
        or get_answer(target_qs, "_table_name")
        or get_answer(target_qs, "_endpoint")
        or get_answer(target_qs, "_path")
        or ""
    )

    # 処理方式
    processing_method_answer = (
        get_answer(source_qs, "_processing_method")
        or get_answer(target_qs, "_processing_method")
        or ""
    )
    processing_method_map = {
        "洗替": "full_replace",
        "TRUNCATE": "full_replace",
        "差分": "differential",
        "MERGE": "differential",
        "UPSERT": "differential",
        "Upsert": "differential",
        "追記": "append",
        "INSERT": "append",
        "DELETE": "full_replace",
    }
    processing_method = "full_replace"
    for key, val in processing_method_map.items():
        if key in (processing_method_answer or ""):
            processing_method = val
            break

    # エラー処理
    error_policy = get_answer(source_qs, "_error_policy") or get_answer(target_qs, "_error_policy") or ""
    error_notification = get_answer(source_qs, "_error_notification") or get_answer(target_qs, "_error_notification") or ""
    error_handling = json.dumps({
        "policy": error_policy,
        "notification": error_notification,
    }, ensure_ascii=False)

    # フィールドマッチング
    field_mappings = match_fields(source_fields, target_fields)

    # キー項目の設定
    source_keys = get_answer(source_qs, "_key_fields") or get_answer(source_qs, "_primary_key") or ""
    key_names = [k.strip().lower() for k in source_keys.split(",") if k.strip()]
    for m in field_mappings:
        if m["source_field_name"].lower() in key_names:
            m["is_key_field"] = 1

    # 処理パターン推定
    has_type_conversion = any(m["transformation_type"] == "type_cast" for m in field_mappings)
    has_unmatched = any("未マッピング" in m["source_field_name"] or "未マッピング" in m["target_field_name"] for m in field_mappings)
    if has_unmatched:
        suggested_pattern = "conditional"
    elif has_type_conversion:
        suggested_pattern = "type_conversion"
    else:
        suggested_pattern = "simple_copy"

    # 連携パターン取得
    pattern = get_pattern(interface.source_system_type, interface.target_system_type)
    pattern_id = pattern["pattern_id"] if pattern else None
    pattern_name = pattern["pattern_name"] if pattern else None
    task_type = pattern["task_type"] if pattern else None
    data_flow = json.dumps(pattern["data_flow"], ensure_ascii=False) if pattern else None
    iics_components = json.dumps(pattern["iics_components"], ensure_ascii=False) if pattern else None
    pattern_notes = json.dumps(pattern["notes"], ensure_ascii=False) if pattern else None
    # 設計書用のデータフロー図を生成（パターンの汎用図ではなく具体的な処理フロー）
    mermaid_diagram = _generate_design_mermaid(
        source_type=interface.source_system_type,
        target_type=interface.target_system_type,
        source_object=source_object,
        target_object=target_object,
        task_type=task_type or "Mapping",
        processing_method=processing_method,
    )

    # パターンの推奨処理方式でオーバーライド（ヒアリング回答がなかった場合）
    if pattern and not processing_method_answer:
        processing_method = pattern["recommended_processing"]

    # 設計書レコード作成
    doc = DesignDocument(
        interface_id=interface_id,
        processing_method=processing_method,
        error_handling=error_handling,
        source_connection=json.dumps(source_connection, ensure_ascii=False),
        source_object=source_object,
        source_fields=json.dumps(source_fields, ensure_ascii=False),
        target_connection=json.dumps(target_connection, ensure_ascii=False),
        target_object=target_object,
        target_fields=json.dumps(target_fields, ensure_ascii=False),
        suggested_pattern=suggested_pattern,
        pattern_id=pattern_id,
        pattern_name=pattern_name,
        task_type=task_type,
        data_flow=data_flow,
        iics_components=iics_components,
        pattern_notes=pattern_notes,
        mermaid_diagram=mermaid_diagram,
    )
    db.add(doc)
    db.flush()

    # マッピング定義レコード作成
    for i, m in enumerate(field_mappings):
        mapping = FieldMapping(
            design_document_id=doc.id,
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
            notes=m["notes"],
        )
        db.add(mapping)

    # タスク設計・タスクフロー設計を自動生成
    generate_task_designs(db, doc, interface, source_object, target_object, processing_method)

    # インターフェースステータス更新
    interface.status = "designing"

    db.commit()
    db.refresh(doc)
    return doc
