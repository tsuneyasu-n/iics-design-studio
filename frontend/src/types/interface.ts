export interface InterfaceData {
  id: string;
  interface_id: string;
  name: string;
  description: string | null;
  source_system_type: string;
  target_system_type: string;
  status: string;
  created_at: string;
  updated_at: string;
}

export interface InterfaceCreateData {
  interface_id: string;
  name: string;
  description?: string;
  source_system_type: string;
  target_system_type: string;
}

export const SYSTEM_TYPES = [
  { value: "salesforce", label: "Salesforce" },
  { value: "database", label: "リレーショナルDB" },
  { value: "csv", label: "CSV/ファイル" },
  { value: "rest_api", label: "REST API" },
] as const;

export const STATUS_LABELS: Record<string, string> = {
  draft: "下書き",
  hearing: "ヒアリング中",
  designing: "設計中",
  design_complete: "設計完了",
  implementing: "実装中",
  implemented: "実装完了",
  testing: "テスト中",
  completed: "完了",
};
