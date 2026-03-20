"use client";

import { useState, useRef, useEffect } from "react";

export interface TypeOption {
  value: string;
  label: string;
  icon?: string;
}

/** デフォルトのソース/ターゲット種別（自由追加可能） */
export const DEFAULT_TYPE_OPTIONS: TypeOption[] = [
  { value: "csv", label: "ファイル（CSV）", icon: "📁" },
  { value: "salesforce", label: "Salesforce", icon: "☁️" },
  { value: "database", label: "データベース", icon: "🗄️" },
  { value: "rest_api", label: "REST API", icon: "🌐" },
  { value: "s4hana", label: "SAP S/4HANA", icon: "🏢" },
  { value: "kafka", label: "Kafka / MQ", icon: "📨" },
  { value: "snowflake", label: "Snowflake", icon: "❄️" },
  { value: "bigquery", label: "BigQuery", icon: "📊" },
  { value: "azure_blob", label: "Azure Blob / ADLS", icon: "☁️" },
  { value: "s3", label: "Amazon S3", icon: "🪣" },
  { value: "oracle", label: "Oracle DB", icon: "🗄️" },
  { value: "sql_server", label: "SQL Server", icon: "🗄️" },
  { value: "redshift", label: "Amazon Redshift", icon: "📊" },
];

/** value → ラベルのマッピング（typeLabel互換） */
export const typeLabelMap: Record<string, string> = Object.fromEntries(
  DEFAULT_TYPE_OPTIONS.map((o) => [o.value, `${o.icon || ""} ${o.label}`.trim()])
);

/** value → カラーのマッピング */
export const typeColorMap: Record<string, string> = {
  csv: "bg-blue-100 text-blue-800",
  salesforce: "bg-purple-100 text-purple-800",
  database: "bg-green-100 text-green-800",
  rest_api: "bg-orange-100 text-orange-800",
  s4hana: "bg-indigo-100 text-indigo-800",
  kafka: "bg-pink-100 text-pink-800",
  snowflake: "bg-cyan-100 text-cyan-800",
  bigquery: "bg-teal-100 text-teal-800",
  azure_blob: "bg-sky-100 text-sky-800",
  s3: "bg-amber-100 text-amber-800",
  oracle: "bg-red-100 text-red-800",
  sql_server: "bg-emerald-100 text-emerald-800",
  redshift: "bg-rose-100 text-rose-800",
};

interface TypeComboBoxProps {
  value: string;
  onChange: (value: string) => void;
  label?: string;
  placeholder?: string;
}

export default function TypeComboBox({ value, onChange, label, placeholder }: TypeComboBoxProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [customMode, setCustomMode] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // 現在の値のラベルを取得
  const currentOption = DEFAULT_TYPE_OPTIONS.find((o) => o.value === value);
  const displayText = currentOption ? `${currentOption.icon || ""} ${currentOption.label}` : value || "";

  // フィルタリングされた候補
  const filtered = DEFAULT_TYPE_OPTIONS.filter(
    (o) =>
      o.label.toLowerCase().includes(search.toLowerCase()) ||
      o.value.toLowerCase().includes(search.toLowerCase())
  );

  // 外側クリックで閉じる
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setCustomMode(false);
        setSearch("");
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const handleSelect = (val: string) => {
    onChange(val);
    setOpen(false);
    setSearch("");
    setCustomMode(false);
  };

  const handleCustomSubmit = () => {
    if (search.trim()) {
      onChange(search.trim());
      setOpen(false);
      setSearch("");
      setCustomMode(false);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      {label && <label className="block text-xs text-slate-500 mb-1">{label}</label>}

      {/* 表示ボタン */}
      <button
        type="button"
        onClick={() => { setOpen(!open); setSearch(""); }}
        className="w-full border border-slate-300 rounded px-3 py-2 text-sm text-left bg-white hover:border-blue-400 flex items-center justify-between"
      >
        <span className={displayText ? "" : "text-slate-400"}>
          {displayText || placeholder || "選択..."}
        </span>
        <svg className="w-4 h-4 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {/* ドロップダウン */}
      {open && (
        <div className="absolute z-50 w-full mt-1 bg-white border border-slate-200 rounded-lg shadow-lg max-h-64 overflow-hidden">
          {/* 検索入力 */}
          <div className="p-2 border-b border-slate-100">
            <input
              ref={inputRef}
              autoFocus
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  if (filtered.length > 0 && !customMode) {
                    handleSelect(filtered[0].value);
                  } else {
                    handleCustomSubmit();
                  }
                }
                if (e.key === "Escape") setOpen(false);
              }}
              placeholder="検索 or カスタム入力..."
              className="w-full border border-slate-200 rounded px-2 py-1.5 text-sm focus:outline-none focus:border-blue-400"
            />
          </div>

          {/* 選択肢リスト */}
          <div className="max-h-48 overflow-y-auto">
            {filtered.map((o) => (
              <button
                key={o.value}
                type="button"
                onClick={() => handleSelect(o.value)}
                className={`w-full text-left px-3 py-2 text-sm hover:bg-blue-50 flex items-center gap-2 ${
                  value === o.value ? "bg-blue-50 text-blue-700 font-medium" : ""
                }`}
              >
                <span>{o.icon}</span>
                <span>{o.label}</span>
                {value === o.value && <span className="ml-auto text-blue-500">✓</span>}
              </button>
            ))}

            {/* カスタム入力オプション */}
            {search && !filtered.some((o) => o.value === search || o.label === search) && (
              <button
                type="button"
                onClick={handleCustomSubmit}
                className="w-full text-left px-3 py-2 text-sm hover:bg-green-50 text-green-700 border-t border-slate-100 flex items-center gap-2"
              >
                <span>➕</span>
                <span>&quot;{search}&quot; をカスタム種別として使用</span>
              </button>
            )}
          </div>

          {filtered.length === 0 && !search && (
            <div className="px-3 py-2 text-sm text-slate-400">候補がありません</div>
          )}
        </div>
      )}
    </div>
  );
}
