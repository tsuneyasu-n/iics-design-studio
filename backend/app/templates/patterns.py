"""IDMC連携パターン定義

ソース×ターゲットのシステム種別の組み合わせで標準パターンを定義する。
各パターンには、推奨タスク種別・処理方式・データフロー・注意事項が含まれる。
"""

# -- 共通Mermaidテンプレート --
# subgraph ID["Label"] 形式で定義し、SRC→IICS→TGT の順で配置
# データフロー(実線) を先に記述し、制御フロー(点線 -.->) を後に記述
# スタイル: ノード個別色 + サブグラフ領域色


def _make_mermaid(source_icon: str, source_label: str, source_sub: str,
                  task_label: str, task_sub: str,
                  target_icon: str, target_label: str, target_sub: str) -> str:
    """標準3ノード+Taskflowのデータフロー図を生成"""
    return f"""graph LR
    subgraph SRC["ソース側"]
        A[{source_icon} {source_label}<br/>{source_sub}]
    end
    subgraph IICS["データ連携基盤（IICS / IDMC）"]
        B[⚙️ {task_label}<br/>{task_sub}]
        D[📋 Taskflow<br/>オーケストレーション]
    end
    subgraph TGT["ターゲット側"]
        C[{target_icon} {target_label}<br/>{target_sub}]
    end
    A -->|データ抽出| B
    B -->|データロード| C
    style A fill:#e3f2fd,stroke:#1565c0,stroke-width:2px,color:#333
    style B fill:#fff3e0,stroke:#ef6c00,stroke-width:2px,color:#333
    style C fill:#e8f5e9,stroke:#2e7d32,stroke-width:2px,color:#333
    style D fill:#f3e5f5,stroke:#7b1fa2,stroke-width:2px,color:#333
    style SRC fill:#e8f4fd,stroke:#1976d2,stroke-width:2px,color:#333
    style IICS fill:#fff8e1,stroke:#ff8f00,stroke-width:2px,color:#333
    style TGT fill:#e8f5e9,stroke:#388e3c,stroke-width:2px,color:#333"""


INTEGRATION_PATTERNS: dict[str, dict] = {
    # ===== パターン1: File → File =====
    "csv_to_csv": {
        "pattern_id": "PTN-01",
        "pattern_name": "ファイル to ファイル連携",
        "source_type": "csv",
        "target_type": "csv",
        "task_type": "Mapping",
        "description": "CSVファイルを読み込み、変換処理を行い、別のCSVファイルとして出力するパターン",
        "recommended_processing": "full_replace",
        "data_flow": [
            {"step": 1, "component": "Source", "detail": "ファイル読み込み（CSV/TSV）"},
            {"step": 2, "component": "Mapping", "detail": "データ変換・フィルタリング・項目マッピング"},
            {"step": 3, "component": "Target", "detail": "ファイル出力（CSV/TSV）"},
        ],
        "iics_components": ["Mapping Task", "File Connector (Source)", "File Connector (Target)"],
        "notes": [
            "文字コード変換が必要な場合はMapping内で処理",
            "ファイル名に日付を付与する場合はTaskflow内でパラメータ設定",
            "大量データの場合はパーティショニングを検討",
        ],
        "mermaid": _make_mermaid(
            "📁", "ソースファイル", "CSV/TSV",
            "Mapping Task", "変換・フィルタ",
            "📁", "ターゲットファイル", "CSV/TSV",
        ),
    },

    # ===== パターン2: Salesforce → File =====
    "salesforce_to_csv": {
        "pattern_id": "PTN-02",
        "pattern_name": "Salesforce to ファイル連携",
        "source_type": "salesforce",
        "target_type": "csv",
        "task_type": "Mapping",
        "description": "SalesforceオブジェクトからデータをエクスポートしCSVファイルとして出力するパターン",
        "recommended_processing": "full_replace",
        "data_flow": [
            {"step": 1, "component": "Source", "detail": "Salesforce SOQL実行・データ取得"},
            {"step": 2, "component": "Mapping", "detail": "項目マッピング・型変換・フィルタリング"},
            {"step": 3, "component": "Target", "detail": "CSVファイル出力"},
        ],
        "iics_components": ["Mapping Task", "Salesforce Connector (Source)", "File Connector (Target)"],
        "notes": [
            "SOQL WHERE句でデータ絞り込みを推奨",
            "Salesforce API制限に注意（日次API呼び出し上限）",
            "大量データの場合はBulk APIの使用を検討",
        ],
        "mermaid": _make_mermaid(
            "☁️", "Salesforce", "SOQL実行",
            "Mapping Task", "変換・マッピング",
            "📁", "CSVファイル", "出力",
        ),
    },

    # ===== パターン3: File → Salesforce =====
    "csv_to_salesforce": {
        "pattern_id": "PTN-03",
        "pattern_name": "ファイル to Salesforce連携",
        "source_type": "csv",
        "target_type": "salesforce",
        "task_type": "Mapping",
        "description": "CSVファイルからデータを読み込みSalesforceオブジェクトにロードするパターン",
        "recommended_processing": "differential",
        "data_flow": [
            {"step": 1, "component": "Source", "detail": "CSVファイル読み込み"},
            {"step": 2, "component": "Mapping", "detail": "項目マッピング・型変換・バリデーション"},
            {"step": 3, "component": "Target", "detail": "Salesforce Upsert/Insert"},
        ],
        "iics_components": ["Mapping Task", "File Connector (Source)", "Salesforce Connector (Target)"],
        "notes": [
            "Upsert時はExternal IDの設定が必要",
            "エラーレコードはセッションログで確認可能",
            "Bulk APIでの一括ロードを推奨（1万件以上）",
        ],
        "mermaid": _make_mermaid(
            "📁", "CSVファイル", "読み込み",
            "Mapping Task", "変換・検証",
            "☁️", "Salesforce", "Upsert/Insert",
        ),
    },

    # ===== パターン4: Salesforce → DB =====
    "salesforce_to_database": {
        "pattern_id": "PTN-04",
        "pattern_name": "Salesforce to DB連携",
        "source_type": "salesforce",
        "target_type": "database",
        "task_type": "Mapping",
        "description": "Salesforceオブジェクトのデータをリレーショナルデータベースに同期するパターン",
        "recommended_processing": "differential",
        "data_flow": [
            {"step": 1, "component": "Source", "detail": "Salesforce SOQL実行・データ取得"},
            {"step": 2, "component": "Mapping", "detail": "項目マッピング・型変換（SF型→DB型）"},
            {"step": 3, "component": "Target", "detail": "DB MERGE/UPSERT実行"},
        ],
        "iics_components": ["Mapping Task", "Salesforce Connector (Source)", "DB Connector (Target)"],
        "notes": [
            "Salesforce ID(18桁)の扱いに注意",
            "日時項目のタイムゾーン変換が必要な場合あり",
            "差分同期の場合はLastModifiedDateでフィルタリング",
            "トランザクション制御はDB側のコミット間隔で調整",
        ],
        "mermaid": _make_mermaid(
            "☁️", "Salesforce", "SOQL実行",
            "Mapping Task", "型変換・マッピング",
            "🗄️", "データベース", "MERGE/UPSERT",
        ),
    },

    # ===== パターン5: DB → Salesforce =====
    "database_to_salesforce": {
        "pattern_id": "PTN-05",
        "pattern_name": "DB to Salesforce連携",
        "source_type": "database",
        "target_type": "salesforce",
        "task_type": "Mapping",
        "description": "データベースのデータをSalesforceオブジェクトに同期するパターン",
        "recommended_processing": "differential",
        "data_flow": [
            {"step": 1, "component": "Source", "detail": "DB SQL実行・データ取得"},
            {"step": 2, "component": "Mapping", "detail": "項目マッピング・型変換（DB型→SF型）"},
            {"step": 3, "component": "Target", "detail": "Salesforce Upsert"},
        ],
        "iics_components": ["Mapping Task", "DB Connector (Source)", "Salesforce Connector (Target)"],
        "notes": [
            "ExternalId項目の事前設定が必要",
            "Salesforce項目の文字数制限に注意",
            "参照関係(Lookup)の解決にはRelationship設定が必要",
            "大量データはBulk API利用を推奨",
        ],
        "mermaid": _make_mermaid(
            "🗄️", "データベース", "SQL実行",
            "Mapping Task", "型変換・マッピング",
            "☁️", "Salesforce", "Upsert",
        ),
    },

    # ===== パターン6: DB → DB =====
    "database_to_database": {
        "pattern_id": "PTN-06",
        "pattern_name": "DB to DB連携",
        "source_type": "database",
        "target_type": "database",
        "task_type": "Mapping",
        "description": "データベース間でデータを同期・転送するパターン",
        "recommended_processing": "differential",
        "data_flow": [
            {"step": 1, "component": "Source", "detail": "ソースDB SQL実行・データ取得"},
            {"step": 2, "component": "Mapping", "detail": "項目マッピング・型変換・データ加工"},
            {"step": 3, "component": "Target", "detail": "ターゲットDB MERGE/INSERT実行"},
        ],
        "iics_components": ["Mapping Task", "DB Connector (Source)", "DB Connector (Target)"],
        "notes": [
            "異種DB間の型変換に注意（Oracle NUMBER → PostgreSQL NUMERIC等）",
            "大量データの場合はバッチサイズの調整が重要",
            "前処理SQL（TRUNCATE等）はPre-SQLで設定",
        ],
        "mermaid": _make_mermaid(
            "🗄️", "ソースDB", "SQL実行",
            "Mapping Task", "型変換・加工",
            "🗄️", "ターゲットDB", "MERGE/INSERT",
        ),
    },

    # ===== パターン7: DB → File =====
    "database_to_csv": {
        "pattern_id": "PTN-07",
        "pattern_name": "DB to ファイル連携",
        "source_type": "database",
        "target_type": "csv",
        "task_type": "Mapping",
        "description": "データベースのデータをCSVファイルとしてエクスポートするパターン",
        "recommended_processing": "full_replace",
        "data_flow": [
            {"step": 1, "component": "Source", "detail": "DB SQL実行・データ取得"},
            {"step": 2, "component": "Mapping", "detail": "項目マッピング・フォーマット変換"},
            {"step": 3, "component": "Target", "detail": "CSVファイル出力"},
        ],
        "iics_components": ["Mapping Task", "DB Connector (Source)", "File Connector (Target)"],
        "notes": [
            "日付・数値のフォーマット指定に注意",
            "NULL値の出力形式を事前に決定",
            "ファイル名に実行日時を含める場合はTaskflowパラメータを使用",
        ],
        "mermaid": _make_mermaid(
            "🗄️", "データベース", "SQL実行",
            "Mapping Task", "フォーマット変換",
            "📁", "CSVファイル", "出力",
        ),
    },

    # ===== パターン8: File → DB =====
    "csv_to_database": {
        "pattern_id": "PTN-08",
        "pattern_name": "ファイル to DB連携",
        "source_type": "csv",
        "target_type": "database",
        "task_type": "Mapping",
        "description": "CSVファイルからデータを読み込みデータベースにロードするパターン",
        "recommended_processing": "full_replace",
        "data_flow": [
            {"step": 1, "component": "Source", "detail": "CSVファイル読み込み・パース"},
            {"step": 2, "component": "Mapping", "detail": "項目マッピング・型変換・バリデーション"},
            {"step": 3, "component": "Target", "detail": "DB INSERT/MERGE実行"},
        ],
        "iics_components": ["Mapping Task", "File Connector (Source)", "DB Connector (Target)"],
        "notes": [
            "文字コード・区切り文字の設定を正確に",
            "ヘッダー行のスキップ設定を忘れずに",
            "洗替の場合はPre-SQLでTRUNCATEを実行",
        ],
        "mermaid": _make_mermaid(
            "📁", "CSVファイル", "読み込み",
            "Mapping Task", "型変換・検証",
            "🗄️", "データベース", "INSERT/MERGE",
        ),
    },

    # ===== パターン9: REST API → DB =====
    "rest_api_to_database": {
        "pattern_id": "PTN-09",
        "pattern_name": "REST API to DB連携",
        "source_type": "rest_api",
        "target_type": "database",
        "task_type": "Mapping",
        "description": "REST APIからデータを取得しデータベースにロードするパターン",
        "recommended_processing": "differential",
        "data_flow": [
            {"step": 1, "component": "Source", "detail": "REST API呼び出し・レスポンス取得"},
            {"step": 2, "component": "Mapping", "detail": "JSONパース・項目マッピング・型変換"},
            {"step": 3, "component": "Target", "detail": "DB MERGE/INSERT実行"},
        ],
        "iics_components": ["Mapping Task", "REST V2 Connector (Source)", "DB Connector (Target)"],
        "notes": [
            "ページネーション処理の設定が重要",
            "APIレート制限を考慮したスロットリング設定",
            "認証トークンの有効期限管理",
            "レスポンスJSONのネスト構造に注意",
        ],
        "mermaid": _make_mermaid(
            "🌐", "REST API", "HTTP GET/POST",
            "Mapping Task", "JSONパース・変換",
            "🗄️", "データベース", "MERGE/INSERT",
        ),
    },

    # ===== パターン10: REST API → File =====
    "rest_api_to_csv": {
        "pattern_id": "PTN-10",
        "pattern_name": "REST API to ファイル連携",
        "source_type": "rest_api",
        "target_type": "csv",
        "task_type": "Mapping",
        "description": "REST APIからデータを取得しCSVファイルとして出力するパターン",
        "recommended_processing": "full_replace",
        "data_flow": [
            {"step": 1, "component": "Source", "detail": "REST API呼び出し・レスポンス取得"},
            {"step": 2, "component": "Mapping", "detail": "JSONパース・フォーマット変換"},
            {"step": 3, "component": "Target", "detail": "CSVファイル出力"},
        ],
        "iics_components": ["Mapping Task", "REST V2 Connector (Source)", "File Connector (Target)"],
        "notes": [
            "ページネーション対応が必要",
            "APIレート制限の確認",
            "JSONのネスト構造をフラット化する変換が必要な場合あり",
        ],
        "mermaid": _make_mermaid(
            "🌐", "REST API", "HTTP GET/POST",
            "Mapping Task", "JSONパース・変換",
            "📁", "CSVファイル", "出力",
        ),
    },

    # ===== パターン11: Salesforce → Salesforce =====
    "salesforce_to_salesforce": {
        "pattern_id": "PTN-11",
        "pattern_name": "Salesforce to Salesforce連携",
        "source_type": "salesforce",
        "target_type": "salesforce",
        "task_type": "Synchronization",
        "description": "Salesforce組織間でデータを同期するパターン（本番→Sandbox、組織間連携等）",
        "recommended_processing": "differential",
        "data_flow": [
            {"step": 1, "component": "Source", "detail": "ソースSalesforce SOQL実行"},
            {"step": 2, "component": "Mapping", "detail": "項目マッピング・ID変換"},
            {"step": 3, "component": "Target", "detail": "ターゲットSalesforce Upsert"},
        ],
        "iics_components": ["Synchronization Task or Mapping Task", "Salesforce Connector (Source)", "Salesforce Connector (Target)"],
        "notes": [
            "レコードIDは組織間で異なるためExternalIdでの連携が必要",
            "参照関係の解決順序に注意（親→子の順で同期）",
            "Synchronization Taskを使えば双方向同期も可能",
        ],
        "mermaid": _make_mermaid(
            "☁️", "Salesforce", "ソース組織",
            "Sync/Mapping", "ID変換・マッピング",
            "☁️", "Salesforce", "ターゲット組織",
        ),
    },

    # ===== パターン12: REST API → Salesforce =====
    "rest_api_to_salesforce": {
        "pattern_id": "PTN-12",
        "pattern_name": "REST API to Salesforce連携",
        "source_type": "rest_api",
        "target_type": "salesforce",
        "task_type": "Mapping",
        "description": "外部REST APIからデータを取得しSalesforceにロードするパターン",
        "recommended_processing": "differential",
        "data_flow": [
            {"step": 1, "component": "Source", "detail": "REST API呼び出し・レスポンス取得"},
            {"step": 2, "component": "Mapping", "detail": "JSONパース・マッピング・バリデーション"},
            {"step": 3, "component": "Target", "detail": "Salesforce Upsert"},
        ],
        "iics_components": ["Mapping Task", "REST V2 Connector (Source)", "Salesforce Connector (Target)"],
        "notes": [
            "APIレスポンスのスキーマ定義をSwagger/OpenAPIから取得推奨",
            "ページネーション＋Bulk API対応が複雑になりやすい",
        ],
        "mermaid": _make_mermaid(
            "🌐", "REST API", "HTTP GET/POST",
            "Mapping Task", "JSONパース・変換",
            "☁️", "Salesforce", "Upsert",
        ),
    },
}


def get_pattern_key(source_type: str, target_type: str) -> str:
    """ソース×ターゲットの種別から連携パターンキーを生成する"""
    return f"{source_type}_to_{target_type}"


def get_pattern(source_type: str, target_type: str) -> dict | None:
    """ソース×ターゲットの種別から連携パターンを取得する"""
    key = get_pattern_key(source_type, target_type)
    return INTEGRATION_PATTERNS.get(key)


def get_all_patterns() -> list[dict]:
    """全連携パターンのサマリーリストを返す"""
    return [
        {
            "pattern_id": p["pattern_id"],
            "pattern_name": p["pattern_name"],
            "source_type": p["source_type"],
            "target_type": p["target_type"],
            "task_type": p["task_type"],
            "description": p["description"],
        }
        for p in INTEGRATION_PATTERNS.values()
    ]
