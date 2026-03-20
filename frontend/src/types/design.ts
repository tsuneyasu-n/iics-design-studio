export interface FieldMapping {
  id: string;
  display_order: number;
  source_field_name: string;
  source_field_type: string | null;
  source_field_length: string | null;
  source_field_precision: string | null;
  target_field_name: string;
  target_field_type: string | null;
  target_field_length: string | null;
  target_field_precision: string | null;
  transformation_logic: string | null;
  transformation_type: string | null;
  is_key_field: number;
  is_required: number;
  notes: string | null;
}

export interface DesignDocument {
  id: string;
  interface_id: string;
  version: number;
  processing_method: string | null;
  error_handling: string | null;
  notes: string | null;
  source_connection: string | null;
  source_object: string | null;
  source_fields: string | null;
  target_connection: string | null;
  target_object: string | null;
  target_fields: string | null;
  suggested_pattern: string | null;
  pattern_id: string | null;
  pattern_name: string | null;
  task_type: string | null;
  data_flow: string | null;
  iics_components: string | null;
  pattern_notes: string | null;
  mermaid_diagram: string | null;
  iics_detail: string | null;
  source_file_properties: string | null;
  target_file_properties: string | null;
  status: string | null;
  source_status: string | null;
  target_status: string | null;
  source_submitted_at: string | null;
  target_submitted_at: string | null;
  mappings: FieldMapping[];
  created_at: string;
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// タスク設計
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

export type IICSTaskType =
  | "mapping"
  | "synchronization"
  | "mass_ingestion"
  | "replication"
  | "data_transfer"
  | "cai"
  | "data_quality"
  | "cdi_elastic"
  | "command";

export const TASK_TYPE_LABELS: Record<IICSTaskType, string> = {
  mapping: "マッピングタスク",
  synchronization: "同期タスク",
  mass_ingestion: "一括取込タスク",
  replication: "レプリケーションタスク",
  data_transfer: "データ転送タスク",
  cai: "アプリケーション統合 (CAI)",
  data_quality: "データ品質タスク",
  cdi_elastic: "CDI-E (Elastic) タスク",
  command: "コマンドタスク",
};

export const TASK_TYPE_ICONS: Record<IICSTaskType, string> = {
  mapping: "⚙️",
  synchronization: "🔄",
  mass_ingestion: "📦",
  replication: "🔁",
  data_transfer: "📤",
  cai: "🔗",
  data_quality: "✅",
  cdi_elastic: "⚡",
  command: "🖥️",
};

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// マッピングタスク構成
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

/** Expression変換のポート（フィールド）単位の式定義 */
export interface ExpressionField {
  output_field: string;       // 出力ポート名
  output_type: string;        // 出力データ型 (string, integer, date, decimal, etc.)
  expression: string;         // IICS式（入力フィールドを参照）
  input_fields?: string[];    // 参照する入力フィールド名
  description?: string;       // 説明・備考
  is_passthrough?: boolean;   // パススルー（式なし、そのまま出力）
}

export interface MappingTransformation {
  order: number;
  type: string;
  name: string;
  description: string;
  logic: string;              // 非Expression型で使用（Filter条件、Lookup設定等）
  // Expression specific — フィールド単位の式定義
  expression_fields?: ExpressionField[];
  // Lookup specific
  lookup_object?: string;
  lookup_condition?: string;
  return_fields?: string[];
  // Joiner specific
  join_type?: string;
  join_condition?: string;
  // Router specific
  groups?: { name: string; condition: string }[];
  // Aggregator specific
  group_by?: string[];
  aggregations?: { field: string; function: string }[];
  // Update Strategy
  update_strategy?: string; // DD_INSERT, DD_UPDATE, DD_DELETE, DD_REJECT
}

/** タスクレベルパラメータ（$$パラメータ） */
export interface TaskParameter {
  name: string;         // e.g. "$$SourceFilter", "$$BatchDate"
  type: "string" | "date" | "number" | "boolean";
  default_value: string;
  description: string;
}

/** エラーハンドリング設定 */
export interface MappingErrorHandling {
  row_error_handling: "skip" | "error_table" | "abort";
  error_threshold_type: "count" | "percentage";
  error_threshold_value: number;
  error_log_destination: string;
  error_log_type: "flat_file" | "database" | "none";
}

/** 拡張セッションプロパティ */
export interface SessionProperties {
  // 基本
  log_level: string;
  commit_interval: number;
  lookup_cache: string;
  dtm_buffer_size: string;
  sort_order: string;
  null_handling: string;
  // 拡張
  recovery_strategy: "fail" | "resume" | "restart";
  high_precision: boolean;
  unicode_mode: boolean;
  bulk_mode: boolean;
  target_load_type: "Normal" | "Bulk";
  override_tracing: string;
}

/** 接続オーバーライド */
export interface ConnectionOverrides {
  source_connection_override: string;
  target_connection_override: string;
}

/** パフォーマンスチューニング設定 */
export interface PerformanceTuning {
  // パーティション
  partitioning_type: "none" | "pass_through" | "round_robin" | "key_range" | "hash";
  partition_count: number;
  partition_key?: string;
  // パイプライン
  pipeline_parallelism: number;      // 1〜64
  // プッシュダウン最適化
  pushdown_optimization: boolean;
  pushdown_type: "none" | "source" | "target" | "full";
  // メモリ・キャッシュ
  session_cache_size: number;         // MB
  index_cache_size: number;           // MB
  data_cache_size: number;            // MB
  // バッチ・バルク設定
  batch_size: number;                 // レコード数
  read_batch_size: number;
  write_batch_size: number;
  // ネットワーク最適化
  compression_enabled: boolean;
  encryption_type: "none" | "ssl" | "tls";
}

/** マップレット定義（再利用可能な変換コンポーネント） */
export interface MappletDefinition {
  mapplet_name: string;
  description: string;
  input_ports: { name: string; type: string }[];
  output_ports: { name: string; type: string }[];
  transformations: MappingTransformation[];
  reuse_scope: "local" | "shared";    // ローカル or 共有マップレット
  version: string;
}

/** データプレビュー設定 */
export interface DataPreview {
  sample_rows: number;                 // プレビュー行数 (10, 50, 100)
  source_sample_data: DataPreviewRow[];
  target_expected_data: DataPreviewRow[];
  preview_filter?: string;             // プレビュー用フィルタ条件
  data_profile?: DataProfile;          // データプロファイル結果
}

export interface DataPreviewRow {
  row_number: number;
  values: Record<string, string>;     // field_name → value
}

export interface DataProfile {
  total_rows?: number;
  fields: DataFieldProfile[];
}

export interface DataFieldProfile {
  field_name: string;
  null_count: number;
  null_percentage: number;
  distinct_count: number;
  min_value?: string;
  max_value?: string;
  avg_length?: number;
  sample_values: string[];
  data_pattern?: string;               // 正規表現パターン
}

export interface MappingTaskConfig {
  source_query: string;
  source_filter: string;
  transformations: MappingTransformation[];
  session_properties: SessionProperties;
  target_pre_sql: string;
  target_post_sql: string;
  // エラーハンドリング（後方互換: 旧フラット + 新構造化）
  error_threshold: number;
  error_log_type: string;
  error_row_handling: string;
  error_handling: MappingErrorHandling;
  // タスクレベルパラメータ
  parameters: TaskParameter[];
  // 接続オーバーライド
  connection_overrides: ConnectionOverrides;
  // パフォーマンスチューニング
  performance_tuning?: PerformanceTuning;
  // マップレット参照
  mapplets?: MappletDefinition[];
  // データプレビュー
  data_preview?: DataPreview;
}

/** コマンドタスク構成 */
export interface CommandTaskConfig {
  command_type?: string;
  command_text?: string;
  script_path?: string;
  script_args?: string;
  working_directory?: string;
  env_vars?: string;
  timeout_seconds?: number;
  success_codes?: string;
  description_detail?: string;
}

export interface TaskDesign {
  id: string;
  design_document_id: string;
  display_order: number;
  task_name: string;
  task_type: IICSTaskType;
  task_description: string;
  source_connection_name: string;
  source_connection_type: string;
  source_object: string;
  target_connection_name: string;
  target_connection_type: string;
  target_object: string;
  target_operation: string;
  config_json: string; // JSON string, parsed client-side by task_type
  status: string;
  created_at: string;
  updated_at: string;
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// Taskflow 設計
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

/** Taskflow ステップ種別（拡張） */
export type TaskflowStepType =
  | "task"
  | "command"
  | "decision"
  | "notification"
  | "wait"
  | "sub_taskflow"
  | "assignment"    // 変数代入
  | "fork"          // 並列分岐
  | "join"          // 並列合流
  | "loop"          // ループ
  | "rest_api";     // REST API呼出

/** Taskflow パラメータ */
export interface TaskflowParameter {
  name: string;
  type: "string" | "date" | "number" | "boolean";
  direction: "in" | "out" | "inout";
  default_value: string;
  description: string;
  bind_to?: string;   // 出力バインド先の変数名
}

/** 代入ステップの代入定義 */
export interface AssignmentEntry {
  variable: string;
  expression: string;
}

export interface TaskflowStep {
  step_order: number;
  step_type: TaskflowStepType;
  task_design_id?: string;
  task_name?: string;
  on_success?: string;
  on_failure?: string;
  retry_count?: number;
  retry_interval?: number;
  timeout_seconds?: number;

  // ─── 共通: 設計詳細 ───
  purpose?: string;
  prerequisites?: string;
  outputs?: string;
  description_detail?: string;

  // ─── command タスク ───
  command_text?: string;
  script_path?: string;
  script_args?: string;
  working_directory?: string;
  env_vars?: string;

  // ─── decision ───
  condition?: string;
  true_path?: string;
  false_path?: string;

  // ─── notification ───
  notification_email?: string;
  notification_message?: string;
  notification_subject?: string;
  notification_template?: string;

  // ─── task 実行 ───
  input_parameters?: string;
  output_parameters?: string;
  session_properties?: string;

  // ─── assignment（代入）───
  assignments?: AssignmentEntry[];

  // ─── fork/join（並列実行）───
  fork_paths?: string[][];    // 並列ブランチ（各ブランチ内のstep_id配列）
  join_type?: "all" | "any";  // 全分岐待ち or いずれか
  join_step_id?: string;      // 対応するJoinステップID

  // ─── loop（ループ）───
  loop_type?: "count" | "collection" | "while";
  loop_count_expression?: string;
  loop_collection_variable?: string;
  loop_iterator_variable?: string;
  loop_condition?: string;
  loop_body_steps?: string[];  // ループ内のstep_id配列

  // ─── rest_api ───
  rest_url?: string;
  rest_method?: "GET" | "POST" | "PUT" | "DELETE";
  rest_headers?: string;
  rest_body?: string;
  rest_auth_type?: "none" | "basic" | "oauth2" | "api_key";

  // ─── wait ───
  wait_duration?: number;
  wait_unit?: "seconds" | "minutes" | "hours";
  wait_condition?: string;
}

/** 高度なスケジュール設定 */
export interface AdvancedSchedule {
  schedule_type: "cron" | "calendar" | "event" | "file_trigger" | "realtime";
  cron_expression?: string;
  // カレンダーベース
  calendar_name?: string;              // ビジネスカレンダー名
  business_days_only: boolean;
  exclude_holidays: boolean;
  holiday_calendar?: string;           // 休日カレンダー名
  timezone: string;                    // e.g. "Asia/Tokyo"
  // 実行ウィンドウ
  time_window_start?: string;          // HH:mm
  time_window_end?: string;            // HH:mm
  // イベントトリガー
  event_source?: string;               // イベントソース
  event_condition?: string;            // トリガー条件
  // ファイルトリガー
  file_trigger_path?: string;
  file_trigger_pattern?: string;       // ファイル名パターン (*.csv)
  file_trigger_connection?: string;    // 監視接続名
  // 依存関係
  depends_on?: string[];               // 依存Taskflow名
  // リトライ
  max_concurrent_runs: number;
  retry_on_schedule_miss: boolean;
}

/** モニタリング・SLA設定 */
export interface MonitoringConfig {
  // SLA
  sla_enabled: boolean;
  sla_deadline: string;                // HH:mm 形式 (e.g. "09:00")
  sla_warning_minutes: number;         // 警告: SLA N分前
  sla_critical_minutes: number;        // クリティカル: SLA N分前
  // 実行時間監視
  expected_duration_minutes: number;
  duration_warning_threshold: number;  // 想定の何倍で警告 (e.g. 1.5)
  duration_critical_threshold: number; // 想定の何倍で異常 (e.g. 3.0)
  // データ品質監視
  row_count_check: boolean;
  expected_min_rows: number;
  expected_max_rows: number;
  zero_row_alert: boolean;
  // アラート通知
  alert_channels: AlertChannel[];
  // ダッシュボード
  dashboard_enabled: boolean;
  dashboard_metrics: string[];         // 表示するメトリクス
}

export interface AlertChannel {
  channel_type: "email" | "slack" | "teams" | "webhook" | "pagerduty";
  destination: string;                 // メールアドレス / WebhookURL / チャンネル名
  severity_filter: ("info" | "warning" | "critical" | "error")[];
  enabled: boolean;
}

export interface TaskflowDesign {
  id: string;
  design_document_id: string;
  taskflow_name: string;
  description: string;
  execution_trigger: string;
  schedule_expression: string;
  steps_json: string;
  parameters_json: string;
  error_handling_json: string;
  notifications_json: string;
  status: string;
  created_at: string;
  updated_at: string;
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// Taskflow ステップ種別定義
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

export const TASKFLOW_STEP_TYPE_META: Record<TaskflowStepType, {
  label: string;
  icon: string;
  color: string;
  description: string;
}> = {
  task:           { label: "タスク実行",        icon: "⚙️",  color: "blue",    description: "Mapping/Syncタスクを実行" },
  command:        { label: "コマンド",          icon: "🖥️",  color: "gray",    description: "シェルスクリプト/コマンドを実行" },
  decision:       { label: "条件分岐",          icon: "❓",   color: "amber",   description: "条件に基づいてフローを分岐" },
  notification:   { label: "通知",             icon: "📧",   color: "purple",  description: "メール通知を送信" },
  wait:           { label: "待機",             icon: "⏳",   color: "orange",  description: "指定時間/条件まで待機" },
  sub_taskflow:   { label: "サブTaskflow",     icon: "📂",   color: "teal",    description: "別のTaskflowを呼出" },
  assignment:     { label: "変数代入",          icon: "📝",   color: "teal",    description: "変数への値代入・式評価" },
  fork:           { label: "並列分岐(Fork)",    icon: "🔱",   color: "indigo",  description: "複数パスを同時実行" },
  join:           { label: "合流(Join)",        icon: "🔄",   color: "indigo",  description: "並列パスの合流待ち" },
  loop:           { label: "ループ",            icon: "🔁",   color: "cyan",    description: "繰り返し処理" },
  rest_api:       { label: "REST API",         icon: "🌐",   color: "emerald", description: "HTTP/REST APIを呼出" },
};

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// トランスフォーメーション種別
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

export const TRANSFORMATION_TYPES = [
  { value: "Expression", label: "式（Expression）", icon: "🔣", desc: "フィールドレベルの変換・計算" },
  { value: "Filter", label: "フィルタ（Filter）", icon: "🔍", desc: "行の絞り込み" },
  { value: "Lookup", label: "ルックアップ（Lookup）", icon: "🔎", desc: "マスタ参照・コード変換" },
  { value: "Joiner", label: "ジョイナ（Joiner）", icon: "🔗", desc: "複数ソースの結合" },
  { value: "Router", label: "ルーター（Router）", icon: "🔀", desc: "条件分岐で出力先を分ける" },
  { value: "UpdateStrategy", label: "更新ストラテジ", icon: "🔄", desc: "条件付きINSERT/UPDATE/DELETE判定" },
  { value: "Aggregator", label: "アグリゲータ（Aggregator）", icon: "📊", desc: "GROUP BY集計" },
  { value: "Sorter", label: "ソーター（Sorter）", icon: "📶", desc: "ソート処理" },
  { value: "Union", label: "ユニオン（Union）", icon: "➕", desc: "複数ストリームの結合" },
  { value: "Normalizer", label: "ノーマライザ（Normalizer）", icon: "📐", desc: "非正規化→正規化" },
  { value: "Sequence", label: "シーケンス（Sequence）", icon: "🔢", desc: "連番生成" },
  { value: "Deduplicate", label: "重複除（Deduplicate）", icon: "🚫", desc: "重複行の排除" },
  { value: "StructureParser", label: "構造パーサ", icon: "🏗️", desc: "JSON/XML等の解析" },
  { value: "HierarchyParser", label: "階層パーサ", icon: "🌲", desc: "階層データの解析" },
  { value: "HierarchyBuilder", label: "階層ビルダ", icon: "🏗️", desc: "階層データの構築" },
  { value: "WebService", label: "Webサービス", icon: "🌐", desc: "REST/SOAP呼出" },
  { value: "Java", label: "Java", icon: "☕", desc: "Javaトランスフォーメーション" },
  { value: "SQL", label: "SQL", icon: "🗃️", desc: "SQLトランスフォーメーション" },
  { value: "DataMasking", label: "データマスキング", icon: "🔒", desc: "機密データのマスキング" },
];

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// 連携パターン
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

export interface IntegrationPattern {
  pattern_id: string;
  pattern_name: string;
  source_type: string;
  target_type: string;
  task_type: string;
  description: string;
  recommended_processing: string;
  data_flow: { step: number; component: string; detail: string }[];
  iics_components: string[];
  notes: string[];
  mermaid: string;
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// デフォルト値
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

export const DEFAULT_SESSION_PROPERTIES: SessionProperties = {
  log_level: "Normal",
  commit_interval: 10000,
  lookup_cache: "Auto",
  dtm_buffer_size: "Auto",
  sort_order: "",
  null_handling: "SET_DEFAULT",
  recovery_strategy: "fail",
  high_precision: false,
  unicode_mode: false,
  bulk_mode: false,
  target_load_type: "Normal",
  override_tracing: "",
};

export const DEFAULT_ERROR_HANDLING: MappingErrorHandling = {
  row_error_handling: "skip",
  error_threshold_type: "count",
  error_threshold_value: 0,
  error_log_destination: "",
  error_log_type: "flat_file",
};

export const DEFAULT_CONNECTION_OVERRIDES: ConnectionOverrides = {
  source_connection_override: "",
  target_connection_override: "",
};

export const DEFAULT_PERFORMANCE_TUNING: PerformanceTuning = {
  partitioning_type: "none",
  partition_count: 1,
  pipeline_parallelism: 1,
  pushdown_optimization: false,
  pushdown_type: "none",
  session_cache_size: 200,
  index_cache_size: 200,
  data_cache_size: 200,
  batch_size: 10000,
  read_batch_size: 10000,
  write_batch_size: 10000,
  compression_enabled: false,
  encryption_type: "none",
};

export const DEFAULT_ADVANCED_SCHEDULE: AdvancedSchedule = {
  schedule_type: "cron",
  business_days_only: false,
  exclude_holidays: false,
  timezone: "Asia/Tokyo",
  max_concurrent_runs: 1,
  retry_on_schedule_miss: false,
};

export const DEFAULT_MONITORING_CONFIG: MonitoringConfig = {
  sla_enabled: false,
  sla_deadline: "09:00",
  sla_warning_minutes: 30,
  sla_critical_minutes: 10,
  expected_duration_minutes: 30,
  duration_warning_threshold: 1.5,
  duration_critical_threshold: 3.0,
  row_count_check: false,
  expected_min_rows: 0,
  expected_max_rows: 0,
  zero_row_alert: true,
  alert_channels: [],
  dashboard_enabled: false,
  dashboard_metrics: ["duration", "row_count", "error_count", "status"],
};

export const EMPTY_MAPPING_CONFIG: MappingTaskConfig = {
  source_query: "",
  source_filter: "",
  transformations: [],
  session_properties: { ...DEFAULT_SESSION_PROPERTIES },
  target_pre_sql: "",
  target_post_sql: "",
  error_threshold: 0,
  error_log_type: "Flat File",
  error_row_handling: "SKIP",
  error_handling: { ...DEFAULT_ERROR_HANDLING },
  parameters: [],
  connection_overrides: { ...DEFAULT_CONNECTION_OVERRIDES },
  performance_tuning: { ...DEFAULT_PERFORMANCE_TUNING },
  mapplets: [],
  data_preview: undefined,
};
