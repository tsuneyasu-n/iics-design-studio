import json
from io import BytesIO

from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter

from app.models.design_doc import DesignDocument
from app.models.interface import Interface


# スタイル定義
HEADER_FILL = PatternFill(start_color="1E3A5F", end_color="1E3A5F", fill_type="solid")
HEADER_FONT = Font(name="游ゴシック", bold=True, color="FFFFFF", size=10)
CELL_FONT = Font(name="游ゴシック", size=10)
TITLE_FONT = Font(name="游ゴシック", bold=True, size=14)
SUBTITLE_FONT = Font(name="游ゴシック", bold=True, size=12, color="1E3A5F")
LABEL_FONT = Font(name="游ゴシック", bold=True, size=10)
THIN_BORDER = Border(
    left=Side(style="thin"),
    right=Side(style="thin"),
    top=Side(style="thin"),
    bottom=Side(style="thin"),
)
LABEL_FILL = PatternFill(start_color="E8EEF4", end_color="E8EEF4", fill_type="solid")
SECTION_FILL = PatternFill(start_color="D4E6F1", end_color="D4E6F1", fill_type="solid")
SECTION_FONT = Font(name="游ゴシック", bold=True, size=11, color="1E3A5F")
TASK_HEADER_FILL = PatternFill(start_color="2E86C1", end_color="2E86C1", fill_type="solid")
TASK_HEADER_FONT = Font(name="游ゴシック", bold=True, color="FFFFFF", size=10)
TF_HEADER_FILL = PatternFill(start_color="7D3C98", end_color="7D3C98", fill_type="solid")
TF_HEADER_FONT = Font(name="游ゴシック", bold=True, color="FFFFFF", size=10)

PROCESSING_METHOD_LABELS = {
    "full_replace": "洗替（全件入替）",
    "differential": "差分更新",
    "append": "追記",
}

PATTERN_LABELS = {
    "simple_copy": "単純コピー",
    "type_conversion": "型変換あり",
    "aggregation": "集約処理",
    "conditional": "条件分岐あり",
}

TASK_TYPE_LABELS = {
    "mapping": "Mapping Task",
    "synchronization": "Synchronization Task",
    "mass_ingestion": "Mass Ingestion Task",
    "replication": "Replication Task",
    "data_transfer": "Data Transfer Task",
    "cai": "Application Integration (CAI)",
    "data_quality": "Data Quality Task",
    "cdi_elastic": "CDI-E (Elastic) Task",
    "command": "Command Task",
}


def set_header_row(ws, row: int, headers: list[str], fill=None, font=None):
    """ヘッダー行を設定する"""
    for col, header in enumerate(headers, 1):
        cell = ws.cell(row=row, column=col, value=header)
        cell.font = font or HEADER_FONT
        cell.fill = fill or HEADER_FILL
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        cell.border = THIN_BORDER


def set_data_cell(ws, row: int, col: int, value, wrap: bool = False):
    """データセルを設定する"""
    cell = ws.cell(row=row, column=col, value=value)
    cell.font = CELL_FONT
    cell.border = THIN_BORDER
    cell.alignment = Alignment(vertical="top", wrap_text=wrap)
    return cell


def set_label_cell(ws, row: int, col: int, value: str):
    """ラベルセルを設定する"""
    cell = ws.cell(row=row, column=col, value=value)
    cell.font = LABEL_FONT
    cell.fill = LABEL_FILL
    cell.border = THIN_BORDER
    cell.alignment = Alignment(vertical="center")
    return cell


def set_section_header(ws, row: int, value: str, cols: int = 4):
    """セクションヘッダーを設定する"""
    cell = ws.cell(row=row, column=1, value=value)
    cell.font = SECTION_FONT
    cell.fill = SECTION_FILL
    cell.border = THIN_BORDER
    cell.alignment = Alignment(vertical="center")
    for c in range(2, cols + 1):
        sc = ws.cell(row=row, column=c)
        sc.fill = SECTION_FILL
        sc.border = THIN_BORDER
    ws.merge_cells(start_row=row, start_column=1, end_row=row, end_column=cols)


def auto_column_width(ws, min_width: int = 12, max_width: int = 50):
    """列幅を自動調整する"""
    for col_cells in ws.columns:
        max_len = 0
        col_letter = get_column_letter(col_cells[0].column)
        for cell in col_cells:
            if cell.value:
                val = str(cell.value)
                # 改行がある場合は最長行で判定
                lines = val.split("\n")
                for line in lines:
                    length = sum(2 if ord(c) > 127 else 1 for c in line)
                    max_len = max(max_len, length)
        adjusted = min(max(max_len + 2, min_width), max_width)
        ws.column_dimensions[col_letter].width = adjusted


def _safe_json(json_str: str | None) -> dict | list:
    """JSONを安全にパースする"""
    if not json_str:
        return {}
    try:
        return json.loads(json_str)
    except (json.JSONDecodeError, TypeError):
        return {}


# ============================================================
# Sheet 1: 概要
# ============================================================
def create_overview_sheet(wb: Workbook, interface: Interface, doc: DesignDocument):
    """概要シートを作成する"""
    ws = wb.active
    ws.title = "概要"

    ws.cell(row=1, column=1, value="IICS 設計書").font = TITLE_FONT
    ws.merge_cells("A1:D1")

    info_rows = [
        ("インターフェースID", interface.interface_id),
        ("インターフェース名", interface.name),
        ("説明", interface.description or ""),
        ("", ""),
        ("ソースシステム種別", interface.source_system_type),
        ("ソースオブジェクト", doc.source_object or ""),
        ("ソース接続情報", _format_connection(doc.source_connection)),
        ("", ""),
        ("ターゲットシステム種別", interface.target_system_type),
        ("ターゲットオブジェクト", doc.target_object or ""),
        ("ターゲット接続情報", _format_connection(doc.target_connection)),
        ("", ""),
        ("処理方式", PROCESSING_METHOD_LABELS.get(doc.processing_method or "", doc.processing_method or "")),
        ("処理パターン", PATTERN_LABELS.get(doc.suggested_pattern or "", doc.suggested_pattern or "")),
        ("タスク種別", TASK_TYPE_LABELS.get(doc.task_type or "", doc.task_type or "")),
        ("エラー処理", _format_error_handling(doc.error_handling)),
        ("備考", doc.notes or ""),
    ]

    row = 3
    for label, value in info_rows:
        if label:
            set_label_cell(ws, row, 1, label)
            set_data_cell(ws, row, 2, value, wrap=True)
            ws.merge_cells(start_row=row, start_column=2, end_row=row, end_column=4)
        row += 1

    # タスク一覧サマリ
    if doc.tasks:
        row += 1
        set_section_header(ws, row, "タスク一覧")
        row += 1
        for col, h in enumerate(["No", "タスク名", "タスク種別", "説明"], 1):
            cell = ws.cell(row=row, column=col, value=h)
            cell.font = LABEL_FONT
            cell.fill = LABEL_FILL
            cell.border = THIN_BORDER
        row += 1
        for i, task in enumerate(doc.tasks, 1):
            set_data_cell(ws, row, 1, i)
            set_data_cell(ws, row, 2, task.task_name)
            set_data_cell(ws, row, 3, TASK_TYPE_LABELS.get(task.task_type, task.task_type))
            set_data_cell(ws, row, 4, task.task_description or "", wrap=True)
            row += 1

    # Taskflow サマリ
    if doc.taskflow:
        row += 1
        set_section_header(ws, row, "Taskflow")
        row += 1
        tf_info = [
            ("Taskflow名", doc.taskflow.taskflow_name),
            ("説明", doc.taskflow.description or ""),
            ("実行トリガー", doc.taskflow.execution_trigger or ""),
            ("スケジュール", doc.taskflow.schedule_expression or ""),
        ]
        for label, value in tf_info:
            set_label_cell(ws, row, 1, label)
            set_data_cell(ws, row, 2, value, wrap=True)
            ws.merge_cells(start_row=row, start_column=2, end_row=row, end_column=4)
            row += 1

    ws.column_dimensions["A"].width = 25
    ws.column_dimensions["B"].width = 50


# ============================================================
# Sheet 2: マッピング定義
# ============================================================
def create_mapping_sheet(wb: Workbook, doc: DesignDocument):
    """マッピング定義シートを作成する"""
    ws = wb.create_sheet("マッピング定義")

    headers = [
        "No", "ソースフィールド名", "ソース型", "桁数", "精度",
        "ターゲットフィールド名", "ターゲット型", "桁数", "精度",
        "変換種別", "変換ロジック", "キー", "必須", "備考",
    ]
    set_header_row(ws, 1, headers)

    for i, m in enumerate(doc.mappings, 1):
        row = i + 1
        set_data_cell(ws, row, 1, i)
        set_data_cell(ws, row, 2, m.source_field_name)
        set_data_cell(ws, row, 3, m.source_field_type or "")
        set_data_cell(ws, row, 4, m.source_field_length or "")
        set_data_cell(ws, row, 5, m.source_field_precision or "")
        set_data_cell(ws, row, 6, m.target_field_name)
        set_data_cell(ws, row, 7, m.target_field_type or "")
        set_data_cell(ws, row, 8, m.target_field_length or "")
        set_data_cell(ws, row, 9, m.target_field_precision or "")
        set_data_cell(ws, row, 10, m.transformation_type or "")
        set_data_cell(ws, row, 11, m.transformation_logic or "", wrap=True)
        set_data_cell(ws, row, 12, "○" if m.is_key_field else "")
        set_data_cell(ws, row, 13, "○" if m.is_required else "")
        set_data_cell(ws, row, 14, m.notes or "", wrap=True)

    auto_column_width(ws)


# ============================================================
# Sheet 3: タスク設計
# ============================================================
def create_task_design_sheet(wb: Workbook, doc: DesignDocument):
    """タスク設計シートを作成する（タスクごとの詳細設定）"""
    if not doc.tasks:
        return

    ws = wb.create_sheet("タスク設計")
    row = 1

    for task_idx, task in enumerate(doc.tasks, 1):
        # --- タスクヘッダー ---
        task_label = f"Task {task_idx}: {task.task_name}"
        cell = ws.cell(row=row, column=1, value=task_label)
        cell.font = SUBTITLE_FONT
        ws.merge_cells(start_row=row, start_column=1, end_row=row, end_column=6)
        row += 1

        # 基本情報
        set_section_header(ws, row, "基本情報", 6)
        row += 1
        basic_info = [
            ("タスク名", task.task_name),
            ("タスク種別", TASK_TYPE_LABELS.get(task.task_type, task.task_type)),
            ("説明", task.task_description or ""),
        ]
        for label, value in basic_info:
            set_label_cell(ws, row, 1, label)
            set_data_cell(ws, row, 2, value, wrap=True)
            ws.merge_cells(start_row=row, start_column=2, end_row=row, end_column=6)
            row += 1

        # Source接続
        set_section_header(ws, row, "Source 接続設定", 6)
        row += 1
        src_info = [
            ("接続名", task.source_connection_name or ""),
            ("接続タイプ", task.source_connection_type or ""),
            ("ソースオブジェクト", task.source_object or ""),
        ]
        for label, value in src_info:
            set_label_cell(ws, row, 1, label)
            set_data_cell(ws, row, 2, value)
            ws.merge_cells(start_row=row, start_column=2, end_row=row, end_column=6)
            row += 1

        # Target接続
        set_section_header(ws, row, "Target 接続設定", 6)
        row += 1
        tgt_info = [
            ("接続名", task.target_connection_name or ""),
            ("接続タイプ", task.target_connection_type or ""),
            ("ターゲットオブジェクト", task.target_object or ""),
            ("書込操作", task.target_operation or ""),
        ]
        for label, value in tgt_info:
            set_label_cell(ws, row, 1, label)
            set_data_cell(ws, row, 2, value)
            ws.merge_cells(start_row=row, start_column=2, end_row=row, end_column=6)
            row += 1

        # config_json の詳細（Mapping Task）
        config = _safe_json(task.config_json)
        if config:
            # Source Query / Filter
            if config.get("source_query") or config.get("source_filter"):
                set_section_header(ws, row, "抽出条件", 6)
                row += 1
                if config.get("source_query"):
                    set_label_cell(ws, row, 1, "Source Query")
                    set_data_cell(ws, row, 2, config["source_query"], wrap=True)
                    ws.merge_cells(start_row=row, start_column=2, end_row=row, end_column=6)
                    row += 1
                if config.get("source_filter"):
                    set_label_cell(ws, row, 1, "Source Filter")
                    set_data_cell(ws, row, 2, config["source_filter"], wrap=True)
                    ws.merge_cells(start_row=row, start_column=2, end_row=row, end_column=6)
                    row += 1

            # トランスフォーメーション パイプライン
            transformations = config.get("transformations", [])
            if transformations:
                set_section_header(ws, row, f"トランスフォーメーション パイプライン（{len(transformations)}個）", 6)
                row += 1
                tx_headers = ["No", "種別", "名前", "説明", "ロジック/条件", "詳細設定"]
                set_header_row(ws, row, tx_headers, fill=TASK_HEADER_FILL, font=TASK_HEADER_FONT)
                row += 1
                for ti, tx in enumerate(transformations, 1):
                    set_data_cell(ws, row, 1, ti)
                    set_data_cell(ws, row, 2, tx.get("type", ""))
                    set_data_cell(ws, row, 3, tx.get("name", ""))
                    set_data_cell(ws, row, 4, tx.get("description", ""), wrap=True)
                    set_data_cell(ws, row, 5, tx.get("logic", ""), wrap=True)

                    # 種別ごとの詳細
                    details = []
                    if tx.get("type") == "Lookup":
                        if tx.get("lookup_object"):
                            details.append(f"Lookup Object: {tx['lookup_object']}")
                        if tx.get("lookup_condition"):
                            details.append(f"Condition: {tx['lookup_condition']}")
                        if tx.get("return_fields"):
                            details.append(f"Return: {', '.join(tx['return_fields'])}")
                    elif tx.get("type") == "Joiner":
                        if tx.get("join_type"):
                            details.append(f"Join Type: {tx['join_type']}")
                        if tx.get("join_condition"):
                            details.append(f"Condition: {tx['join_condition']}")
                    elif tx.get("type") == "Router":
                        groups = tx.get("groups", [])
                        for g in groups:
                            details.append(f"Group [{g.get('name', '')}]: {g.get('condition', '')}")
                    elif tx.get("type") == "Aggregator":
                        if tx.get("group_by"):
                            details.append(f"Group By: {', '.join(tx['group_by'])}")
                        for agg in tx.get("aggregations", []):
                            details.append(f"{agg.get('function', '')}({agg.get('field', '')})")
                    elif tx.get("type") == "Filter":
                        if tx.get("logic"):
                            details.append(f"Filter: {tx['logic']}")

                    set_data_cell(ws, row, 6, "\n".join(details) if details else "", wrap=True)
                    row += 1

            # Session Properties
            sp = config.get("session_properties", {})
            if sp:
                set_section_header(ws, row, "Session Properties", 6)
                row += 1
                sp_items = [
                    ("Log Level", sp.get("log_level", "")),
                    ("Commit Interval", str(sp.get("commit_interval", ""))),
                    ("Lookup Cache", sp.get("lookup_cache", "")),
                    ("DTM Buffer Size", sp.get("dtm_buffer_size", "")),
                    ("Sort Order", sp.get("sort_order", "")),
                    ("NULL Handling", sp.get("null_handling", "")),
                ]
                for label, value in sp_items:
                    if value:
                        set_label_cell(ws, row, 1, label)
                        set_data_cell(ws, row, 2, value)
                        ws.merge_cells(start_row=row, start_column=2, end_row=row, end_column=6)
                        row += 1

            # Target Pre/Post SQL
            if config.get("target_pre_sql") or config.get("target_post_sql"):
                set_section_header(ws, row, "Target SQL", 6)
                row += 1
                if config.get("target_pre_sql"):
                    set_label_cell(ws, row, 1, "Pre-SQL")
                    set_data_cell(ws, row, 2, config["target_pre_sql"], wrap=True)
                    ws.merge_cells(start_row=row, start_column=2, end_row=row, end_column=6)
                    row += 1
                if config.get("target_post_sql"):
                    set_label_cell(ws, row, 1, "Post-SQL")
                    set_data_cell(ws, row, 2, config["target_post_sql"], wrap=True)
                    ws.merge_cells(start_row=row, start_column=2, end_row=row, end_column=6)
                    row += 1

            # エラー処理
            if config.get("error_threshold") is not None or config.get("error_log_type") or config.get("error_row_handling"):
                set_section_header(ws, row, "エラー処理設定", 6)
                row += 1
                err_items = [
                    ("エラー閾値", str(config.get("error_threshold", ""))),
                    ("エラーログ形式", config.get("error_log_type", "")),
                    ("エラー行処理", config.get("error_row_handling", "")),
                ]
                for label, value in err_items:
                    if value:
                        set_label_cell(ws, row, 1, label)
                        set_data_cell(ws, row, 2, value)
                        ws.merge_cells(start_row=row, start_column=2, end_row=row, end_column=6)
                        row += 1

        # タスク間のスペース
        row += 2

    ws.column_dimensions["A"].width = 22
    ws.column_dimensions["B"].width = 20
    ws.column_dimensions["C"].width = 20
    ws.column_dimensions["D"].width = 30
    ws.column_dimensions["E"].width = 40
    ws.column_dimensions["F"].width = 40


# ============================================================
# Sheet 4: Taskflow設計
# ============================================================
def create_taskflow_sheet(wb: Workbook, doc: DesignDocument):
    """Taskflow設計シートを作成する"""
    if not doc.taskflow:
        return

    ws = wb.create_sheet("Taskflow設計")
    tf = doc.taskflow
    row = 1

    # タイトル
    cell = ws.cell(row=row, column=1, value=f"Taskflow: {tf.taskflow_name}")
    cell.font = SUBTITLE_FONT
    ws.merge_cells(start_row=row, start_column=1, end_row=row, end_column=6)
    row += 2

    # 基本設定
    set_section_header(ws, row, "基本設定", 6)
    row += 1
    tf_info = [
        ("Taskflow名", tf.taskflow_name),
        ("説明", tf.description or ""),
        ("実行トリガー", tf.execution_trigger or ""),
        ("スケジュール", tf.schedule_expression or ""),
    ]
    for label, value in tf_info:
        set_label_cell(ws, row, 1, label)
        set_data_cell(ws, row, 2, value, wrap=True)
        ws.merge_cells(start_row=row, start_column=2, end_row=row, end_column=6)
        row += 1

    # 実行ステップ
    steps = _safe_json(tf.steps_json)
    if isinstance(steps, list) and steps:
        row += 1
        set_section_header(ws, row, f"実行ステップ（{len(steps)}ステップ）", 6)
        row += 1
        step_headers = ["Step", "ステップ種別", "タスク名/コマンド", "成功時", "失敗時", "詳細設定"]
        set_header_row(ws, row, step_headers, fill=TF_HEADER_FILL, font=TF_HEADER_FONT)
        row += 1
        for step in steps:
            set_data_cell(ws, row, 1, step.get("step_order", ""))
            set_data_cell(ws, row, 2, step.get("step_type", ""))

            # タスク名 or コマンド or 条件
            step_type = step.get("step_type", "")
            if step_type == "task":
                set_data_cell(ws, row, 3, step.get("task_name", ""))
            elif step_type == "command":
                set_data_cell(ws, row, 3, step.get("command_text", ""), wrap=True)
            elif step_type == "decision":
                set_data_cell(ws, row, 3, f"IF: {step.get('condition', '')}", wrap=True)
            elif step_type == "notification":
                set_data_cell(ws, row, 3, f"通知: {step.get('notification_email', '')}", wrap=True)
            else:
                set_data_cell(ws, row, 3, "")

            set_data_cell(ws, row, 4, step.get("on_success", ""))
            set_data_cell(ws, row, 5, step.get("on_failure", ""))

            # 詳細
            details = []
            if step.get("retry_count"):
                details.append(f"リトライ: {step['retry_count']}回")
            if step.get("retry_interval"):
                details.append(f"間隔: {step['retry_interval']}秒")
            if step.get("timeout_seconds"):
                details.append(f"タイムアウト: {step['timeout_seconds']}秒")
            if step_type == "decision":
                if step.get("true_path"):
                    details.append(f"True→ {step['true_path']}")
                if step.get("false_path"):
                    details.append(f"False→ {step['false_path']}")
            set_data_cell(ws, row, 6, "\n".join(details) if details else "", wrap=True)
            row += 1

    # エラーハンドリング
    eh = _safe_json(tf.error_handling_json)
    if eh:
        row += 1
        set_section_header(ws, row, "エラーハンドリング", 6)
        row += 1
        eh_items = [
            ("リトライ回数", str(eh.get("retry_count", ""))),
            ("リトライ間隔（秒）", str(eh.get("retry_interval", ""))),
            ("タイムアウト（秒）", str(eh.get("timeout_seconds", ""))),
        ]
        for label, value in eh_items:
            if value:
                set_label_cell(ws, row, 1, label)
                set_data_cell(ws, row, 2, value)
                ws.merge_cells(start_row=row, start_column=2, end_row=row, end_column=6)
                row += 1

    # 通知設定
    notif = _safe_json(tf.notifications_json)
    if notif:
        row += 1
        set_section_header(ws, row, "通知設定", 6)
        row += 1
        notif_items = [
            ("通知方式", notif.get("method", "")),
            ("通知先", notif.get("email", "")),
        ]
        for label, value in notif_items:
            if value:
                set_label_cell(ws, row, 1, label)
                set_data_cell(ws, row, 2, value)
                ws.merge_cells(start_row=row, start_column=2, end_row=row, end_column=6)
                row += 1

    # パラメータ
    params = _safe_json(tf.parameters_json)
    if isinstance(params, list) and params:
        row += 1
        set_section_header(ws, row, "パラメータ", 6)
        row += 1
        param_headers = ["パラメータ名", "データ型", "デフォルト値", "説明", "", ""]
        set_header_row(ws, row, param_headers, fill=TF_HEADER_FILL, font=TF_HEADER_FONT)
        row += 1
        for p in params:
            set_data_cell(ws, row, 1, p.get("name", ""))
            set_data_cell(ws, row, 2, p.get("type", ""))
            set_data_cell(ws, row, 3, p.get("default", ""))
            set_data_cell(ws, row, 4, p.get("description", ""), wrap=True)
            row += 1

    ws.column_dimensions["A"].width = 20
    ws.column_dimensions["B"].width = 20
    ws.column_dimensions["C"].width = 35
    ws.column_dimensions["D"].width = 20
    ws.column_dimensions["E"].width = 20
    ws.column_dimensions["F"].width = 40


# ============================================================
# Sheet 5-6: フィールド一覧
# ============================================================
def create_fields_sheet(wb: Workbook, title: str, fields_json: str | None):
    """フィールド一覧シートを作成する"""
    ws = wb.create_sheet(title)

    headers = ["No", "フィールド名", "データ型", "桁数", "NULL可否", "説明"]
    set_header_row(ws, 1, headers)

    fields = json.loads(fields_json) if fields_json else []
    for i, f in enumerate(fields, 1):
        row = i + 1
        set_data_cell(ws, row, 1, i)
        set_data_cell(ws, row, 2, f.get("name", ""))
        set_data_cell(ws, row, 3, f.get("type", ""))
        set_data_cell(ws, row, 4, f.get("length", ""))
        set_data_cell(ws, row, 5, f.get("nullable", ""))
        set_data_cell(ws, row, 6, f.get("description", ""))

    auto_column_width(ws)


# ============================================================
# ユーティリティ
# ============================================================
def _format_connection(conn_json: str | None) -> str:
    if not conn_json:
        return ""
    try:
        conn = json.loads(conn_json)
        return "\n".join(f"{k}: {v}" for k, v in conn.items())
    except (json.JSONDecodeError, TypeError):
        return str(conn_json)


def _format_error_handling(eh_json: str | None) -> str:
    if not eh_json:
        return ""
    try:
        eh = json.loads(eh_json)
        parts = []
        if eh.get("policy"):
            parts.append(f"方針: {eh['policy']}")
        if eh.get("notification"):
            parts.append(f"通知: {eh['notification']}")
        return " / ".join(parts)
    except (json.JSONDecodeError, TypeError):
        return str(eh_json)


# ============================================================
# メインエクスポート
# ============================================================
def export_design_document(interface: Interface, doc: DesignDocument) -> BytesIO:
    """設計書をExcelファイルとしてエクスポートする

    シート構成:
    1. 概要 — IF基本情報、タスク一覧、Taskflowサマリ
    2. マッピング定義 — フィールドマッピング（型・桁・精度含む）
    3. タスク設計 — タスクごとの接続・トランスフォーメーション・Session Properties
    4. Taskflow設計 — 実行ステップ・エラーハンドリング・通知・パラメータ
    5. ソースフィールド一覧
    6. ターゲットフィールド一覧
    """
    wb = Workbook()

    create_overview_sheet(wb, interface, doc)
    create_mapping_sheet(wb, doc)
    create_task_design_sheet(wb, doc)
    create_taskflow_sheet(wb, doc)
    create_fields_sheet(wb, "ソースフィールド一覧", doc.source_fields)
    create_fields_sheet(wb, "ターゲットフィールド一覧", doc.target_fields)

    output = BytesIO()
    wb.save(output)
    output.seek(0)
    return output
