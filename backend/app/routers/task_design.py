import json

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.design_doc import DesignDocument
from app.models.interface import Interface
from app.models.task_design import TaskDesign, TaskflowDesign
from app.schemas.task_design import (
    TaskDesignCreate,
    TaskDesignUpdate,
    TaskDesignConfigUpdate,
    TaskDesignResponse,
    TaskflowDesignUpdate,
    TaskflowDesignResponse,
    TaskGenerateResponse,
)

router = APIRouter(prefix="/api/design", tags=["task_design"])


def _get_doc_or_404(db: Session, doc_id: str) -> DesignDocument:
    doc = db.get(DesignDocument, doc_id)
    if not doc:
        raise HTTPException(404, "設計書が見つかりません")
    return doc


# ========================
# Task Design CRUD
# ========================

@router.get("/{doc_id}/tasks", response_model=list[TaskDesignResponse])
def list_tasks(doc_id: str, db: Session = Depends(get_db)):
    _get_doc_or_404(db, doc_id)
    tasks = (
        db.query(TaskDesign)
        .filter(TaskDesign.design_document_id == doc_id)
        .order_by(TaskDesign.display_order)
        .all()
    )
    return tasks


@router.post("/{doc_id}/tasks", response_model=TaskDesignResponse, status_code=201)
def create_task(doc_id: str, data: TaskDesignCreate, db: Session = Depends(get_db)):
    _get_doc_or_404(db, doc_id)
    task = TaskDesign(
        design_document_id=doc_id,
        **data.model_dump(),
    )
    db.add(task)
    db.commit()
    db.refresh(task)
    return task


@router.put("/{doc_id}/tasks/{task_id}", response_model=TaskDesignResponse)
def update_task(doc_id: str, task_id: str, data: TaskDesignUpdate, db: Session = Depends(get_db)):
    _get_doc_or_404(db, doc_id)
    task = db.get(TaskDesign, task_id)
    if not task or task.design_document_id != doc_id:
        raise HTTPException(404, "タスク設計が見つかりません")
    update_data = data.model_dump(exclude_unset=True)
    for key, value in update_data.items():
        setattr(task, key, value)
    db.commit()
    db.refresh(task)
    return task


@router.delete("/{doc_id}/tasks/{task_id}")
def delete_task(doc_id: str, task_id: str, db: Session = Depends(get_db)):
    _get_doc_or_404(db, doc_id)
    task = db.get(TaskDesign, task_id)
    if not task or task.design_document_id != doc_id:
        raise HTTPException(404, "タスク設計が見つかりません")
    db.delete(task)
    db.commit()
    return {"status": "ok"}


@router.put("/{doc_id}/tasks/{task_id}/config", response_model=TaskDesignResponse)
def update_task_config(doc_id: str, task_id: str, data: TaskDesignConfigUpdate, db: Session = Depends(get_db)):
    _get_doc_or_404(db, doc_id)
    task = db.get(TaskDesign, task_id)
    if not task or task.design_document_id != doc_id:
        raise HTTPException(404, "タスク設計が見つかりません")
    task.config_json = data.config_json
    db.commit()
    db.refresh(task)
    return task


# ========================
# Taskflow Design CRUD
# ========================

@router.get("/{doc_id}/taskflow", response_model=TaskflowDesignResponse | None)
def get_taskflow(doc_id: str, db: Session = Depends(get_db)):
    _get_doc_or_404(db, doc_id)
    taskflow = (
        db.query(TaskflowDesign)
        .filter(TaskflowDesign.design_document_id == doc_id)
        .first()
    )
    if not taskflow:
        return None
    return taskflow


@router.put("/{doc_id}/taskflow", response_model=TaskflowDesignResponse)
def upsert_taskflow(doc_id: str, data: TaskflowDesignUpdate, db: Session = Depends(get_db)):
    _get_doc_or_404(db, doc_id)
    taskflow = (
        db.query(TaskflowDesign)
        .filter(TaskflowDesign.design_document_id == doc_id)
        .first()
    )
    if taskflow:
        update_data = data.model_dump(exclude_unset=True)
        for key, value in update_data.items():
            setattr(taskflow, key, value)
    else:
        taskflow = TaskflowDesign(
            design_document_id=doc_id,
            **data.model_dump(),
        )
        db.add(taskflow)
    db.commit()
    db.refresh(taskflow)
    return taskflow


# ========================
# Auto-generation
# ========================

def _get_default_config(task_type: str, source_type: str = "", target_type: str = "",
                         source_object: str = "", target_object: str = "",
                         processing_method: str = "") -> dict:
    """タスクタイプ＋ソース/ターゲット種別に応じた実践的config_jsonを返す"""
    if task_type == "mapping":
        return _get_mapping_config(source_type, target_type, source_object, target_object, processing_method)
    elif task_type == "synchronization":
        return {
            "sync_mode": "source_to_target",
            "cdc_mode": "polling",
            "polling_interval": 60,
            "conflict_resolution": "source_wins",
            "filter_condition": "",
        }
    elif task_type == "command":
        return {
            "command_type": "shell",
            "command_text": "",
            "working_directory": "",
            "success_codes": [0],
        }
    else:
        return {}


def _get_mapping_config(source_type: str, target_type: str,
                        source_object: str, target_object: str,
                        processing_method: str) -> dict:
    """ソース/ターゲット種別に応じた実践的なMappingタスク設定を生成"""
    src = (source_type or "").lower()
    tgt = (target_type or "").lower()
    src_obj = source_object or "source"
    tgt_obj = target_object or "target"

    transformations = []
    source_query = ""
    source_filter = ""
    target_pre_sql = ""
    target_post_sql = ""
    session_props = {
        "log_level": "Normal",
        "commit_interval": 10000,
        "lookup_cache": "Auto",
        "dtm_buffer_size": "Auto",
        "sort_order": "",
        "null_handling": "SET_DEFAULT",
    }

    # --- ソース種別に応じたクエリ/フィルタ ---
    if "salesforce" in src:
        source_query = f"SELECT Id, Name, CreatedDate, LastModifiedDate FROM {src_obj} WHERE IsDeleted = false"
        source_filter = "LastModifiedDate >= $$SysDate - 1"
    elif "database" in src or "db" in src or "jdbc" in src:
        source_query = f"SELECT * FROM {src_obj} WHERE updated_at >= '$$LastRunDate'"
        source_filter = "status = 'ACTIVE'"
    elif "csv" in src or "file" in src:
        source_filter = ""
    elif "rest" in src or "api" in src:
        source_query = f"GET /api/v1/{src_obj}?since={{{{$$LastRunDate}}}}"
        source_filter = "status=active"

    # --- Transformation Pipeline (種別の組み合わせで構築) ---
    order = 1

    # 1) Expression: 型変換・フォーマット変換（ほぼ全パターンで必要）
    #    フィールド単位の式定義（expression_fields）で生成
    if "salesforce" in src and ("database" in tgt or "db" in tgt):
        transformations.append({
            "order": order, "type": "Expression", "name": "exp_type_convert",
            "description": "Salesforce→DB型変換＆フォーマット",
            "logic": "",
            "expression_fields": [
                {"output_field": "created_at", "output_type": "date", "expression": "TO_DATE(CreatedDate, 'YYYY-MM-DD')", "input_fields": ["CreatedDate"], "is_passthrough": False},
                {"output_field": "phone", "output_type": "string", "expression": "IIF(ISNULL(Phone), '', LTRIM(RTRIM(Phone)))", "input_fields": ["Phone"], "is_passthrough": False},
                {"output_field": "amount", "output_type": "decimal", "expression": "TO_DECIMAL(Amount, 2)", "input_fields": ["Amount"], "is_passthrough": False},
                {"output_field": "Id", "output_type": "string", "expression": "", "is_passthrough": True},
                {"output_field": "Name", "output_type": "string", "expression": "", "is_passthrough": True},
                {"output_field": "Email", "output_type": "string", "expression": "LOWER(Email)", "input_fields": ["Email"], "is_passthrough": False},
            ]
        })
        order += 1
    elif ("database" in src or "db" in src) and "salesforce" in tgt:
        transformations.append({
            "order": order, "type": "Expression", "name": "exp_sf_format",
            "description": "DB→Salesforce形式変換",
            "logic": "",
            "expression_fields": [
                {"output_field": "CreatedDate__c", "output_type": "datetime", "expression": "TO_CHAR(created_at, 'YYYY-MM-DDTHH24:MI:SSZ')", "input_fields": ["created_at"], "is_passthrough": False},
                {"output_field": "Name", "output_type": "string", "expression": "CONCAT(last_name, ' ', first_name)", "input_fields": ["last_name", "first_name"], "is_passthrough": False},
                {"output_field": "Status__c", "output_type": "string", "expression": "IIF(is_active = 1, 'Active', 'Inactive')", "input_fields": ["is_active"], "is_passthrough": False},
                {"output_field": "id", "output_type": "string", "expression": "", "is_passthrough": True},
            ]
        })
        order += 1
    elif "csv" in src or "file" in src:
        transformations.append({
            "order": order, "type": "Expression", "name": "exp_data_cleanse",
            "description": "CSVデータクレンジング＆型変換",
            "logic": "",
            "expression_fields": [
                {"output_field": "name_clean", "output_type": "string", "expression": "LTRIM(RTRIM(name))", "input_fields": ["name"], "is_passthrough": False},
                {"output_field": "amount_num", "output_type": "integer", "expression": "TO_INTEGER(REPLACECHR(0, amount, ',', ''))", "input_fields": ["amount"], "is_passthrough": False},
                {"output_field": "email_normalized", "output_type": "string", "expression": "IIF(ISNULL(email), 'N/A', LOWER(email))", "input_fields": ["email"], "is_passthrough": False},
            ]
        })
        order += 1
    else:
        transformations.append({
            "order": order, "type": "Expression", "name": "exp_transform",
            "description": "データ変換・フォーマット統一",
            "logic": "",
            "expression_fields": []
        })
        order += 1

    # 2) Filter: 不正データ除外
    if "salesforce" in src or ("csv" in src or "file" in src):
        transformations.append({
            "order": order, "type": "Filter", "name": "fil_valid_records",
            "description": "不正・不要レコード除外",
            "logic": f"ISNULL(Id) = FALSE AND LTRIM(RTRIM(Name)) != ''\n-- テスト用レコードを除外\nName NOT LIKE 'TEST_%'"
        })
        order += 1

    # 3) Lookup: マスタ参照（DB→DBやSF→DBでよく使う）
    if ("database" in tgt or "db" in tgt) and processing_method in ("differential", ""):
        transformations.append({
            "order": order, "type": "Lookup", "name": "lkp_master",
            "description": "コードマスタ参照・名称変換",
            "logic": f"CONN: target_connection\nLOOKUP TABLE: m_code_master\nCONDITION: code_type = 'STATUS' AND code_value = :status_code\nRETURN: code_name → status_name, code_category → category"
        })
        order += 1
        session_props["lookup_cache"] = "Static"
    elif "salesforce" in tgt:
        transformations.append({
            "order": order, "type": "Lookup", "name": "lkp_sf_id",
            "description": "Salesforce既存レコードID参照",
            "logic": f"CONN: Salesforce_connection\nLOOKUP OBJECT: {tgt_obj}\nCONDITION: ExternalId__c = :external_id\nRETURN: Id → sf_record_id"
        })
        order += 1

    # 4) Router/Union: 複数ターゲットや条件分岐
    if processing_method == "differential" and ("database" in tgt or "db" in tgt):
        transformations.append({
            "order": order, "type": "Router", "name": "rtr_upsert_route",
            "description": "INSERT/UPDATE振り分け",
            "logic": "GROUP1 (INSERT): ISNULL(lkp_master.existing_id)\nGROUP2 (UPDATE): NOT ISNULL(lkp_master.existing_id)\nDEFAULT: GROUP1"
        })
        order += 1

    # --- ターゲット種別に応じたPre/Post SQL ---
    if "database" in tgt or "db" in tgt or "jdbc" in tgt:
        if processing_method == "full_replace":
            target_pre_sql = f"TRUNCATE TABLE {tgt_obj};\n-- バックアップテーブルへ退避\nINSERT INTO {tgt_obj}_bak SELECT * FROM {tgt_obj}_prev;\nTRUNCATE TABLE {tgt_obj}_prev;\nINSERT INTO {tgt_obj}_prev SELECT * FROM {tgt_obj};"
            target_post_sql = f"-- 統計情報更新\nEXEC sp_updatestats '{tgt_obj}';\n-- 処理件数ログ\nINSERT INTO t_batch_log (table_name, row_count, exec_time) SELECT '{tgt_obj}', COUNT(*), GETDATE() FROM {tgt_obj};"
        elif processing_method == "differential":
            target_pre_sql = f"-- 差分処理前のチェック\nSELECT COUNT(*) FROM {tgt_obj} WHERE updated_at >= DATEADD(day, -1, GETDATE());"
            target_post_sql = f"-- 更新タイムスタンプ反映\nUPDATE {tgt_obj} SET batch_updated_at = GETDATE() WHERE batch_updated_at IS NULL;\n-- インデックス再構築\nALTER INDEX ALL ON {tgt_obj} REBUILD;"
        else:
            target_pre_sql = ""
            target_post_sql = f"EXEC sp_updatestats '{tgt_obj}';"

    # --- セッションプロパティ調整 ---
    if "csv" in src or "file" in src:
        session_props["commit_interval"] = 50000  # ファイル系は大量バッチ
        session_props["dtm_buffer_size"] = "128MB"
    if processing_method == "full_replace":
        session_props["commit_interval"] = 100000  # 洗替は大きいコミット間隔
    if "salesforce" in src or "salesforce" in tgt:
        session_props["commit_interval"] = 200  # SF API制限考慮
        session_props["null_handling"] = "SET_NULL"

    return {
        "source_query": source_query,
        "source_filter": source_filter,
        "transformations": transformations,
        "session_properties": session_props,
        "target_pre_sql": target_pre_sql,
        "target_post_sql": target_post_sql,
        "error_threshold": 100,
        "error_log_type": "Flat File",
        "error_row_handling": "SKIP",
    }


def _determine_target_operation(processing_method: str | None) -> str:
    """処理方式からターゲット操作を推定"""
    mapping = {
        "full_replace": "INSERT",
        "differential": "UPSERT",
        "append": "INSERT",
    }
    return mapping.get(processing_method or "", "INSERT")


def generate_task_designs(db: Session, doc: DesignDocument, interface, source_object: str, target_object: str, processing_method: str | None) -> None:
    """設計書からタスク設計・タスクフロー設計を自動生成する"""
    task_type = (doc.task_type or "Mapping").lower()
    # task_type正規化
    type_map = {
        "mapping": "mapping",
        "synchronization": "synchronization",
        "mass ingestion": "mass_ingestion",
        "replication": "replication",
        "data transfer": "data_transfer",
        "cai": "cai",
        "data quality": "data_quality",
        "cdi elastic": "cdi_elastic",
        "command": "command",
    }
    normalized_type = type_map.get(task_type, "mapping")

    interface_name = interface.interface_id if interface else "UNKNOWN"
    src_short = (interface.source_system_type or "SRC")[:10].upper() if interface else "SRC"
    tgt_short = (interface.target_system_type or "TGT")[:10].upper() if interface else "TGT"

    # タスク名生成
    task_name = f"m_{interface_name}_{src_short}_{tgt_short}"
    config = _get_default_config(
        normalized_type,
        source_type=interface.source_system_type if interface else "",
        target_type=interface.target_system_type if interface else "",
        source_object=source_object,
        target_object=target_object,
        processing_method=processing_method or "",
    )
    target_operation = _determine_target_operation(processing_method)

    # ソース・ターゲット接続情報
    source_conn_json = json.loads(doc.source_connection) if doc.source_connection else {}
    target_conn_json = json.loads(doc.target_connection) if doc.target_connection else {}

    task = TaskDesign(
        design_document_id=doc.id,
        display_order=1,
        task_name=task_name,
        task_type=normalized_type,
        task_description=f"{source_object} -> {target_object} ({processing_method or 'full_replace'})",
        source_connection_name=source_conn_json.get("connection_name", ""),
        source_connection_type=interface.source_system_type if interface else None,
        source_object=source_object,
        target_connection_name=target_conn_json.get("connection_name", ""),
        target_connection_type=interface.target_system_type if interface else None,
        target_object=target_object,
        target_operation=target_operation,
        config_json=json.dumps(config, ensure_ascii=False),
    )
    db.add(task)
    db.flush()

    # --- 複雑シナリオ: Pre/Post Commandタスクも生成 ---
    pre_cmd_task = None
    post_cmd_task = None
    target_type = (interface.target_system_type or "").lower() if interface else ""

    if "database" in target_type or "db" in target_type:
        # Pre: DB接続テスト＆ロック取得
        pre_cmd_task = TaskDesign(
            design_document_id=doc.id,
            display_order=0,
            task_name=f"cmd_pre_{interface_name}",
            task_type="command",
            task_description="前処理: DB接続確認＆排他ロック取得",
            config_json=json.dumps({
                "command_type": "sql",
                "command_text": f"-- 排他制御\nEXEC sp_getapplock @Resource='{target_object}', @LockMode='Exclusive', @LockTimeout=30000;\n-- 前回実行結果チェック\nSELECT TOP 1 status FROM t_batch_log WHERE table_name = '{target_object}' ORDER BY exec_time DESC;",
                "working_directory": "",
                "success_codes": [0],
            }, ensure_ascii=False),
        )
        db.add(pre_cmd_task)
        db.flush()

        # Post: ログ記録＆通知
        post_cmd_task = TaskDesign(
            design_document_id=doc.id,
            display_order=2,
            task_name=f"cmd_post_{interface_name}",
            task_type="command",
            task_description="後処理: 処理結果ログ記録＆ロック解放",
            config_json=json.dumps({
                "command_type": "sql",
                "command_text": f"-- ロック解放\nEXEC sp_releaseapplock @Resource='{target_object}';\n-- 完了ログ\nINSERT INTO t_batch_log (table_name, status, exec_time) VALUES ('{target_object}', 'SUCCESS', GETDATE());",
                "working_directory": "",
                "success_codes": [0],
            }, ensure_ascii=False),
        )
        db.add(post_cmd_task)
        db.flush()

    # タスクフロー生成（Pre → Main → Post の3ステップ）
    taskflow_name = f"TF_{interface_name}"
    steps = []
    step_order = 1

    if pre_cmd_task:
        steps.append({
            "step_order": step_order,
            "step_type": "command",
            "task_design_id": pre_cmd_task.id,
            "task_name": pre_cmd_task.task_name,
            "on_success": "next",
            "on_failure": "abort",
        })
        step_order += 1

    steps.append({
        "step_order": step_order,
        "step_type": "task",
        "task_design_id": task.id,
        "task_name": task.task_name,
        "on_success": "next" if post_cmd_task else "end",
        "on_failure": "goto_post" if post_cmd_task else "abort",
    })
    step_order += 1

    if post_cmd_task:
        steps.append({
            "step_order": step_order,
            "step_type": "command",
            "task_design_id": post_cmd_task.id,
            "task_name": post_cmd_task.task_name,
            "on_success": "end",
            "on_failure": "notify_and_end",
        })

    error_handling = {
        "max_retries": 3,
        "retry_interval_seconds": 300,
        "on_task_failure": "skip_to_post" if post_cmd_task else "abort",
        "notification_on_failure": True,
    }
    notifications = {
        "on_success": {"email": "batch-team@example.com", "subject": f"[SUCCESS] {taskflow_name}"},
        "on_failure": {"email": "batch-team@example.com", "subject": f"[FAILURE] {taskflow_name}", "include_error_log": True},
    }
    parameters = [
        {"name": "$$LastRunDate", "type": "string", "default": "", "description": "前回実行日時（差分抽出用）"},
        {"name": "$$SysDate", "type": "date", "default": "SYSDATE", "description": "システム日付"},
        {"name": "$$BatchId", "type": "string", "default": "AUTO", "description": "バッチ実行ID"},
    ]

    taskflow = TaskflowDesign(
        design_document_id=doc.id,
        taskflow_name=taskflow_name,
        description=f"{interface_name} の実行フロー（{'前処理 → ' if pre_cmd_task else ''}メインタスク{'→ 後処理' if post_cmd_task else ''}）",
        execution_trigger="schedule",
        schedule_expression="0 2 * * *",
        steps_json=json.dumps(steps, ensure_ascii=False),
        error_handling_json=json.dumps(error_handling, ensure_ascii=False),
        notifications_json=json.dumps(notifications, ensure_ascii=False),
        parameters_json=json.dumps(parameters, ensure_ascii=False),
    )
    db.add(taskflow)


@router.post("/{doc_id}/tasks/generate", response_model=TaskGenerateResponse)
def generate_tasks(doc_id: str, db: Session = Depends(get_db)):
    """設計書の情報からタスク設計・タスクフロー設計を自動生成"""
    doc = _get_doc_or_404(db, doc_id)

    # 既存のタスク・タスクフローを削除
    db.query(TaskDesign).filter(TaskDesign.design_document_id == doc_id).delete()
    db.query(TaskflowDesign).filter(TaskflowDesign.design_document_id == doc_id).delete()

    interface = db.get(Interface, doc.interface_id)

    generate_task_designs(
        db=db,
        doc=doc,
        interface=interface,
        source_object=doc.source_object or "",
        target_object=doc.target_object or "",
        processing_method=doc.processing_method,
    )

    db.commit()
    db.refresh(doc)

    tasks = (
        db.query(TaskDesign)
        .filter(TaskDesign.design_document_id == doc_id)
        .order_by(TaskDesign.display_order)
        .all()
    )
    taskflow = (
        db.query(TaskflowDesign)
        .filter(TaskflowDesign.design_document_id == doc_id)
        .first()
    )

    return {"tasks": tasks, "taskflow": taskflow}
