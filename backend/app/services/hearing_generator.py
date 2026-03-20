import uuid

from sqlalchemy.orm import Session

from app.models.hearing import HearingForm, HearingQuestion
from app.templates import SYSTEM_TEMPLATES


def generate_hearing_form(
    db: Session,
    interface_id: str,
    source_system_type: str,
    target_system_type: str,
) -> HearingForm:
    """システム種別に応じたヒアリングフォームを自動生成する"""

    form = HearingForm(
        interface_id=interface_id,
        share_token=uuid.uuid4().hex,
    )
    db.add(form)
    db.flush()

    order = 1

    # ソース側の質問を生成
    source_questions = SYSTEM_TEMPLATES.get(source_system_type, [])
    for tmpl in source_questions:
        q = HearingQuestion(
            hearing_form_id=form.id,
            category=f"source_{tmpl['category']}",
            question_key=f"source_{tmpl['question_key']}",
            question_text=f"【ソース】{tmpl['question_text']}",
            question_type=tmpl["question_type"],
            options=tmpl.get("options"),
            is_required=tmpl.get("is_required", 1),
            display_order=order,
            help_text=tmpl.get("help_text"),
        )
        db.add(q)
        order += 1

    # ターゲット側の質問を生成
    target_questions = SYSTEM_TEMPLATES.get(target_system_type, [])
    for tmpl in target_questions:
        q = HearingQuestion(
            hearing_form_id=form.id,
            category=f"target_{tmpl['category']}",
            question_key=f"target_{tmpl['question_key']}",
            question_text=f"【ターゲット】{tmpl['question_text']}",
            question_type=tmpl["question_type"],
            options=tmpl.get("options"),
            is_required=tmpl.get("is_required", 1),
            display_order=order,
            help_text=tmpl.get("help_text"),
        )
        db.add(q)
        order += 1

    # 共通質問: 連携頻度・データ量・実行タイミング
    common_questions = [
        {
            "category": "operation",
            "question_key": "trigger_type",
            "question_text": "実行トリガーの方式を選択してください",
            "question_type": "select",
            "options": "スケジュール実行（定時）,ファイルトリガー（ファイル到着検知）,イベント駆動（API呼出等）,手動実行,リアルタイム（CDC等）",
            "is_required": 1,
            "help_text": "JP1やcronでの定時実行、フォルダ監視による自動実行、手動オンデマンド等を選択してください",
        },
        {
            "category": "operation",
            "question_key": "scheduler",
            "question_text": "スケジューラー / 起動方式を選択してください",
            "question_type": "select",
            "options": "IICSスケジュール,JP1/AJS,cron/タスクスケジューラ,シェルスクリプト（REST API経由）,Apache Airflow,その他",
            "is_required": 0,
            "help_text": "スケジュール実行やファイルトリガーの場合、どのツールで起動するか選択してください",
        },
        {
            "category": "operation",
            "question_key": "frequency",
            "question_text": "連携頻度を選択してください",
            "question_type": "select",
            "options": "リアルタイム,数分間隔,1時間毎,日次（1日1回）,日次（複数回）,週次,月次,随時（手動）",
            "is_required": 1,
            "help_text": "データ連携をどの頻度で実行するか選択してください",
        },
        {
            "category": "operation",
            "question_key": "data_volume",
            "question_text": "1回あたりのデータ量（概算）を選択してください",
            "question_type": "select",
            "options": "少量（～1,000件）,中量（1,000～10,000件）,大量（10,000～100,000件）,超大量（100,000件～）",
            "is_required": 1,
            "help_text": "データ量によりBulk API利用やパーティショニング等の設計判断が変わります",
        },
        {
            "category": "operation",
            "question_key": "execution_window",
            "question_text": "実行可能な時間帯を入力してください（例: 夜間バッチ 22:00-06:00）",
            "question_type": "text",
            "is_required": 0,
            "help_text": "業務影響を避けるために連携可能な時間帯があれば記載してください",
        },
        {
            "category": "operation",
            "question_key": "error_handling_policy",
            "question_text": "エラー発生時の運用ルールを入力してください",
            "question_type": "textarea",
            "is_required": 0,
            "help_text": "リトライ回数、アラート通知先、手動リカバリ手順等を記載してください",
        },
    ]
    for tmpl in common_questions:
        q = HearingQuestion(
            hearing_form_id=form.id,
            category=tmpl["category"],
            question_key=tmpl["question_key"],
            question_text=f"【共通】{tmpl['question_text']}",
            question_type=tmpl["question_type"],
            options=tmpl.get("options"),
            is_required=tmpl.get("is_required", 0),
            display_order=order,
            help_text=tmpl.get("help_text"),
        )
        db.add(q)
        order += 1

    db.commit()
    db.refresh(form)
    return form
