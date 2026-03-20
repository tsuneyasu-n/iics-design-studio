"use client";

import React, { useState, useEffect } from "react";
import { apiClient } from "@/lib/api";
import {
  TaskDesign,
  DesignDocument,
  FieldMapping,
  IICSTaskType,
  TASK_TYPE_LABELS,
  TASK_TYPE_ICONS,
  TRANSFORMATION_TYPES,
  MappingTransformation,
  ExpressionField,
  MappingTaskConfig,
  SessionProperties,
  MappingErrorHandling,
  TaskParameter,
  ConnectionOverrides,
  DEFAULT_SESSION_PROPERTIES,
  DEFAULT_ERROR_HANDLING,
  DEFAULT_CONNECTION_OVERRIDES,
  EMPTY_MAPPING_CONFIG,
  CommandTaskConfig,
  DataPreview,
  DataPreviewRow,
  DataProfile,
  DataFieldProfile,
  PerformanceTuning,
  DEFAULT_PERFORMANCE_TUNING,
  MappletDefinition,
} from "@/types/design";

const API = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";


const CONNECTION_TYPES = [
  "Salesforce", "JDBC", "ODBC", "File (Local)", "File (S3)", "File (Azure Blob)",
  "REST/SOAP", "SAP (OData/RFC)", "Kafka", "Snowflake", "BigQuery",
];

const TARGET_OPERATIONS = ["INSERT", "UPDATE", "UPSERT", "DELETE", "MERGE", "Data Driven"];

const TASK_TYPE_BADGE_COLORS: Record<string, string> = {
  mapping: "bg-blue-100 text-blue-700",
  synchronization: "bg-green-100 text-green-700",
  mass_ingestion: "bg-purple-100 text-purple-700",
  replication: "bg-teal-100 text-teal-700",
  data_transfer: "bg-indigo-100 text-indigo-700",
  cai: "bg-pink-100 text-pink-700",
  data_quality: "bg-emerald-100 text-emerald-700",
  cdi_elastic: "bg-amber-100 text-amber-700",
  command: "bg-gray-100 text-gray-700",
};

interface Props {
  designDocId: string;
  onMessage: (msg: string) => void;
  doc: DesignDocument;
  setDoc: (doc: DesignDocument) => void;
  editingMapping: Record<string, Partial<FieldMapping>>;
  setEditingMapping: (v: Record<string, Partial<FieldMapping>>) => void;
  aiAvailable: boolean;
  aiSuggesting: boolean;
  aiSuggestions: {source_field: string; target_field: string | null; confidence: number; transformation_logic: string; reason: string}[];
  handleSaveMappings: () => void;
  handleAddMapping: () => void;
  handleDeleteMapping: (index: number) => void;
  handleMoveMapping: (index: number, direction: "up" | "down") => void;
  handleCopyMapping: (mappingId: string) => void;
  handleAiSuggest: () => void;
  updateMappingField: (mappingId: string, field: string, value: string | number) => void;
  getMappingValue: (m: FieldMapping, field: keyof FieldMapping) => string;
  testSpec: {fields: {source_field: string; target_field: string; source_type: string; target_type: string; is_required: boolean; is_key: boolean; test_cases: {case: string; description: string; test_value: string; expected: string}[]}[]} | null;
  testLoading: boolean;
  expandedFields: Set<string>;
  setExpandedFields: (v: Set<string> | ((prev: Set<string>) => Set<string>)) => void;
  handleGenerateTestSpec: () => void;
  fullTestSpec?: any;
}

export default function TaskDesignTab({
  designDocId, onMessage,
  doc, setDoc,
  editingMapping, setEditingMapping,
  aiAvailable, aiSuggesting, aiSuggestions,
  handleSaveMappings, handleAddMapping, handleDeleteMapping, handleMoveMapping, handleCopyMapping,
  handleAiSuggest, updateMappingField, getMappingValue,
  testSpec, testLoading, expandedFields, setExpandedFields, handleGenerateTestSpec,
  fullTestSpec,
}: Props) {
  const [tasks, setTasks] = useState<TaskDesign[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  // Sub-tab: "flow" = データフロー設計, "mapping" = フィールドマッピング, "test" = テスト設計
  const [activeSubTab, setActiveSubTab] = useState<"flow" | "mapping" | "test">("flow");

  // Data Preview & Profile
  const [showDataPreview, setShowDataPreview] = useState(false);
  const [previewRows, setPreviewRows] = useState<DataPreviewRow[]>([]);
  const [dataProfile, setDataProfile] = useState<DataFieldProfile[]>([]);
  const [profileGenerated, setProfileGenerated] = useState(false);

  const loadTasks = async () => {
    try {
      const data = await apiClient<TaskDesign[]>(`/api/design/${designDocId}/tasks`);
      setTasks(data);
      if (data.length > 0 && !selectedTaskId) setSelectedTaskId(data[0].id);
    } catch {
      // no tasks yet
      setTasks([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadTasks(); }, [designDocId]);

  const handleAutoGenerate = async () => {
    try {
      const res = await apiClient<{ tasks: TaskDesign[]; taskflow: unknown }>(`/api/design/${designDocId}/tasks/generate`, {
        method: "POST",
      });
      const data = res.tasks || [];
      setTasks(data);
      if (data.length > 0) setSelectedTaskId(data[0].id);
      onMessage("タスク設計を自動生成しました");
    } catch (err) {
      onMessage(err instanceof Error ? err.message : "自動生成エラー");
    }
  };

  const handleDeleteTask = async (taskId: string) => {
    if (!confirm("このタスクを削除しますか？")) return;
    try {
      await apiClient(`/api/design/${designDocId}/tasks/${taskId}`, { method: "DELETE" });
      const newTasks = tasks.filter((t) => t.id !== taskId);
      setTasks(newTasks);
      if (selectedTaskId === taskId) setSelectedTaskId(newTasks[0]?.id || null);
      onMessage("タスクを削除しました");
    } catch (err) {
      onMessage(err instanceof Error ? err.message : "削除エラー");
    }
  };

  const selectedTask = tasks.find((t) => t.id === selectedTaskId);

  const matchedCount = doc.mappings.filter(m => !m.source_field_name.includes("未マッピング") && !m.target_field_name.includes("未マッピング")).length;
  const unmatchedCount = doc.mappings.filter(m => m.source_field_name.includes("未マッピング") || m.target_field_name.includes("未マッピング")).length;

  if (loading) return <div className="p-8 text-gray-400 text-sm">読み込み中...</div>;

  // Sub-tab definitions with status badges
  const subTabs: { key: "flow" | "mapping" | "test"; label: string; icon: string; badge: string; color: string }[] = [
    {
      key: "flow",
      label: "データフロー",
      icon: "🔄",
      badge: selectedTask ? `${(JSON.parse(selectedTask.config_json || "{}").transformations || []).length}TX` : "",
      color: "amber",
    },
    {
      key: "mapping",
      label: "フィールドマッピング",
      icon: "📋",
      badge: `${matchedCount}/${doc.mappings.length}`,
      color: unmatchedCount > 0 ? "orange" : "green",
    },
    {
      key: "test",
      label: "テスト設計",
      icon: "🧪",
      badge: fullTestSpec
        ? `${(fullTestSpec.test_scenarios || []).length}シナリオ`
        : testSpec
          ? `${testSpec.fields.length}項目`
          : "未生成",
      color: fullTestSpec ? "green" : testSpec ? "green" : "gray",
    },
  ];

  return (
    <div className="space-y-0">
      {/* ===== SINGLE UNIFIED CARD ===== */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">

        {/* ── Section 1: Task selector bar ── */}
        <div className="bg-gradient-to-r from-slate-50 to-white px-4 py-2 border-b flex items-center justify-between">
          <div className="flex items-center gap-3">
            <h3 className="font-bold text-gray-800 text-sm">タスク構成</h3>
            {tasks.length > 0 && (
              <div className="flex bg-gray-100 rounded-lg p-0.5 gap-0.5">
                {tasks.map((t) => (
                  <button
                    key={t.id}
                    onClick={() => setSelectedTaskId(t.id)}
                    className={`px-2.5 py-1 text-[11px] rounded-md transition-all flex items-center gap-1 ${
                      selectedTaskId === t.id
                        ? "bg-white text-gray-800 shadow-sm font-medium"
                        : "text-gray-500 hover:text-gray-700 hover:bg-gray-50"
                    }`}
                  >
                    <span className="text-xs">{TASK_TYPE_ICONS[t.task_type as IICSTaskType] || "📋"}</span>
                    <span className="font-mono">{t.task_name}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="flex gap-1.5">
            {tasks.length === 0 && (
              <button onClick={handleAutoGenerate}
                className="bg-purple-600 text-white px-3 py-1 rounded-lg text-xs hover:bg-purple-700 shadow-sm">
                ✨ 自動生成
              </button>
            )}
            <button onClick={() => setShowAddModal(true)}
              className="border border-gray-300 text-gray-600 px-2.5 py-1 rounded-lg text-xs hover:bg-gray-50">
              + 追加
            </button>
          </div>
        </div>

        {/* ── Section 2: Sub-tab navigation ── */}
        {selectedTask && (
          <div className="px-4 py-0 border-b bg-white flex items-center gap-0">
            {subTabs.map((tab) => {
              const isActive = activeSubTab === tab.key;
              const badgeColorMap: Record<string, string> = {
                green: "bg-emerald-100 text-emerald-700",
                orange: "bg-amber-100 text-amber-700",
                amber: "bg-amber-100 text-amber-700",
                gray: "bg-gray-100 text-gray-500",
              };
              return (
                <button
                  key={tab.key}
                  onClick={() => setActiveSubTab(tab.key)}
                  className={`relative px-4 py-2.5 text-xs font-medium transition-all border-b-2 flex items-center gap-1.5 ${
                    isActive
                      ? "border-blue-500 text-blue-700 bg-blue-50/40"
                      : "border-transparent text-gray-500 hover:text-gray-700 hover:bg-gray-50"
                  }`}
                >
                  <span>{tab.icon}</span>
                  <span>{tab.label}</span>
                  {tab.badge && (
                    <span className={`px-1.5 py-0.5 rounded-full text-[9px] font-semibold ${isActive ? "bg-blue-100 text-blue-700" : badgeColorMap[tab.color] || "bg-gray-100 text-gray-500"}`}>
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {/* ── Section 3: Content area ── */}
        {selectedTask ? (
          <div>
            {/* === Sub-tab: データフロー === */}
            {activeSubTab === "flow" && (
              <TaskDetailEditor
                task={selectedTask}
                designDocId={designDocId}
                mappings={doc.mappings}
                onUpdate={(updated) => {
                  setTasks(tasks.map((t) => (t.id === updated.id ? updated : t)));
                  onMessage("タスク設計を保存しました");
                }}
                onDelete={() => handleDeleteTask(selectedTask.id)}
                onMessage={onMessage}
              />
            )}

            {/* === Sub-tab: フィールドマッピング === */}
            {activeSubTab === "mapping" && (
              <div>
                {/* Toolbar */}
                <div className="px-4 py-2 border-b bg-gray-50/50 flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <span className="text-xs text-gray-500">
                      全{doc.mappings.length}件: <span className="text-emerald-600 font-medium">マッチ{matchedCount}</span>
                      {unmatchedCount > 0 && <span className="text-amber-600 font-medium ml-1">/ 未マッピング{unmatchedCount}</span>}
                    </span>
                  </div>
                  <div className="flex gap-2">
                    {aiAvailable && (
                      <button onClick={handleAiSuggest} disabled={aiSuggesting}
                        className="bg-purple-600 text-white px-3 py-1 rounded-lg text-xs hover:bg-purple-700 disabled:opacity-50 shadow-sm">
                        {aiSuggesting ? "AI分析中..." : "🤖 AI提案"}
                      </button>
                    )}
                    <button onClick={handleSaveMappings}
                      className="bg-blue-600 text-white px-3 py-1 rounded-lg text-xs hover:bg-blue-700 shadow-sm">
                      💾 保存
                    </button>
                  </div>
                </div>

                {/* AI suggestion results */}
                {aiSuggestions.length > 0 && (
                  <div className="px-4 py-2 bg-purple-50 border-b">
                    <p className="text-xs font-medium text-purple-800 mb-1.5">AI提案結果</p>
                    <div className="grid grid-cols-2 gap-1.5">
                      {aiSuggestions.filter(s => s.target_field).map((s, i) => (
                        <div key={i} className="text-xs bg-white rounded px-2 py-1 border border-purple-200 flex items-center justify-between">
                          <span className="font-mono">{s.source_field} → {s.target_field}</span>
                          <span className={`ml-2 px-1.5 py-0.5 rounded text-white text-[10px] ${s.confidence >= 0.8 ? "bg-green-500" : s.confidence >= 0.5 ? "bg-yellow-500" : "bg-red-500"}`}>
                            {Math.round(s.confidence * 100)}%
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Mapping table */}
                <div className="overflow-x-auto">
                  <table className="w-full text-sm border-collapse">
                    <thead>
                      <tr className="border-b-2">
                        <th className="px-2 py-1.5 text-center text-xs font-medium text-gray-500 bg-gray-50 w-8">#</th>
                        <th className="px-2 py-1.5 text-left text-xs font-bold text-blue-800 bg-blue-50 border-l-2 border-blue-300">ソース項目</th>
                        <th className="px-1.5 py-1.5 text-left text-xs font-medium text-blue-600 bg-blue-50 w-28">型(桁,精度)</th>
                        <th className="px-1 py-1.5 text-center text-xs text-gray-400 bg-gray-50 w-16">操作</th>
                        <th className="px-2 py-1.5 text-left text-xs font-bold text-green-800 bg-green-50 border-l-2 border-green-300">ターゲット項目</th>
                        <th className="px-1.5 py-1.5 text-left text-xs font-medium text-green-600 bg-green-50 w-28">型(桁,精度)</th>
                        <th className="px-2 py-1.5 text-left text-xs font-medium text-gray-500 bg-gray-50 border-l">変換ロジック</th>
                        <th className="px-1.5 py-1.5 text-center text-xs font-medium text-gray-500 bg-gray-50 w-8">キー</th>
                        <th className="px-1.5 py-1.5 text-center text-xs font-medium text-gray-500 bg-gray-50 w-8">必須</th>
                        <th className="px-2 py-1.5 text-left text-xs font-medium text-gray-500 bg-gray-50">備考</th>
                      </tr>
                    </thead>
                    <tbody>
                      {doc.mappings.map((m, i) => {
                        const srcUnmatched = m.source_field_name.includes("未マッピング");
                        const tgtUnmatched = m.target_field_name.includes("未マッピング");
                        const hasUnmatched = srcUnmatched || tgtUnmatched;
                        const hasAiEdit = editingMapping[m.id]?.notes?.startsWith("AI提案");
                        return (
                          <tr key={m.id} className={`border-b ${hasAiEdit ? "bg-purple-50" : hasUnmatched ? "bg-amber-50/70" : "hover:bg-gray-50"}`}>
                            <td className="px-2 py-1.5 text-center text-gray-400 text-xs">{i + 1}</td>
                            <td className={`px-1.5 py-1 border-l-2 border-blue-300 ${srcUnmatched ? "bg-amber-50" : "bg-blue-50/20"}`}>
                              <input type="text" value={getMappingValue(m, "source_field_name")}
                                onChange={(e) => updateMappingField(m.id, "source_field_name", e.target.value)}
                                className={`w-full border rounded px-1.5 py-0.5 text-xs font-mono focus:ring-1 focus:ring-blue-500 ${srcUnmatched ? "border-amber-300 bg-amber-50 text-amber-600 italic" : "border-blue-200 bg-white"}`} />
                            </td>
                            <td className="px-1 py-1 bg-blue-50/20">
                              <div className="flex gap-0.5">
                                <input type="text" value={getMappingValue(m, "source_field_type")} onChange={(e) => updateMappingField(m.id, "source_field_type", e.target.value)}
                                  className="w-14 border border-blue-200 rounded px-1 py-0.5 text-xs text-gray-600 focus:ring-1 focus:ring-blue-500 bg-white" placeholder="型" />
                                <input type="text" value={getMappingValue(m, "source_field_length")} onChange={(e) => updateMappingField(m.id, "source_field_length", e.target.value)}
                                  className="w-8 border border-blue-200 rounded px-1 py-0.5 text-xs text-gray-500 focus:ring-1 focus:ring-blue-500 bg-white text-center" placeholder="-" />
                                <input type="text" value={getMappingValue(m, "source_field_precision")} onChange={(e) => updateMappingField(m.id, "source_field_precision", e.target.value)}
                                  className="w-6 border border-blue-200 rounded px-0.5 py-0.5 text-xs text-gray-500 focus:ring-1 focus:ring-blue-500 bg-white text-center" placeholder="-" />
                              </div>
                            </td>
                            <td className="px-0.5 py-1 text-center">
                              <div className="flex gap-0.5 justify-center">
                                <button onClick={() => handleMoveMapping(i, "up")} title="上へ移動" disabled={i === 0}
                                  className="text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded p-0.5 text-xs disabled:opacity-30 disabled:cursor-not-allowed">↑</button>
                                <button onClick={() => handleMoveMapping(i, "down")} title="下へ移動" disabled={i === doc.mappings.length - 1}
                                  className="text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded p-0.5 text-xs disabled:opacity-30 disabled:cursor-not-allowed">↓</button>
                                <button onClick={() => handleCopyMapping(m.id)} title="ソース→ターゲットにコピー"
                                  className="text-blue-400 hover:text-blue-700 hover:bg-blue-50 rounded p-0.5 text-xs font-bold">→</button>
                                <button onClick={() => handleDeleteMapping(i)} title="行削除"
                                  className="text-red-300 hover:text-red-600 hover:bg-red-50 rounded p-0.5 text-xs">✕</button>
                              </div>
                            </td>
                            <td className={`px-1.5 py-1 border-l-2 border-green-300 ${tgtUnmatched ? "bg-amber-50" : "bg-green-50/20"}`}>
                              <input type="text" value={getMappingValue(m, "target_field_name")}
                                onChange={(e) => updateMappingField(m.id, "target_field_name", e.target.value)}
                                className={`w-full border rounded px-1.5 py-0.5 text-xs font-mono focus:ring-1 focus:ring-green-500 ${tgtUnmatched && !hasAiEdit ? "border-amber-300 bg-amber-50 text-amber-600 italic" : hasAiEdit ? "border-purple-300 bg-purple-50" : "border-green-200 bg-white"}`} />
                            </td>
                            <td className="px-1 py-1 bg-green-50/20">
                              <div className="flex gap-0.5">
                                <input type="text" value={getMappingValue(m, "target_field_type")} onChange={(e) => updateMappingField(m.id, "target_field_type", e.target.value)}
                                  className="w-14 border border-green-200 rounded px-1 py-0.5 text-xs text-gray-600 focus:ring-1 focus:ring-green-500 bg-white" placeholder="型" />
                                <input type="text" value={getMappingValue(m, "target_field_length")} onChange={(e) => updateMappingField(m.id, "target_field_length", e.target.value)}
                                  className="w-8 border border-green-200 rounded px-1 py-0.5 text-xs text-gray-500 focus:ring-1 focus:ring-green-500 bg-white text-center" placeholder="-" />
                                <input type="text" value={getMappingValue(m, "target_field_precision")} onChange={(e) => updateMappingField(m.id, "target_field_precision", e.target.value)}
                                  className="w-6 border border-green-200 rounded px-0.5 py-0.5 text-xs text-gray-500 focus:ring-1 focus:ring-green-500 bg-white text-center" placeholder="-" />
                              </div>
                            </td>
                            <td className="px-1.5 py-1 border-l">
                              <input type="text" value={getMappingValue(m, "transformation_logic")} onChange={(e) => updateMappingField(m.id, "transformation_logic", e.target.value)}
                                className={`w-full border rounded px-1.5 py-0.5 text-xs focus:ring-1 focus:ring-blue-500 ${hasAiEdit ? "border-purple-200 bg-purple-50/50" : ""}`} />
                            </td>
                            <td className="px-1 py-1 text-center">
                              <input type="checkbox" checked={Number(getMappingValue(m, "is_key_field")) === 1}
                                onChange={(e) => updateMappingField(m.id, "is_key_field", e.target.checked ? 1 : 0)} className="rounded w-3.5 h-3.5" />
                            </td>
                            <td className="px-1 py-1 text-center">
                              <input type="checkbox" checked={Number(getMappingValue(m, "is_required")) === 1}
                                onChange={(e) => updateMappingField(m.id, "is_required", e.target.checked ? 1 : 0)} className="rounded w-3.5 h-3.5" />
                            </td>
                            <td className="px-1.5 py-1">
                              <input type="text" value={getMappingValue(m, "notes")} onChange={(e) => updateMappingField(m.id, "notes", e.target.value)}
                                className={`w-full border rounded px-1.5 py-0.5 text-xs focus:ring-1 focus:ring-blue-500 ${hasAiEdit ? "text-purple-600 border-purple-200" : "text-gray-500"}`} />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <div className="px-4 py-2 border-t flex justify-start">
                  <button onClick={handleAddMapping}
                    className="text-xs text-blue-600 hover:text-blue-800 hover:bg-blue-50 px-2 py-1 rounded border border-dashed border-blue-300">
                    + 行追加
                  </button>
                </div>

                {/* ── データプレビュー・プロファイル ── */}
                <div className="mx-4 mb-4 mt-2 border border-gray-200 rounded-xl overflow-hidden">
                  {/* Header bar */}
                  <button
                    onClick={() => setShowDataPreview(!showDataPreview)}
                    className="w-full px-4 py-2.5 bg-gradient-to-r from-indigo-50 to-purple-50 border-b border-gray-200 flex items-center justify-between hover:from-indigo-100 hover:to-purple-100 transition-colors"
                  >
                    <span className="text-xs font-bold text-indigo-800 flex items-center gap-1.5">
                      <span>🔍</span> データプレビュー・プロファイル
                    </span>
                    <span className="text-[10px] text-indigo-500 font-medium">
                      {showDataPreview ? "▲ 折りたたむ" : "▼ 展開"}
                    </span>
                  </button>

                  {showDataPreview && (
                    <div className="divide-y divide-gray-100">
                      {/* ─── Section 1: サンプルデータ ─── */}
                      <div className="p-4">
                        <div className="flex items-center justify-between mb-3">
                          <h4 className="text-xs font-bold text-gray-700 flex items-center gap-1">
                            <span>📄</span> サンプルデータ
                          </h4>
                          <button
                            onClick={() => {
                              const rows: DataPreviewRow[] = [];
                              for (let r = 1; r <= 5; r++) {
                                const values: Record<string, string> = {};
                                doc.mappings.forEach((m) => {
                                  const name = m.source_field_name;
                                  const ft = (m.source_field_type || "").toLowerCase();
                                  const len = parseInt(m.source_field_length || "10", 10) || 10;
                                  if (ft.includes("int") || ft.includes("number") || ft.includes("numeric") || ft.includes("decimal") || ft.includes("float") || ft.includes("double") || ft.includes("bigint")) {
                                    values[name] = String(Math.floor(Math.random() * Math.pow(10, Math.min(len, 8))));
                                  } else if (ft.includes("date") || ft.includes("timestamp")) {
                                    const y = 2023 + Math.floor(Math.random() * 3);
                                    const mo = String(Math.floor(Math.random() * 12) + 1).padStart(2, "0");
                                    const d = String(Math.floor(Math.random() * 28) + 1).padStart(2, "0");
                                    values[name] = `${y}-${mo}-${d}`;
                                  } else if (ft.includes("bool") || ft.includes("bit")) {
                                    values[name] = Math.random() > 0.5 ? "true" : "false";
                                  } else {
                                    const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
                                    const sLen = Math.min(len, 20);
                                    let s = "";
                                    for (let c = 0; c < sLen; c++) s += chars.charAt(Math.floor(Math.random() * chars.length));
                                    values[name] = s;
                                  }
                                });
                                rows.push({ row_number: r, values });
                              }
                              setPreviewRows(rows);
                            }}
                            className="bg-indigo-600 text-white px-3 py-1 rounded-lg text-xs hover:bg-indigo-700 shadow-sm"
                          >
                            📊 サンプルデータ生成
                          </button>
                        </div>

                        {previewRows.length > 0 ? (
                          <div className="overflow-x-auto border rounded-lg">
                            <table className="w-full text-xs border-collapse">
                              <thead>
                                <tr className="bg-gray-50 border-b">
                                  <th className="px-2 py-1.5 text-center text-[10px] font-medium text-gray-500 w-10">#</th>
                                  {doc.mappings.map((m) => (
                                    <th key={m.id} className="px-2 py-1.5 text-left text-[10px] font-bold text-indigo-700 whitespace-nowrap">
                                      {m.source_field_name}
                                    </th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody>
                                {previewRows.map((row) => (
                                  <tr key={row.row_number} className="border-b hover:bg-indigo-50/30">
                                    <td className="px-2 py-1 text-center text-gray-400 text-[10px]">{row.row_number}</td>
                                    {doc.mappings.map((m) => (
                                      <td key={m.id} className="px-2 py-1">
                                        <input
                                          type="text"
                                          value={row.values[m.source_field_name] || ""}
                                          onChange={(e) => {
                                            setPreviewRows((prev) =>
                                              prev.map((pr) =>
                                                pr.row_number === row.row_number
                                                  ? { ...pr, values: { ...pr.values, [m.source_field_name]: e.target.value } }
                                                  : pr
                                              )
                                            );
                                          }}
                                          className="w-full border border-gray-200 rounded px-1.5 py-0.5 text-xs font-mono focus:ring-1 focus:ring-indigo-400 bg-white hover:border-indigo-300"
                                        />
                                      </td>
                                    ))}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        ) : (
                          <div className="text-center py-6 bg-gray-50/50 rounded-lg border border-dashed border-gray-200">
                            <div className="text-2xl mb-1">📊</div>
                            <p className="text-xs text-gray-400">「サンプルデータ生成」ボタンをクリックすると、フィールド型に基づいたサンプルデータを生成します</p>
                          </div>
                        )}
                      </div>

                      {/* ─── Section 2: データプロファイル ─── */}
                      <div className="p-4">
                        <div className="flex items-center justify-between mb-3">
                          <h4 className="text-xs font-bold text-gray-700 flex items-center gap-1">
                            <span>🔬</span> データプロファイル
                          </h4>
                          <button
                            onClick={() => {
                              const profiles: DataFieldProfile[] = doc.mappings.map((m) => {
                                const ft = (m.source_field_type || "").toLowerCase();
                                const len = parseInt(m.source_field_length || "10", 10) || 10;
                                const totalRows = 1000;
                                const nullCount = Math.floor(Math.random() * (m.is_required ? 1 : totalRows * 0.15));
                                const distinctCount = Math.floor(Math.random() * totalRows * 0.7) + 10;

                                let minVal = "";
                                let maxVal = "";
                                let avgLen = 0;
                                const sampleValues: string[] = [];
                                let pattern = "";

                                if (ft.includes("int") || ft.includes("number") || ft.includes("numeric") || ft.includes("decimal") || ft.includes("float") || ft.includes("double") || ft.includes("bigint")) {
                                  const max = Math.pow(10, Math.min(len, 6));
                                  minVal = String(Math.floor(Math.random() * 100));
                                  maxVal = String(Math.floor(Math.random() * max) + 100);
                                  avgLen = String(maxVal).length;
                                  for (let i = 0; i < 3; i++) sampleValues.push(String(Math.floor(Math.random() * max)));
                                  pattern = "\\d+";
                                } else if (ft.includes("date") || ft.includes("timestamp")) {
                                  minVal = "2023-01-15";
                                  maxVal = "2025-12-28";
                                  avgLen = 10;
                                  sampleValues.push("2024-03-10", "2024-07-22", "2025-01-05");
                                  pattern = "\\d{4}-\\d{2}-\\d{2}";
                                } else if (ft.includes("bool") || ft.includes("bit")) {
                                  minVal = "false";
                                  maxVal = "true";
                                  avgLen = 4;
                                  sampleValues.push("true", "false", "true");
                                  pattern = "(true|false)";
                                } else {
                                  const sLen = Math.min(len, 20);
                                  minVal = "A".repeat(Math.min(3, sLen));
                                  maxVal = "Z".repeat(sLen);
                                  avgLen = Math.floor(sLen * 0.6);
                                  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
                                  for (let i = 0; i < 3; i++) {
                                    let s = "";
                                    for (let c = 0; c < Math.min(8, sLen); c++) s += chars.charAt(Math.floor(Math.random() * chars.length));
                                    sampleValues.push(s);
                                  }
                                  pattern = `[A-Za-z0-9]{1,${sLen}}`;
                                }

                                return {
                                  field_name: m.source_field_name,
                                  null_count: nullCount,
                                  null_percentage: Math.round((nullCount / totalRows) * 1000) / 10,
                                  distinct_count: distinctCount,
                                  min_value: minVal,
                                  max_value: maxVal,
                                  avg_length: avgLen,
                                  sample_values: sampleValues,
                                  data_pattern: pattern,
                                };
                              });
                              setDataProfile(profiles);
                              setProfileGenerated(true);
                            }}
                            className="bg-purple-600 text-white px-3 py-1 rounded-lg text-xs hover:bg-purple-700 shadow-sm"
                          >
                            🔬 プロファイル実行
                          </button>
                        </div>

                        {profileGenerated ? (
                          <div className="overflow-x-auto border rounded-lg">
                            <table className="w-full text-xs border-collapse">
                              <thead>
                                <tr className="bg-gray-50 border-b">
                                  <th className="px-2 py-1.5 text-left text-[10px] font-bold text-purple-700 whitespace-nowrap">フィールド名</th>
                                  <th className="px-2 py-1.5 text-right text-[10px] font-medium text-gray-600 whitespace-nowrap">NULL件数(%)</th>
                                  <th className="px-2 py-1.5 text-right text-[10px] font-medium text-gray-600 whitespace-nowrap">ユニーク数</th>
                                  <th className="px-2 py-1.5 text-left text-[10px] font-medium text-gray-600 whitespace-nowrap">最小値</th>
                                  <th className="px-2 py-1.5 text-left text-[10px] font-medium text-gray-600 whitespace-nowrap">最大値</th>
                                  <th className="px-2 py-1.5 text-right text-[10px] font-medium text-gray-600 whitespace-nowrap">平均長</th>
                                  <th className="px-2 py-1.5 text-left text-[10px] font-medium text-gray-600 whitespace-nowrap">サンプル値</th>
                                  <th className="px-2 py-1.5 text-left text-[10px] font-medium text-gray-600 whitespace-nowrap">パターン</th>
                                </tr>
                              </thead>
                              <tbody>
                                {dataProfile.map((fp) => (
                                  <tr key={fp.field_name} className="border-b hover:bg-purple-50/30">
                                    <td className="px-2 py-1.5 font-mono text-xs font-medium text-gray-800">{fp.field_name}</td>
                                    <td className="px-2 py-1.5 text-right">
                                      <span className={`text-xs ${fp.null_percentage > 5 ? "text-amber-600 font-medium" : "text-gray-600"}`}>
                                        {fp.null_count} ({fp.null_percentage}%)
                                      </span>
                                    </td>
                                    <td className="px-2 py-1.5 text-right text-xs text-gray-600">{fp.distinct_count}</td>
                                    <td className="px-2 py-1.5 text-xs font-mono text-gray-600 max-w-[100px] truncate" title={fp.min_value}>{fp.min_value}</td>
                                    <td className="px-2 py-1.5 text-xs font-mono text-gray-600 max-w-[100px] truncate" title={fp.max_value}>{fp.max_value}</td>
                                    <td className="px-2 py-1.5 text-right text-xs text-gray-600">{fp.avg_length}</td>
                                    <td className="px-2 py-1.5 text-xs font-mono text-gray-500 max-w-[150px] truncate" title={fp.sample_values.join(", ")}>
                                      {fp.sample_values.join(", ")}
                                    </td>
                                    <td className="px-2 py-1.5">
                                      <code className="text-[10px] bg-gray-100 text-purple-600 px-1.5 py-0.5 rounded">{fp.data_pattern}</code>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        ) : (
                          <div className="text-center py-6 bg-gray-50/50 rounded-lg border border-dashed border-gray-200">
                            <div className="text-2xl mb-1">🔬</div>
                            <p className="text-xs text-gray-400">プロファイル未実行</p>
                            <p className="text-[10px] text-gray-300 mt-0.5">「プロファイル実行」ボタンでフィールドの統計情報を生成します</p>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* === Sub-tab: テスト設計 === */}
            {activeSubTab === "test" && (
              <TestSpecificationView
                designDocId={designDocId}
                testSpec={testSpec}
                fullTestSpec={fullTestSpec}
                testLoading={testLoading}
                expandedFields={expandedFields}
                setExpandedFields={setExpandedFields}
                handleGenerateTestSpec={handleGenerateTestSpec}
              />
            )}
          </div>
        ) : (
          <div className="p-10 text-center">
            {tasks.length === 0 ? (
              <div>
                <div className="text-3xl mb-2">📦</div>
                <p className="text-sm text-gray-600 mb-1">タスク設計がまだありません</p>
                <p className="text-xs text-gray-400">「✨ 自動生成」でパターンに基づくタスクを作成するか、「+ 追加」で手動追加してください</p>
              </div>
            ) : (
              <p className="text-sm text-gray-400">タスクを選択してください</p>
            )}
          </div>
        )}
      </div>

      {/* Add task modal */}
      {showAddModal && (
        <AddTaskModal
          designDocId={designDocId}
          onClose={() => setShowAddModal(false)}
          onCreated={(task) => {
            setTasks([...tasks, task]);
            setSelectedTaskId(task.id);
            setShowAddModal(false);
            onMessage("タスクを追加しました");
          }}
          onMessage={onMessage}
        />
      )}
    </div>
  );
}

// --- Test Specification View ---
const CATEGORY_ICONS: Record<string, string> = {
  "接続テスト": "🔌",
  "正常系シナリオ": "✅",
  "フィールドマッピングテスト": "📋",
  "変換ロジックテスト": "🔄",
  "エラーハンドリングテスト": "❌",
  "重複・キー制約テスト": "🔑",
  "Taskflowテスト": "🔄",
  "性能テスト": "⚡",
};

const PRIORITY_COLORS: Record<string, string> = {
  "高": "bg-red-100 text-red-700 border-red-200",
  "中": "bg-amber-100 text-amber-700 border-amber-200",
  "低": "bg-green-100 text-green-700 border-green-200",
};

const STATUS_COLORS: Record<string, string> = {
  "未実施": "bg-gray-100 text-gray-600 border-gray-200",
  "合格": "bg-emerald-100 text-emerald-700 border-emerald-200",
  "不合格": "bg-red-100 text-red-700 border-red-200",
  "対象外": "bg-blue-100 text-blue-600 border-blue-200",
};

function TestSpecificationView({
  designDocId,
  testSpec,
  fullTestSpec,
  testLoading,
  expandedFields,
  setExpandedFields,
  handleGenerateTestSpec,
}: {
  designDocId: string;
  testSpec: {fields: {source_field: string; target_field: string; source_type: string; target_type: string; is_required: boolean; is_key: boolean; test_cases: {case: string; description: string; test_value: string; expected: string}[]}[]} | null;
  fullTestSpec: any;
  testLoading: boolean;
  expandedFields: Set<string>;
  setExpandedFields: (v: Set<string> | ((prev: Set<string>) => Set<string>)) => void;
  handleGenerateTestSpec: () => void;
}) {
  const [expandedCategories, setExpandedCategories] = useState<Set<string>>(new Set());
  const [expandedScenarioId, setExpandedScenarioId] = useState<string | null>(null);
  const [showDownloadSettings, setShowDownloadSettings] = useState(false);
  const [downloadSettings, setDownloadSettings] = useState({
    encoding: "auto",
    delimiter: "auto",
    hasHeader: "あり（1行目）",
    qualifier: "auto",
    lineEnding: "auto",
  });

  const toggleCategory = (cat: string) => {
    setExpandedCategories(prev => {
      const next = new Set(prev);
      next.has(cat) ? next.delete(cat) : next.add(cat);
      return next;
    });
  };

  // Group scenarios by category
  const scenarios: any[] = fullTestSpec?.test_scenarios || [];
  const categorizedScenarios: Record<string, any[]> = {};
  scenarios.forEach((s: any) => {
    const cat = s.category || "その他";
    if (!categorizedScenarios[cat]) categorizedScenarios[cat] = [];
    categorizedScenarios[cat].push(s);
  });

  // Summary stats
  const totalScenarios = scenarios.length;
  const priorityCounts = { "高": 0, "中": 0, "低": 0 };
  const statusCounts = { "未実施": 0, "合格": 0, "不合格": 0, "対象外": 0 };
  scenarios.forEach((s: any) => {
    const p = s.priority || "中";
    if (p in priorityCounts) priorityCounts[p as keyof typeof priorityCounts]++;
    const st = s.status || "未実施";
    if (st in statusCounts) statusCounts[st as keyof typeof statusCounts]++;
  });

  const overview = fullTestSpec?.test_overview;
  const environment = fullTestSpec?.test_environment;

  const handleExcelExport = async () => {
    try {
      const res = await fetch(`${API}/api/design/${designDocId}/test-spec-excel`);
      if (!res.ok) throw new Error("ダウンロード失敗");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const disposition = res.headers.get("content-disposition");
      const filenameMatch = disposition?.match(/filename\*?=(?:UTF-8'')?["']?([^"';\s]+)["']?/i);
      const filename = filenameMatch?.[1] ? decodeURIComponent(filenameMatch[1]) : "test_spec.xlsx";
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e) {
      console.error(e);
      alert("テスト仕様書Excelのダウンロードに失敗しました");
    }
  };

  const handleCsvDownload = async () => {
    try {
      const params = new URLSearchParams();
      if (downloadSettings.encoding !== "auto") params.set("encoding", downloadSettings.encoding);
      if (downloadSettings.delimiter !== "auto") params.set("delimiter", downloadSettings.delimiter);
      if (downloadSettings.hasHeader === "なし") params.set("has_header", "false");
      if (downloadSettings.qualifier !== "auto") params.set("qualifier", downloadSettings.qualifier);
      if (downloadSettings.lineEnding !== "auto") params.set("line_ending", downloadSettings.lineEnding);
      const qs = params.toString();
      const url = `${API}/api/design/${designDocId}/test-data-csv${qs ? `?${qs}` : ""}`;
      const res = await fetch(url);
      if (!res.ok) throw new Error("ダウンロード失敗");
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = blobUrl;
      const disposition = res.headers.get("content-disposition");
      const filenameMatch = disposition?.match(/filename\*?=(?:UTF-8'')?["']?([^"';\s]+)["']?/i);
      const filename = filenameMatch?.[1] ? decodeURIComponent(filenameMatch[1]) : "test_data.zip";
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(blobUrl);
      setShowDownloadSettings(false);
    } catch (e) {
      console.error(e);
      alert("テストデータCSVのダウンロードに失敗しました");
    }
  };

  return (
    <div>
      {/* Header toolbar */}
      <div className="px-4 py-2.5 border-b bg-gray-50/50 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="text-sm font-bold text-gray-800">テスト仕様書</span>
          {fullTestSpec ? (
            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-100 text-emerald-700 border border-emerald-200">
              生成済
            </span>
          ) : testSpec ? (
            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-700 border border-amber-200">
              フィールドテストのみ
            </span>
          ) : (
            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-gray-100 text-gray-500 border border-gray-200">
              未生成
            </span>
          )}
        </div>
        <div className="flex gap-2">
          <button onClick={handleGenerateTestSpec} disabled={testLoading}
            className="bg-orange-600 text-white px-3 py-1 rounded-lg text-xs hover:bg-orange-700 disabled:opacity-50 shadow-sm">
            {testLoading ? "生成中..." : "🔄 テスト仕様書 自動生成"}
          </button>
          {(fullTestSpec || testSpec) && (
            <>
              <div className="relative">
                <button
                  onClick={() => setShowDownloadSettings(!showDownloadSettings)}
                  className="bg-teal-600 text-white px-3 py-1 rounded-lg text-xs hover:bg-teal-700 shadow-sm flex items-center gap-1">
                  📥 テストデータCSV ▾
                </button>
                {showDownloadSettings && (
                  <div className="absolute right-0 top-full mt-1 z-50 bg-white border border-gray-200 rounded-lg shadow-xl p-4 w-[420px]">
                    <div className="flex items-center justify-between mb-2">
                      <h4 className="text-xs font-bold text-gray-700">📥 テストデータ ダウンロード設定</h4>
                      <button onClick={() => setShowDownloadSettings(false)} className="text-gray-400 hover:text-gray-600 text-xs">✕ 閉じる</button>
                    </div>
                    <p className="text-[10px] text-gray-500 mb-3 leading-relaxed">
                      💡 ソース/ターゲットのファイル設定に基づいて、実際の連携フォーマットに合わせたテストデータを生成します。設定がない場合はデフォルト値（UTF-8 BOM付き、カンマ区切り、ヘッダーあり）を使用します。
                    </p>
                    <div className="grid grid-cols-2 gap-2 mb-3">
                      <label className="block">
                        <span className="text-[10px] font-semibold text-gray-600">文字コード</span>
                        <select value={downloadSettings.encoding} onChange={e => setDownloadSettings(s => ({ ...s, encoding: e.target.value }))}
                          className="mt-0.5 block w-full text-xs border border-gray-200 rounded-md px-2 py-1 bg-gray-50 focus:outline-none focus:ring-1 focus:ring-teal-400">
                          <option value="auto">自動（設計書設定を使用）</option>
                          <option value="UTF-8">UTF-8</option>
                          <option value="UTF-8 (BOM付き)">UTF-8 (BOM付き)</option>
                          <option value="Shift_JIS">Shift_JIS</option>
                          <option value="EUC-JP">EUC-JP</option>
                        </select>
                      </label>
                      <label className="block">
                        <span className="text-[10px] font-semibold text-gray-600">区切り文字</span>
                        <select value={downloadSettings.delimiter} onChange={e => setDownloadSettings(s => ({ ...s, delimiter: e.target.value }))}
                          className="mt-0.5 block w-full text-xs border border-gray-200 rounded-md px-2 py-1 bg-gray-50 focus:outline-none focus:ring-1 focus:ring-teal-400">
                          <option value="auto">自動（設計書設定を使用）</option>
                          <option value="カンマ（,）">カンマ（,）</option>
                          <option value="タブ">タブ</option>
                          <option value="パイプ（|）">パイプ（|）</option>
                          <option value="セミコロン（;）">セミコロン（;）</option>
                        </select>
                      </label>
                      <label className="block">
                        <span className="text-[10px] font-semibold text-gray-600">ヘッダー行</span>
                        <select value={downloadSettings.hasHeader} onChange={e => setDownloadSettings(s => ({ ...s, hasHeader: e.target.value }))}
                          className="mt-0.5 block w-full text-xs border border-gray-200 rounded-md px-2 py-1 bg-gray-50 focus:outline-none focus:ring-1 focus:ring-teal-400">
                          <option value="あり（1行目）">あり（1行目）</option>
                          <option value="なし">なし</option>
                        </select>
                      </label>
                      <label className="block">
                        <span className="text-[10px] font-semibold text-gray-600">テキスト修飾子</span>
                        <select value={downloadSettings.qualifier} onChange={e => setDownloadSettings(s => ({ ...s, qualifier: e.target.value }))}
                          className="mt-0.5 block w-full text-xs border border-gray-200 rounded-md px-2 py-1 bg-gray-50 focus:outline-none focus:ring-1 focus:ring-teal-400">
                          <option value="auto">自動（設計書設定を使用）</option>
                          <option value="ダブルクォート">ダブルクォート（"）</option>
                          <option value="なし">なし</option>
                          <option value="シングルクォート">シングルクォート（&apos;）</option>
                        </select>
                      </label>
                      <label className="block col-span-2">
                        <span className="text-[10px] font-semibold text-gray-600">改行コード</span>
                        <select value={downloadSettings.lineEnding} onChange={e => setDownloadSettings(s => ({ ...s, lineEnding: e.target.value }))}
                          className="mt-0.5 block w-full text-xs border border-gray-200 rounded-md px-2 py-1 bg-gray-50 focus:outline-none focus:ring-1 focus:ring-teal-400">
                          <option value="auto">自動（設計書設定を使用）</option>
                          <option value="CRLF（Windows）">CRLF（Windows）</option>
                          <option value="LF（Unix/Mac）">LF（Unix/Mac）</option>
                        </select>
                      </label>
                    </div>
                    <button onClick={handleCsvDownload}
                      className="w-full bg-teal-600 text-white px-3 py-1.5 rounded-lg text-xs hover:bg-teal-700 shadow-sm font-semibold">
                      📥 ダウンロード
                    </button>
                  </div>
                )}
              </div>
              <button
                onClick={handleExcelExport}
                className="bg-indigo-600 text-white px-3 py-1 rounded-lg text-xs hover:bg-indigo-700 shadow-sm flex items-center gap-1">
                📄 テスト仕様書Excel出力
              </button>
            </>
          )}
        </div>
      </div>

      {/* Main content */}
      {fullTestSpec ? (
        <div className="p-4 space-y-4">

          {/* (a) テスト概要カード */}
          {overview && (
            <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4">
              <h4 className="text-xs font-bold text-gray-700 mb-3 flex items-center gap-1.5">
                <span className="text-blue-500">📊</span> テスト概要
              </h4>
              <div className="grid grid-cols-4 gap-3">
                {[
                  { label: "IF名", value: overview.interface_name },
                  { label: "パターン", value: overview.pattern_name || overview.pattern },
                  { label: "タスク種別", value: overview.task_type },
                  { label: "処理方式", value: overview.processing_method },
                  { label: "ソース", value: `${overview.source_system || ""}${overview.source_object ? ` / ${overview.source_object}` : ""}` || overview.source },
                  { label: "ターゲット", value: `${overview.target_system || ""}${overview.target_object ? ` / ${overview.target_object}` : ""}` || overview.target },
                  { label: "テスト範囲", value: overview.test_scope },
                  { label: "作成日", value: overview.test_date || overview.created_date },
                ].map((item) => (
                  <div key={item.label} className="bg-gray-50 rounded-lg px-3 py-2">
                    <span className="block text-[10px] text-gray-400 font-medium mb-0.5">{item.label}</span>
                    <span className="block text-xs text-gray-800 font-medium truncate" title={item.value || "-"}>
                      {item.value || "-"}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* (b) テスト環境カード */}
          {environment && (
            <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4">
              <h4 className="text-xs font-bold text-gray-700 mb-3 flex items-center gap-1.5">
                <span className="text-green-500">🖥️</span> テスト環境
              </h4>
              <div className="grid grid-cols-2 gap-3">
                {[
                  { label: "ソース接続", value: environment.source_connection },
                  { label: "ターゲット接続", value: environment.target_connection },
                  { label: "実行環境", value: environment.runtime_environment },
                  { label: "IICS組織", value: environment.iics_org },
                ].map((item) => (
                  <div key={item.label} className="bg-gray-50 rounded-lg px-3 py-2">
                    <span className="block text-[10px] text-gray-400 font-medium mb-0.5">{item.label}</span>
                    {typeof item.value === "object" && item.value ? (
                      <div className="space-y-0.5">
                        {Object.entries(item.value).map(([k, v]) => (
                          <div key={k} className="flex items-center gap-1">
                            <span className="text-[10px] text-gray-400 font-mono">{k}:</span>
                            <span className="text-xs text-gray-800 font-medium truncate">{String(v || "-")}</span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <span className="block text-xs text-gray-800 font-medium truncate" title={String(item.value || "-")}>
                        {String(item.value || "-")}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* (c) テストシナリオ一覧 */}
          {Object.keys(categorizedScenarios).length > 0 && (
            <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
              <div className="px-4 py-3 border-b bg-gradient-to-r from-slate-50 to-white flex items-center justify-between">
                <h4 className="text-xs font-bold text-gray-700 flex items-center gap-1.5">
                  <span className="text-purple-500">📝</span> テストシナリオ一覧
                  <span className="px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-purple-100 text-purple-700">
                    {totalScenarios}件
                  </span>
                </h4>
              </div>

              <div className="divide-y divide-gray-100">
                {Object.entries(categorizedScenarios).map(([category, catScenarios]) => {
                  const isExpanded = expandedCategories.has(category);
                  const icon = CATEGORY_ICONS[category] || "📋";
                  return (
                    <div key={category}>
                      <button
                        onClick={() => toggleCategory(category)}
                        className="w-full px-4 py-2.5 flex items-center justify-between text-left hover:bg-gray-50 transition-colors"
                      >
                        <div className="flex items-center gap-2">
                          <span className="text-sm">{icon}</span>
                          <span className="text-xs font-bold text-gray-700">{category}</span>
                          <span className="px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-gray-100 text-gray-600">
                            {catScenarios.length}件
                          </span>
                        </div>
                        <span className="text-xs text-gray-400">{isExpanded ? "▲" : "▼"}</span>
                      </button>

                      {isExpanded && (
                        <div className="border-t">
                          <table className="w-full text-xs">
                            <thead>
                              <tr className="bg-gray-50/80 text-[10px] text-gray-500 uppercase tracking-wider">
                                <th className="px-3 py-1.5 text-left w-16">ID</th>
                                <th className="px-3 py-1.5 text-left">シナリオ名</th>
                                <th className="px-3 py-1.5 text-left">説明</th>
                                <th className="px-3 py-1.5 text-left w-32">前提条件</th>
                                <th className="px-3 py-1.5 text-left w-32">期待結果</th>
                                <th className="px-3 py-1.5 text-center w-14">優先度</th>
                                <th className="px-3 py-1.5 text-center w-16">ステータス</th>
                              </tr>
                            </thead>
                            <tbody>
                              {catScenarios.map((s: any) => {
                                const sid = s.scenario_id || s.id;
                                const isRowExpanded = expandedScenarioId === sid;
                                const priorityClass = PRIORITY_COLORS[s.priority] || PRIORITY_COLORS["中"];
                                const statusClass = STATUS_COLORS[s.status] || STATUS_COLORS["未実施"];
                                return (
                                  <React.Fragment key={sid}>
                                    <tr
                                      onClick={() => setExpandedScenarioId(isRowExpanded ? null : sid)}
                                      className={`border-t cursor-pointer transition-colors ${isRowExpanded ? "bg-blue-50/50" : "hover:bg-gray-50"}`}
                                    >
                                      <td className="px-3 py-2 font-mono text-[10px] text-gray-400">{sid}</td>
                                      <td className="px-3 py-2 text-xs font-medium text-gray-800">{s.scenario_name || s.name}</td>
                                      <td className="px-3 py-2 text-xs text-gray-600 max-w-xs truncate" title={s.description}>{s.description}</td>
                                      <td className="px-3 py-2 text-[10px] text-gray-500 max-w-[128px] truncate" title={s.preconditions || s.precondition}>{s.preconditions || s.precondition || "-"}</td>
                                      <td className="px-3 py-2 text-[10px] text-gray-500 max-w-[128px] truncate" title={s.expected_result}>{s.expected_result || "-"}</td>
                                      <td className="px-3 py-2 text-center">
                                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${priorityClass}`}>
                                          {s.priority || "中"}
                                        </span>
                                      </td>
                                      <td className="px-3 py-2 text-center">
                                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${statusClass}`}>
                                          {s.status || "未実施"}
                                        </span>
                                      </td>
                                    </tr>
                                    {isRowExpanded && s.test_steps && s.test_steps.length > 0 && (
                                      <tr>
                                        <td colSpan={7} className="px-6 py-3 bg-blue-50/30 border-t border-blue-100">
                                          <div className="text-[10px] font-bold text-gray-500 mb-1.5 uppercase tracking-wider">テストステップ</div>
                                          <div className="space-y-1">
                                            {s.test_steps.map((step: any, idx: number) => {
                                              const stepText = typeof step === "string" ? step : (step.action || step.description || "");
                                              const stepNo = typeof step === "string" ? idx + 1 : (step.step_no || idx + 1);
                                              return (
                                                <div key={idx} className="flex items-start gap-2 bg-white rounded px-3 py-1.5 border border-gray-100">
                                                  <span className="flex-shrink-0 w-5 h-5 rounded-full bg-blue-100 text-blue-700 text-[10px] font-bold flex items-center justify-center mt-0.5">
                                                    {stepNo}
                                                  </span>
                                                  <div className="flex-1 min-w-0">
                                                    <span className="text-xs text-gray-800">{stepText}</span>
                                                    {typeof step !== "string" && step.expected && (
                                                      <span className="block text-[10px] text-emerald-600 mt-0.5">
                                                        期待: {step.expected}
                                                      </span>
                                                    )}
                                                    {typeof step !== "string" && step.test_data && (
                                                      <span className="block text-[10px] text-gray-400 font-mono mt-0.5">
                                                        データ: {step.test_data}
                                                      </span>
                                                    )}
                                                  </div>
                                                </div>
                                              );
                                            })}
                                          </div>
                                        </td>
                                      </tr>
                                    )}
                                  </React.Fragment>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* (d) フィールドテストケース */}
          {testSpec && testSpec.fields.length > 0 && (
            <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
              <div className="px-4 py-3 border-b bg-gradient-to-r from-slate-50 to-white">
                <h4 className="text-xs font-bold text-gray-700 flex items-center gap-1.5">
                  <span className="text-orange-500">📋</span> フィールドテストケース
                  <span className="px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-orange-100 text-orange-700">
                    {testSpec.fields.length}項目
                  </span>
                </h4>
              </div>
              <div className="p-3 space-y-2">
                {testSpec.fields.map((field) => (
                  <div key={field.source_field} className="border rounded-lg">
                    <button
                      onClick={() => setExpandedFields(prev => {
                        const next = new Set(prev);
                        next.has(field.source_field) ? next.delete(field.source_field) : next.add(field.source_field);
                        return next;
                      })}
                      className="w-full px-3 py-1.5 flex items-center justify-between text-left hover:bg-gray-50"
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-medium">{field.source_field}</span>
                        <span className="text-gray-400 text-xs">→</span>
                        <span className="font-mono text-xs">{field.target_field}</span>
                        <span className="text-[10px] text-gray-400">{field.source_type}</span>
                        {field.is_key && <span className="text-[10px] bg-blue-100 text-blue-700 px-1 rounded">キー</span>}
                        {field.is_required && <span className="text-[10px] bg-red-100 text-red-700 px-1 rounded">必須</span>}
                      </div>
                      <span className="text-[10px] text-gray-400">{field.test_cases.length}件 {expandedFields.has(field.source_field) ? "▲" : "▼"}</span>
                    </button>
                    {expandedFields.has(field.source_field) && (
                      <table className="w-full text-xs border-t">
                        <thead>
                          <tr className="bg-gray-50 text-[10px] text-gray-500">
                            <th className="px-3 py-1 text-left w-24">テスト区分</th>
                            <th className="px-3 py-1 text-left">説明</th>
                            <th className="px-3 py-1 text-left">テスト値</th>
                            <th className="px-3 py-1 text-left w-28">期待結果</th>
                          </tr>
                        </thead>
                        <tbody>
                          {field.test_cases.map((tc, i) => (
                            <tr key={i} className="border-t hover:bg-gray-50">
                              <td className="px-3 py-1 text-xs font-medium">{tc.case}</td>
                              <td className="px-3 py-1 text-xs text-gray-600">{tc.description}</td>
                              <td className="px-3 py-1 text-xs font-mono max-w-xs truncate" title={tc.test_value}>{tc.test_value.length > 50 ? tc.test_value.slice(0, 50) + "..." : tc.test_value}</td>
                              <td className={`px-3 py-1 text-xs font-medium ${tc.expected === "エラー" || tc.expected.includes("エラー") ? "text-red-600" : "text-green-600"}`}>{tc.expected}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* (e) Summary bar */}
          {totalScenarios > 0 && (
            <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-4">
                  <span className="text-xs font-bold text-gray-700">サマリー</span>
                  <span className="text-xs text-gray-500">
                    全 <span className="font-bold text-gray-800">{totalScenarios}</span> シナリオ
                  </span>
                </div>
                <div className="flex items-center gap-4">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] text-gray-400 font-medium">優先度:</span>
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-red-100 text-red-700">高 {priorityCounts["高"]}</span>
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-100 text-amber-700">中 {priorityCounts["中"]}</span>
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-green-100 text-green-700">低 {priorityCounts["低"]}</span>
                  </div>
                  <div className="h-4 w-px bg-gray-200" />
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] text-gray-400 font-medium">ステータス:</span>
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-gray-100 text-gray-600">未実施 {statusCounts["未実施"]}</span>
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-100 text-emerald-700">合格 {statusCounts["合格"]}</span>
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-red-100 text-red-700">不合格 {statusCounts["不合格"]}</span>
                  </div>
                </div>
              </div>
            </div>
          )}

        </div>
      ) : testSpec ? (
        /* Backward compat: show old field-level view when fullTestSpec is null */
        <div className="p-3 space-y-2">
          {testSpec.fields.map((field) => (
            <div key={field.source_field} className="border rounded-lg">
              <button
                onClick={() => setExpandedFields(prev => {
                  const next = new Set(prev);
                  next.has(field.source_field) ? next.delete(field.source_field) : next.add(field.source_field);
                  return next;
                })}
                className="w-full px-3 py-1.5 flex items-center justify-between text-left hover:bg-gray-50"
              >
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-medium">{field.source_field}</span>
                  <span className="text-gray-400 text-xs">→</span>
                  <span className="font-mono text-xs">{field.target_field}</span>
                  <span className="text-[10px] text-gray-400">{field.source_type}</span>
                  {field.is_key && <span className="text-[10px] bg-blue-100 text-blue-700 px-1 rounded">キー</span>}
                  {field.is_required && <span className="text-[10px] bg-red-100 text-red-700 px-1 rounded">必須</span>}
                </div>
                <span className="text-[10px] text-gray-400">{field.test_cases.length}件 {expandedFields.has(field.source_field) ? "▲" : "▼"}</span>
              </button>
              {expandedFields.has(field.source_field) && (
                <table className="w-full text-xs border-t">
                  <thead>
                    <tr className="bg-gray-50 text-[10px] text-gray-500">
                      <th className="px-3 py-1 text-left w-24">テスト区分</th>
                      <th className="px-3 py-1 text-left">説明</th>
                      <th className="px-3 py-1 text-left">テスト値</th>
                      <th className="px-3 py-1 text-left w-28">期待結果</th>
                    </tr>
                  </thead>
                  <tbody>
                    {field.test_cases.map((tc, i) => (
                      <tr key={i} className="border-t hover:bg-gray-50">
                        <td className="px-3 py-1 text-xs font-medium">{tc.case}</td>
                        <td className="px-3 py-1 text-xs text-gray-600">{tc.description}</td>
                        <td className="px-3 py-1 text-xs font-mono max-w-xs truncate" title={tc.test_value}>{tc.test_value.length > 50 ? tc.test_value.slice(0, 50) + "..." : tc.test_value}</td>
                        <td className={`px-3 py-1 text-xs font-medium ${tc.expected === "エラー" || tc.expected.includes("エラー") ? "text-red-600" : "text-green-600"}`}>{tc.expected}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          ))}
        </div>
      ) : (
        <div className="p-10 text-center">
          <div className="text-3xl mb-2">🧪</div>
          <p className="text-sm text-gray-500 mb-1">テストケースがまだ生成されていません</p>
          <p className="text-xs text-gray-400">上の「テスト仕様書 自動生成」ボタンをクリックすると、マッピング定義の型・桁数・必須情報からテストケースを自動生成します</p>
        </div>
      )}
    </div>
  );
}

// --- Arrow connector SVG ---
function FlowArrow({ className = "" }: { className?: string }) {
  return (
    <div className={`flex items-center justify-center flex-shrink-0 ${className}`}>
      <svg width="40" height="24" viewBox="0 0 40 24" fill="none">
        <line x1="0" y1="12" x2="32" y2="12" stroke="#94a3b8" strokeWidth="2" strokeDasharray="4 2" />
        <polygon points="32,6 40,12 32,18" fill="#94a3b8" />
      </svg>
    </div>
  );
}

// --- Visual Flow Card ---
function FlowCard({
  color,
  icon,
  title,
  subtitle,
  detail,
  isActive,
  onClick,
  badge,
  className = "",
}: {
  color: "blue" | "amber" | "green" | "gray";
  icon: string;
  title: string;
  subtitle?: string;
  detail?: string;
  isActive: boolean;
  onClick: () => void;
  badge?: string;
  className?: string;
}) {
  const colorMap = {
    blue:  { border: "border-blue-300",  bg: "bg-blue-50",  activeBg: "bg-blue-100", ring: "ring-blue-400", icon: "bg-blue-500", text: "text-blue-800", sub: "text-blue-600" },
    amber: { border: "border-amber-300", bg: "bg-amber-50", activeBg: "bg-amber-100", ring: "ring-amber-400", icon: "bg-amber-500", text: "text-amber-800", sub: "text-amber-600" },
    green: { border: "border-green-300", bg: "bg-green-50", activeBg: "bg-green-100", ring: "ring-green-400", icon: "bg-green-500", text: "text-green-800", sub: "text-green-600" },
    gray:  { border: "border-gray-300",  bg: "bg-gray-50",  activeBg: "bg-gray-100", ring: "ring-gray-400", icon: "bg-gray-500", text: "text-gray-800", sub: "text-gray-600" },
  };
  const c = colorMap[color];

  return (
    <button
      onClick={onClick}
      className={`relative rounded-xl border-2 ${c.border} ${isActive ? `${c.activeBg} ring-2 ${c.ring} shadow-md` : `${c.bg} hover:shadow-md hover:${c.activeBg}`} transition-all duration-150 p-3 text-left min-w-[140px] max-w-[200px] flex-1 ${className}`}
    >
      {badge && (
        <span className="absolute -top-2 -right-2 px-1.5 py-0.5 bg-white border border-gray-200 rounded-full text-[9px] font-medium text-gray-500 shadow-sm">
          {badge}
        </span>
      )}
      <div className="flex items-center gap-2 mb-1.5">
        <span className={`w-7 h-7 rounded-lg ${c.icon} text-white flex items-center justify-center text-sm shadow-sm`}>
          {icon}
        </span>
        <div className="min-w-0">
          <div className={`text-xs font-bold ${c.text} truncate`}>{title}</div>
          {subtitle && <div className={`text-[10px] ${c.sub} truncate`}>{subtitle}</div>}
        </div>
      </div>
      {detail && (
        <div className="text-[10px] text-gray-500 truncate font-mono mt-0.5">{detail}</div>
      )}
      <div className="text-[9px] text-gray-400 mt-1.5 flex items-center gap-1">
        <span>{isActive ? "▲ 閉じる" : "▼ 詳細"}</span>
      </div>
    </button>
  );
}

// --- Command Task View (replaces data flow for command tasks) ---
function CommandTaskView({
  form,
  setForm,
  config,
  setConfig,
  editing,
}: {
  form: TaskDesign;
  setForm: (f: TaskDesign) => void;
  config: MappingTaskConfig & CommandTaskConfig;
  setConfig: (c: MappingTaskConfig & CommandTaskConfig) => void;
  editing: boolean;
  activePanel: string | null;
  togglePanel: (p: string) => void;
}) {
  const cmdConfig: CommandTaskConfig = config as CommandTaskConfig;

  const InfoRow = ({ label, value, mono = false }: { label: string; value?: string; mono?: boolean }) => (
    <div>
      <span className="block text-[10px] text-gray-400 mb-0.5 font-medium">{label}</span>
      {value ? (
        <span className={`text-xs ${mono ? "font-mono bg-gray-50 px-2 py-0.5 rounded border inline-block" : ""}`}>{value}</span>
      ) : (
        <span className="text-xs text-gray-300 italic">未設定</span>
      )}
    </div>
  );

  return (
    <div className="bg-gradient-to-r from-gray-50 via-white to-gray-50 rounded-xl border border-gray-200 p-4 space-y-4">
      <div className="text-[10px] text-gray-400 uppercase tracking-wider font-semibold px-1">Command Task 設計</div>

      {/* ── 実行コマンド概要 ── */}
      <div className="bg-gray-900 rounded-lg p-4 font-mono text-xs space-y-1 shadow-[0_0_15px_rgba(34,197,94,0.08)] border border-gray-800">
        <div className="flex items-center gap-2 text-[10px] mb-2">
          <span className="flex gap-1"><span className="w-2.5 h-2.5 rounded-full bg-red-500/80"></span><span className="w-2.5 h-2.5 rounded-full bg-yellow-500/80"></span><span className="w-2.5 h-2.5 rounded-full bg-green-500/80"></span></span>
          <span className="text-gray-500">$ Secure Agent 実行コマンド</span>
        </div>
        {cmdConfig.script_path ? (
          <>
            <div>
              <span className="text-gray-500">path: </span>
              <span className="text-emerald-400">{cmdConfig.script_path}</span>
            </div>
            {cmdConfig.script_args && (
              <div>
                <span className="text-gray-500">args: </span>
                <span className="text-yellow-300">{cmdConfig.script_args}</span>
              </div>
            )}
            {cmdConfig.working_directory && (
              <div>
                <span className="text-gray-500">cwd:  </span>
                <span className="text-blue-300">{cmdConfig.working_directory}</span>
              </div>
            )}
            {cmdConfig.env_vars && (
              <div className="mt-1 pt-1 border-t border-gray-700">
                <span className="text-gray-500">env:  </span>
                <span className="text-purple-300">{cmdConfig.env_vars}</span>
              </div>
            )}
          </>
        ) : cmdConfig.command_text ? (
          <div className="text-emerald-400 whitespace-pre-wrap">{cmdConfig.command_text}</div>
        ) : (
          <div className="text-gray-500 italic">コマンド未設定</div>
        )}
      </div>

      {/* ── 設定詳細 ── */}
      {editing ? (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[10px] text-gray-500 mb-1 font-medium">スクリプトパス</label>
              <input value={cmdConfig.script_path || ""} onChange={(e) => setConfig({ ...config, script_path: e.target.value })}
                className="w-full border rounded-lg px-2.5 py-1.5 text-xs font-mono" placeholder="/opt/informatica/scripts/pre_IF-001.sh" />
            </div>
            <div>
              <label className="block text-[10px] text-gray-500 mb-1 font-medium">作業ディレクトリ</label>
              <input value={cmdConfig.working_directory || ""} onChange={(e) => setConfig({ ...config, working_directory: e.target.value })}
                className="w-full border rounded-lg px-2.5 py-1.5 text-xs font-mono" placeholder="/opt/informatica/scripts" />
            </div>
          </div>
          <div>
            <label className="block text-[10px] text-gray-500 mb-1 font-medium">実行引数</label>
            <input value={cmdConfig.script_args || ""} onChange={(e) => setConfig({ ...config, script_args: e.target.value })}
              className="w-full border rounded-lg px-2.5 py-1.5 text-xs font-mono" placeholder="--env production --if-id IF-001" />
          </div>
          <div>
            <label className="block text-[10px] text-gray-500 mb-1 font-medium">環境変数 (KEY=VALUE, カンマ区切り)</label>
            <input value={cmdConfig.env_vars || ""} onChange={(e) => setConfig({ ...config, env_vars: e.target.value })}
              className="w-full border rounded-lg px-2.5 py-1.5 text-xs font-mono" placeholder="DB_HOST=localhost, DB_NAME=target_db" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[10px] text-gray-500 mb-1 font-medium">タイムアウト (秒)</label>
              <input type="number" value={cmdConfig.timeout_seconds || ""} onChange={(e) => setConfig({ ...config, timeout_seconds: Number(e.target.value) || undefined })}
                className="w-full border rounded-lg px-2.5 py-1.5 text-xs" placeholder="300" />
            </div>
            <div>
              <label className="block text-[10px] text-gray-500 mb-1 font-medium">成功終了コード</label>
              <input value={cmdConfig.success_codes || ""} onChange={(e) => setConfig({ ...config, success_codes: e.target.value })}
                className="w-full border rounded-lg px-2.5 py-1.5 text-xs font-mono" placeholder="0" />
            </div>
          </div>
          <div>
            <label className="block text-[10px] text-gray-500 mb-1 font-medium">コマンドテキスト (直接入力)</label>
            <textarea value={cmdConfig.command_text || ""} onChange={(e) => setConfig({ ...config, command_text: e.target.value })}
              rows={3} className="w-full border rounded-lg px-2.5 py-1.5 text-xs font-mono" placeholder="#!/bin/bash&#10;echo 'Running pre-processing...'" />
          </div>
          <div>
            <label className="block text-[10px] text-gray-500 mb-1 font-medium">詳細説明</label>
            <textarea value={cmdConfig.description_detail || ""} onChange={(e) => setConfig({ ...config, description_detail: e.target.value })}
              rows={3} className="w-full border rounded-lg px-2.5 py-1.5 text-xs" placeholder="このコマンドタスクの処理内容を詳しく記載..." />
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-x-6 gap-y-3">
          <InfoRow label="スクリプトパス" value={cmdConfig.script_path} mono />
          <InfoRow label="作業ディレクトリ" value={cmdConfig.working_directory} mono />
          <InfoRow label="実行引数" value={cmdConfig.script_args} mono />
          <InfoRow label="環境変数" value={cmdConfig.env_vars} mono />
          <InfoRow label="タイムアウト" value={cmdConfig.timeout_seconds ? `${cmdConfig.timeout_seconds}秒` : undefined} />
          <InfoRow label="成功終了コード" value={cmdConfig.success_codes || "0"} />
          {cmdConfig.description_detail && (
            <div className="col-span-2">
              <span className="block text-[10px] text-gray-400 mb-0.5 font-medium">詳細説明</span>
              <div className="text-xs text-gray-600 bg-gray-50 rounded-lg p-3 border whitespace-pre-wrap">{cmdConfig.description_detail}</div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// --- Task detail editor (visual flow diagram) ---
function TaskDetailEditor({
  task,
  designDocId,
  mappings,
  onUpdate,
  onDelete,
  onMessage,
}: {
  task: TaskDesign;
  designDocId: string;
  mappings: FieldMapping[];
  onUpdate: (t: TaskDesign) => void;
  onDelete: () => void;
  onMessage: (msg: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ ...task });
  const [config, setConfig] = useState<MappingTaskConfig>(() => {
    try {
      const parsed = task.config_json ? JSON.parse(task.config_json) : {};
      return {
        ...EMPTY_MAPPING_CONFIG,
        ...parsed,
        session_properties: { ...DEFAULT_SESSION_PROPERTIES, ...(parsed.session_properties || {}) },
        error_handling: { ...DEFAULT_ERROR_HANDLING, ...(parsed.error_handling || {}) },
        connection_overrides: { ...DEFAULT_CONNECTION_OVERRIDES, ...(parsed.connection_overrides || {}) },
        parameters: parsed.parameters || [],
        performance_tuning: { ...DEFAULT_PERFORMANCE_TUNING, ...(parsed.performance_tuning || {}) },
        mapplets: parsed.mapplets || [],
      };
    } catch {
      return { ...EMPTY_MAPPING_CONFIG };
    }
  });
  // Which flow card panel is open: "source" | "transform" | "target" | "properties" | null
  const [activePanel, setActivePanel] = useState<string | null>(null);

  // Reset on task switch
  useEffect(() => {
    setForm({ ...task });
    setEditing(false);
    setActivePanel(null);
    try {
      const parsed = task.config_json ? JSON.parse(task.config_json) : {};
      setConfig({
        ...EMPTY_MAPPING_CONFIG,
        ...parsed,
        session_properties: { ...DEFAULT_SESSION_PROPERTIES, ...(parsed.session_properties || {}) },
        error_handling: { ...DEFAULT_ERROR_HANDLING, ...(parsed.error_handling || {}) },
        connection_overrides: { ...DEFAULT_CONNECTION_OVERRIDES, ...(parsed.connection_overrides || {}) },
        parameters: parsed.parameters || [],
        performance_tuning: { ...DEFAULT_PERFORMANCE_TUNING, ...(parsed.performance_tuning || {}) },
        mapplets: parsed.mapplets || [],
      });
    } catch {
      setConfig({ ...EMPTY_MAPPING_CONFIG });
    }
  }, [task.id]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await apiClient<TaskDesign>(`/api/design/${designDocId}/tasks/${task.id}`, {
        method: "PUT",
        body: JSON.stringify({
          task_name: form.task_name,
          task_type: form.task_type,
          task_description: form.task_description,
          source_connection_name: form.source_connection_name,
          source_connection_type: form.source_connection_type,
          source_object: form.source_object,
          target_connection_name: form.target_connection_name,
          target_connection_type: form.target_connection_type,
          target_object: form.target_object,
          target_operation: form.target_operation,
        }),
      });
      const configUpdated = await apiClient<TaskDesign>(`/api/design/${designDocId}/tasks/${task.id}/config`, {
        method: "PUT",
        body: JSON.stringify({ config_json: JSON.stringify(config) }),
      });
      onUpdate(configUpdated);
      setEditing(false);
    } catch (err) {
      onMessage(err instanceof Error ? err.message : "保存エラー");
    } finally {
      setSaving(false);
    }
  };

  const isMappingTask = form.task_type === "mapping" || form.task_type === "cdi_elastic";
  const badgeColor = TASK_TYPE_BADGE_COLORS[form.task_type] || "bg-gray-100 text-gray-700";
  const transformations = config.transformations || [];
  const sp = config.session_properties;

  const togglePanel = (panel: string) => {
    setActivePanel(activePanel === panel ? null : panel);
  };

  return (
    <div className="p-4 space-y-3">
      {/* === Header bar: task name + badge + edit/delete === */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-lg">{TASK_TYPE_ICONS[form.task_type as IICSTaskType] || "📋"}</span>
          {editing ? (
            <input value={form.task_name} onChange={(e) => setForm({ ...form, task_name: e.target.value })}
              className="font-mono font-bold text-sm text-gray-800 border rounded px-2 py-0.5 min-w-[200px]" />
          ) : (
            <span className="font-mono font-bold text-sm text-gray-800 truncate">{form.task_name}</span>
          )}
          <span className={`px-2 py-0.5 rounded-full text-[10px] font-medium ${badgeColor}`}>
            {TASK_TYPE_LABELS[form.task_type as IICSTaskType] || form.task_type}
          </span>
          {editing && (
            <select value={form.task_type} onChange={(e) => setForm({ ...form, task_type: e.target.value as IICSTaskType })}
              className="border rounded px-2 py-0.5 text-xs ml-1">
              {Object.entries(TASK_TYPE_LABELS).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
          )}
        </div>
        <div className="flex gap-1.5 flex-shrink-0">
          {editing ? (
            <>
              <button onClick={() => { setEditing(false); setForm({ ...task }); }} className="px-2.5 py-1 text-xs bg-gray-50 text-gray-600 border rounded-lg hover:bg-gray-100">キャンセル</button>
              <button onClick={handleSave} disabled={saving} className="px-2.5 py-1 text-xs bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50">
                {saving ? "保存中..." : "保存"}
              </button>
            </>
          ) : (
            <>
              <button onClick={() => setEditing(true)} className="px-2.5 py-1 text-xs bg-blue-50 text-blue-700 border border-blue-200 rounded-lg hover:bg-blue-100">編集</button>
              <button onClick={onDelete} className="px-2.5 py-1 text-xs bg-red-50 text-red-600 border border-red-200 rounded-lg hover:bg-red-100">削除</button>
            </>
          )}
        </div>
      </div>

      {/* Description */}
      {editing ? (
        <input value={form.task_description || ""} onChange={(e) => setForm({ ...form, task_description: e.target.value })}
          className="w-full border rounded px-3 py-1.5 text-xs text-gray-600" placeholder="タスクの説明" />
      ) : form.task_description ? (
        <p className="text-xs text-gray-500 px-1">{form.task_description}</p>
      ) : null}

      {/* ======= TASK TYPE-SPECIFIC VIEW ======= */}
      {form.task_type === "command" ? (
        /* ── COMMAND TASK: Script/Command設計 ── */
        <CommandTaskView form={form} setForm={setForm} config={config} setConfig={setConfig} editing={editing} activePanel={activePanel} togglePanel={togglePanel} />
      ) : (
        /* ── MAPPING/OTHER TASK: Data Flow Diagram ── */
        <div className="bg-gradient-to-r from-slate-50 via-white to-slate-50 rounded-xl border border-slate-200 p-4">
          <div className="text-[10px] text-gray-400 uppercase tracking-wider font-semibold mb-3 px-1">Data Flow</div>

          {/* Flow cards row */}
          <div className="flex items-center gap-0 justify-center flex-wrap sm:flex-nowrap">
            {/* Source card */}
            <FlowCard
              color="blue"
              icon="📥"
              title={form.source_connection_type || "Source"}
              subtitle={form.source_object || "未設定"}
              detail={form.source_connection_name || undefined}
              isActive={activePanel === "source"}
              onClick={() => togglePanel("source")}
            />

            <FlowArrow />

            {/* Transform cards */}
            {isMappingTask && transformations.length > 0 ? (
              transformations.map((t, i) => {
                const info = TRANSFORMATION_TYPES.find((tt) => tt.value === t.type);
                const expFieldCount = t.type === "Expression" && t.expression_fields ? t.expression_fields.length : 0;
                const expExprCount = t.type === "Expression" && t.expression_fields ? t.expression_fields.filter((f) => !f.is_passthrough && f.expression).length : 0;
                return (
                  <div key={i} className="flex items-center gap-0">
                    <FlowCard
                      color="amber"
                      icon={info?.icon || "🔧"}
                      title={info?.label || t.type}
                      subtitle={t.name}
                      detail={t.type === "Expression" && expFieldCount > 0
                        ? `${expFieldCount}ポート${expExprCount > 0 ? `（変換: ${expExprCount}）` : ""}`
                        : t.description || undefined}
                      isActive={activePanel === `transform-${i}`}
                      onClick={() => togglePanel(`transform-${i}`)}
                      badge={`#${t.order}`}
                    />
                    <FlowArrow />
                  </div>
                );
              })
            ) : isMappingTask ? (
              <div className="flex items-center gap-0">
                <FlowCard
                  color="gray"
                  icon="➡️"
                  title="Direct"
                  subtitle="変換なし"
                  isActive={activePanel === "transform"}
                  onClick={() => togglePanel("transform")}
                />
                <FlowArrow />
              </div>
            ) : (
              <FlowArrow />
            )}

            {/* Target card */}
            <FlowCard
              color="green"
              icon="📤"
              title={form.target_connection_type || "Target"}
              subtitle={form.target_object || "未設定"}
              detail={form.target_operation ? `${form.target_operation} | ${form.target_connection_name || ""}` : form.target_connection_name || undefined}
              isActive={activePanel === "target"}
              onClick={() => togglePanel("target")}
            />
          </div>

          {/* Properties / Error Handling / Parameters toggles (below flow) */}
          {isMappingTask && (
            <>
              <div className="border-t border-dashed border-gray-200 mt-4 pt-3" />
              <div className="flex justify-center gap-2 flex-wrap">
                <button
                  onClick={() => togglePanel("properties")}
                  className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-[10px] border transition-all ${
                    activePanel === "properties"
                      ? "bg-slate-200 border-slate-400 text-slate-700 shadow-sm"
                      : "bg-white border-slate-200 text-slate-500 hover:border-slate-400 hover:bg-slate-50"
                  }`}
                >
                  <span>⚙️</span>
                  <span>Session Properties</span>
                  <span className="text-slate-400 ml-1">Log={sp.log_level} | Commit={sp.commit_interval}</span>
                  <span>{activePanel === "properties" ? "▲" : "▼"}</span>
                </button>
                <button
                  onClick={() => togglePanel("error_handling")}
                  className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-[10px] border transition-all ${
                    activePanel === "error_handling"
                      ? "bg-red-100 border-red-400 text-red-700 shadow-sm"
                      : "bg-white border-slate-200 text-slate-500 hover:border-red-300 hover:bg-red-50"
                  }`}
                >
                  <span>🚨</span>
                  <span>Error Handling</span>
                  <span className="text-slate-400 ml-1">{config.error_handling?.row_error_handling || "skip"}</span>
                  <span>{activePanel === "error_handling" ? "▲" : "▼"}</span>
                </button>
                <button
                  onClick={() => togglePanel("parameters")}
                  className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-[10px] border transition-all ${
                    activePanel === "parameters"
                      ? "bg-indigo-100 border-indigo-400 text-indigo-700 shadow-sm"
                      : "bg-white border-slate-200 text-slate-500 hover:border-indigo-300 hover:bg-indigo-50"
                  }`}
                >
                  <span>📝</span>
                  <span>Parameters</span>
                  <span className="text-slate-400 ml-1">{(config.parameters || []).length}件</span>
                  <span>{activePanel === "parameters" ? "▲" : "▼"}</span>
                </button>
                <button
                  onClick={() => togglePanel("performance")}
                  className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-[10px] border transition-all ${
                    activePanel === "performance"
                      ? "bg-orange-100 border-orange-400 text-orange-700 shadow-sm"
                      : "bg-white border-slate-200 text-slate-500 hover:border-orange-300 hover:bg-orange-50"
                  }`}
                >
                  <span>🚀</span>
                  <span>Performance</span>
                  <span className="text-slate-400 ml-1">Part={config.performance_tuning?.partition_count ?? 1} | Pipe={config.performance_tuning?.pipeline_parallelism ?? 1}</span>
                  <span>{activePanel === "performance" ? "▲" : "▼"}</span>
                </button>
                <button
                  onClick={() => togglePanel("mapplets")}
                  className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-[10px] border transition-all ${
                    activePanel === "mapplets"
                      ? "bg-teal-100 border-teal-400 text-teal-700 shadow-sm"
                      : "bg-white border-slate-200 text-slate-500 hover:border-teal-300 hover:bg-teal-50"
                  }`}
                >
                  <span>🧩</span>
                  <span>Mapplets</span>
                  <span className="text-slate-400 ml-1">{(config.mapplets || []).length}件</span>
                  <span>{activePanel === "mapplets" ? "▲" : "▼"}</span>
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {/* ======= EXPANDABLE DETAIL PANELS (below diagram) ======= */}

      {/* Source detail panel */}
      {activePanel === "source" && (
        <div className="border-2 border-blue-200 rounded-xl bg-blue-50/30 p-4 animate-in slide-in-from-top-2">
          <div className="flex items-center gap-2 mb-3">
            <span className="w-6 h-6 rounded-lg bg-blue-500 text-white flex items-center justify-center text-xs">📥</span>
            <h4 className="text-sm font-bold text-blue-800">Source 設定</h4>
          </div>
          {editing ? (
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-[10px] text-gray-500 mb-1 font-medium">接続タイプ</label>
                <select value={form.source_connection_type || ""} onChange={(e) => setForm({ ...form, source_connection_type: e.target.value })}
                  className="w-full border rounded-lg px-2.5 py-1.5 text-xs">
                  <option value="">選択...</option>
                  {CONNECTION_TYPES.map((o) => <option key={o}>{o}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-[10px] text-gray-500 mb-1 font-medium">接続名</label>
                <input value={form.source_connection_name || ""} onChange={(e) => setForm({ ...form, source_connection_name: e.target.value })}
                  className="w-full border rounded-lg px-2.5 py-1.5 text-xs font-mono" placeholder="CONN_SF_PROD" />
              </div>
              <div>
                <label className="block text-[10px] text-gray-500 mb-1 font-medium">オブジェクト</label>
                <input value={form.source_object || ""} onChange={(e) => setForm({ ...form, source_object: e.target.value })}
                  className="w-full border rounded-lg px-2.5 py-1.5 text-xs font-mono" placeholder="Account" />
              </div>
              <div className="col-span-3">
                <label className="block text-[10px] text-gray-500 mb-1 font-medium">抽出クエリ</label>
                <textarea value={config.source_query} onChange={(e) => setConfig({ ...config, source_query: e.target.value })}
                  rows={2} className="w-full border rounded-lg px-2.5 py-1.5 text-xs font-mono"
                  placeholder="SELECT Id, Name FROM Account WHERE IsActive = true" />
              </div>
              <div className="col-span-3">
                <label className="block text-[10px] text-gray-500 mb-1 font-medium">フィルタ条件</label>
                <input value={config.source_filter} onChange={(e) => setConfig({ ...config, source_filter: e.target.value })}
                  className="w-full border rounded-lg px-2.5 py-1.5 text-xs font-mono"
                  placeholder="LastModifiedDate >= $$SysDate - 1" />
              </div>
              <div className="col-span-3">
                <label className="block text-[10px] text-gray-500 mb-1 font-medium">Connection Override ($$Parameter)</label>
                <input value={config.connection_overrides?.source_connection_override || ""}
                  onChange={(e) => setConfig({ ...config, connection_overrides: { ...(config.connection_overrides || { ...DEFAULT_CONNECTION_OVERRIDES }), source_connection_override: e.target.value } })}
                  className="w-full border rounded-lg px-2.5 py-1.5 text-xs font-mono"
                  placeholder="$$SourceConnection" />
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-3 text-xs">
              <div>
                <span className="block text-[10px] text-gray-400 mb-0.5">接続タイプ</span>
                <span className="font-mono font-medium">{form.source_connection_type || "-"}</span>
              </div>
              <div>
                <span className="block text-[10px] text-gray-400 mb-0.5">接続名</span>
                <span className="font-mono">{form.source_connection_name || "-"}</span>
              </div>
              <div>
                <span className="block text-[10px] text-gray-400 mb-0.5">オブジェクト</span>
                <span className="font-mono font-medium">{form.source_object || "-"}</span>
              </div>
              {config.source_query && (
                <div className="col-span-3">
                  <span className="block text-[10px] text-gray-400 mb-0.5">クエリ</span>
                  <pre className="font-mono text-[10px] bg-white rounded-lg px-2.5 py-1.5 border whitespace-pre-wrap">{config.source_query}</pre>
                </div>
              )}
              {config.source_filter && (
                <div className="col-span-3">
                  <span className="block text-[10px] text-gray-400 mb-0.5">フィルタ</span>
                  <pre className="font-mono text-[10px] bg-white rounded-lg px-2.5 py-1.5 border whitespace-pre-wrap">{config.source_filter}</pre>
                </div>
              )}
              {config.connection_overrides?.source_connection_override && (
                <div className="col-span-3">
                  <span className="block text-[10px] text-gray-400 mb-0.5">Connection Override</span>
                  <span className="font-mono text-[11px] bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded border border-indigo-200 inline-block">{config.connection_overrides.source_connection_override}</span>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Transform detail panel - shows ONLY the clicked transformation */}
      {isMappingTask && activePanel?.startsWith("transform") && (() => {
        const activeIdx = parseInt(activePanel.replace("transform-", "").replace("transform", "0"));
        const activeT = transformations[activeIdx];
        if (!activeT && !editing) return null;
        const info = activeT ? TRANSFORMATION_TYPES.find((tt) => tt.value === activeT.type) : null;

        // Type-specific explanation
        const typeExplanations: Record<string, { what: string; icon: string; color: string }> = {
          Expression: { what: "入力フィールドに対して計算・変換・フォーマット処理を行います", icon: "🔣", color: "purple" },
          Filter: { what: "条件に合致しないレコードを除外します（通過するデータのみ後続へ）", icon: "🔍", color: "blue" },
          Lookup: { what: "外部テーブル/オブジェクトからマスタデータを参照し、値を補完します", icon: "🔎", color: "teal" },
          Router: { what: "条件に応じてデータを複数の出力グループに振り分けます", icon: "🔀", color: "indigo" },
          Joiner: { what: "2つのソースをキー項目で結合（JOIN）します", icon: "🔗", color: "cyan" },
          Sorter: { what: "指定キーでレコードをソートします", icon: "📊", color: "gray" },
          Aggregator: { what: "グループ単位で集計（SUM/COUNT/AVG等）を行います", icon: "📈", color: "emerald" },
          Normalizer: { what: "繰り返し項目を正規化（1行→複数行）します", icon: "📐", color: "orange" },
        };
        const explanation = activeT ? typeExplanations[activeT.type] : null;

        // Parse logic into structured display lines
        const parseLogicLines = (logic: string, type: string) => {
          if (!logic) return [];
          return logic.split("\n").filter(l => l.trim()).map(line => {
            const trimmed = line.trim();
            // Comment line
            if (trimmed.startsWith("--")) return { kind: "comment" as const, text: trimmed.replace(/^--\s*/, "") };
            // Arrow mapping: X → Y
            if (trimmed.includes("→")) {
              const [input, output] = trimmed.split("→").map(s => s.trim());
              return { kind: "mapping" as const, input, output };
            }
            // Key-value: KEY: VALUE
            if (trimmed.includes(":") && type !== "Expression" && type !== "Filter") {
              const idx = trimmed.indexOf(":");
              return { kind: "keyval" as const, key: trimmed.slice(0, idx).trim(), value: trimmed.slice(idx + 1).trim() };
            }
            // Group routing: GROUP1 (INSERT): condition
            if (trimmed.match(/^(GROUP\d+|DEFAULT)/i)) {
              const match = trimmed.match(/^(GROUP\d+\s*\([^)]*\)|DEFAULT)\s*:\s*(.*)/i);
              if (match) return { kind: "route" as const, group: match[1], condition: match[2] };
            }
            // Plain condition/expression
            return { kind: "expression" as const, text: trimmed };
          });
        };

        return (
          <div className="border-2 border-amber-200 rounded-xl bg-amber-50/30 p-4 animate-in slide-in-from-top-2">
            {/* Header with type explanation */}
            {activeT && (
              <>
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <span className="w-7 h-7 rounded-lg bg-amber-500 text-white flex items-center justify-center text-sm">{info?.icon || "🔧"}</span>
                    <div>
                      <div className="flex items-center gap-2">
                        <h4 className="text-sm font-bold text-amber-800">#{activeT.order} {info?.label || activeT.type}</h4>
                        <span className="text-[10px] text-gray-400 font-mono">{activeT.name}</span>
                      </div>
                      {activeT.description && (
                        <p className="text-[10px] text-amber-700">{activeT.description}</p>
                      )}
                    </div>
                  </div>
                  {editing && (
                    <div className="flex gap-1">
                      <button onClick={() => {
                        const newList = [...transformations];
                        const ni = activeIdx - 1;
                        if (ni < 0) return;
                        [newList[activeIdx], newList[ni]] = [newList[ni], newList[activeIdx]];
                        newList.forEach((x, j) => (x.order = j + 1));
                        setConfig({ ...config, transformations: newList });
                        setActivePanel(`transform-${ni}`);
                      }} disabled={activeIdx === 0} className="text-xs text-gray-400 hover:text-gray-700 disabled:opacity-30 px-1.5 py-0.5 border rounded">↑</button>
                      <button onClick={() => {
                        const newList = [...transformations];
                        const ni = activeIdx + 1;
                        if (ni >= transformations.length) return;
                        [newList[activeIdx], newList[ni]] = [newList[ni], newList[activeIdx]];
                        newList.forEach((x, j) => (x.order = j + 1));
                        setConfig({ ...config, transformations: newList });
                        setActivePanel(`transform-${ni}`);
                      }} disabled={activeIdx === transformations.length - 1} className="text-xs text-gray-400 hover:text-gray-700 disabled:opacity-30 px-1.5 py-0.5 border rounded">↓</button>
                      <button onClick={() => {
                        const newList = transformations.filter((_, j) => j !== activeIdx);
                        newList.forEach((x, j) => (x.order = j + 1));
                        setConfig({ ...config, transformations: newList });
                        setActivePanel(null);
                      }} className="text-xs text-red-400 hover:text-red-600 px-1.5 py-0.5 border border-red-200 rounded">削除</button>
                    </div>
                  )}
                </div>

                {/* Type explanation banner */}
                {explanation && !editing && (
                  <div className="mb-3 px-3 py-1.5 bg-white/70 border border-amber-100 rounded-lg flex items-center gap-2">
                    <span className="text-sm">{explanation.icon}</span>
                    <span className="text-[10px] text-gray-600">{explanation.what}</span>
                  </div>
                )}

                {/* Content: editing vs structured view */}
                {activeT.type === "Expression" ? (
                  /* ═══ Expression変換: フィールド単位の式定義 ═══ */
                  <ExpressionFieldEditor
                    fields={activeT.expression_fields || []}
                    editing={editing}
                    transformName={activeT.name}
                    transformDesc={activeT.description}
                    onUpdateFields={(fields) => {
                      const newList = [...transformations];
                      newList[activeIdx] = { ...newList[activeIdx], expression_fields: fields };
                      setConfig({ ...config, transformations: newList });
                    }}
                    onUpdateMeta={(name, desc) => {
                      const newList = [...transformations];
                      newList[activeIdx] = { ...newList[activeIdx], name, description: desc };
                      setConfig({ ...config, transformations: newList });
                    }}
                    legacyLogic={activeT.logic}
                    mappings={mappings}
                  />
                ) : editing ? (
                  <div className="space-y-2">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] text-gray-500 mb-0.5 font-medium">名前</label>
                        <input value={activeT.name} onChange={(e) => {
                          const newList = [...transformations];
                          newList[activeIdx] = { ...newList[activeIdx], name: e.target.value };
                          setConfig({ ...config, transformations: newList });
                        }} className="w-full border rounded-lg px-2.5 py-1.5 text-xs font-mono" />
                      </div>
                      <div>
                        <label className="block text-[10px] text-gray-500 mb-0.5 font-medium">説明</label>
                        <input value={activeT.description} onChange={(e) => {
                          const newList = [...transformations];
                          newList[activeIdx] = { ...newList[activeIdx], description: e.target.value };
                          setConfig({ ...config, transformations: newList });
                        }} className="w-full border rounded-lg px-2.5 py-1.5 text-xs" />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[10px] text-gray-500 mb-0.5 font-medium">
                        {activeT.type === "Filter" ? "フィルタ条件" :
                         activeT.type === "Lookup" ? "Lookup条件・戻り値" :
                         activeT.type === "Joiner" ? "Join条件" :
                         activeT.type === "Router" ? "振り分け条件" :
                         "ロジック / 設定"}
                      </label>
                      <textarea value={activeT.logic} onChange={(e) => {
                        const newList = [...transformations];
                        newList[activeIdx] = { ...newList[activeIdx], logic: e.target.value };
                        setConfig({ ...config, transformations: newList });
                      }} rows={4} className="w-full border rounded-lg px-2.5 py-1.5 text-xs font-mono" />
                    </div>
                  </div>
                ) : activeT.logic ? (
                  <div className="space-y-1">
                    {parseLogicLines(activeT.logic, activeT.type).map((line, li) => {
                      if (line.kind === "comment") {
                        return (
                          <div key={li} className="flex items-center gap-2 px-2 py-0.5">
                            <span className="text-[10px] text-gray-400 italic">💬 {line.text}</span>
                          </div>
                        );
                      }
                      if (line.kind === "mapping") {
                        return (
                          <div key={li} className="flex items-center gap-2 px-3 py-1.5 bg-white rounded-lg border">
                            <code className="text-[11px] font-mono text-blue-700 flex-1">{line.input}</code>
                            <span className="text-amber-500 font-bold text-xs">→</span>
                            <code className="text-[11px] font-mono text-green-700 font-bold">{line.output}</code>
                          </div>
                        );
                      }
                      if (line.kind === "keyval") {
                        return (
                          <div key={li} className="flex items-start gap-2 px-3 py-1 bg-white rounded-lg border">
                            <span className="text-[10px] font-semibold text-gray-500 min-w-[80px] flex-shrink-0 uppercase">{line.key}</span>
                            <code className="text-[11px] font-mono text-gray-800">{line.value}</code>
                          </div>
                        );
                      }
                      if (line.kind === "route") {
                        const isDefault = line.group.toUpperCase() === "DEFAULT";
                        return (
                          <div key={li} className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border ${isDefault ? "bg-gray-50 border-gray-200" : "bg-white border-amber-200"}`}>
                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${isDefault ? "bg-gray-200 text-gray-600" : "bg-amber-100 text-amber-700"}`}>
                              {line.group}
                            </span>
                            <code className="text-[11px] font-mono text-gray-700">{line.condition}</code>
                          </div>
                        );
                      }
                      // expression
                      return (
                        <div key={li} className="px-3 py-1.5 bg-white rounded-lg border">
                          <code className="text-[11px] font-mono text-gray-800">{line.text}</code>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-gray-400 text-center py-2">ロジック未設定</p>
                )}
              </>
            )}

            {/* Other transformations as compact list (navigation) */}
            {transformations.length > 1 && (
              <div className="mt-3 pt-3 border-t border-amber-200">
                <div className="text-[10px] text-gray-400 mb-1.5">Pipeline内の他のステップ:</div>
                <div className="flex gap-1.5 flex-wrap">
                  {transformations.map((t, i) => {
                    const tInfo = TRANSFORMATION_TYPES.find((tt) => tt.value === t.type);
                    const isThis = i === activeIdx;
                    return (
                      <button
                        key={i}
                        onClick={() => setActivePanel(`transform-${i}`)}
                        className={`flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] border transition-all ${
                          isThis
                            ? "bg-amber-200 border-amber-400 text-amber-800 font-bold"
                            : "bg-white border-gray-200 text-gray-600 hover:border-amber-300 hover:bg-amber-50"
                        }`}
                      >
                        <span>{tInfo?.icon}</span>
                        <span>#{t.order} {tInfo?.label || t.type}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Add transformation buttons (edit mode) */}
            {editing && (
              <div className="mt-3 pt-3 border-t border-amber-200">
                <div className="text-[10px] text-gray-400 mb-1.5">ステップ追加:</div>
                <div className="flex gap-1 flex-wrap">
                  {TRANSFORMATION_TYPES.slice(0, 8).map((t) => (
                    <button
                      key={t.value}
                      onClick={() => {
                        const newT: MappingTransformation = {
                          order: transformations.length + 1,
                          type: t.value,
                          name: `${t.value.toLowerCase()}_${transformations.length + 1}`,
                          description: TRANSFORMATION_TYPES.find((x) => x.value === t.value)?.desc || "",
                          logic: "",
                        };
                        setConfig({ ...config, transformations: [...transformations, newT] });
                        setActivePanel(`transform-${transformations.length}`);
                      }}
                      className="px-1.5 py-0.5 text-[10px] border border-amber-200 rounded-lg hover:bg-amber-100 transition-colors bg-white"
                    >
                      {t.icon} {t.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {/* Target detail panel */}
      {activePanel === "target" && (
        <div className="border-2 border-green-200 rounded-xl bg-green-50/30 p-4 animate-in slide-in-from-top-2">
          <div className="flex items-center gap-2 mb-3">
            <span className="w-6 h-6 rounded-lg bg-green-500 text-white flex items-center justify-center text-xs">📤</span>
            <h4 className="text-sm font-bold text-green-800">Target 設定</h4>
          </div>
          {editing ? (
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-[10px] text-gray-500 mb-1 font-medium">接続タイプ</label>
                <select value={form.target_connection_type || ""} onChange={(e) => setForm({ ...form, target_connection_type: e.target.value })}
                  className="w-full border rounded-lg px-2.5 py-1.5 text-xs">
                  <option value="">選択...</option>
                  {CONNECTION_TYPES.map((o) => <option key={o}>{o}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-[10px] text-gray-500 mb-1 font-medium">接続名</label>
                <input value={form.target_connection_name || ""} onChange={(e) => setForm({ ...form, target_connection_name: e.target.value })}
                  className="w-full border rounded-lg px-2.5 py-1.5 text-xs font-mono" placeholder="CONN_DB_PROD" />
              </div>
              <div>
                <label className="block text-[10px] text-gray-500 mb-1 font-medium">オブジェクト</label>
                <input value={form.target_object || ""} onChange={(e) => setForm({ ...form, target_object: e.target.value })}
                  className="w-full border rounded-lg px-2.5 py-1.5 text-xs font-mono" placeholder="account_table" />
              </div>
              <div>
                <label className="block text-[10px] text-gray-500 mb-1 font-medium">書込操作</label>
                <select value={form.target_operation || ""} onChange={(e) => setForm({ ...form, target_operation: e.target.value })}
                  className="w-full border rounded-lg px-2.5 py-1.5 text-xs">
                  <option value="">選択...</option>
                  {TARGET_OPERATIONS.map((o) => <option key={o}>{o}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-[10px] text-gray-500 mb-1 font-medium">Pre-SQL</label>
                <textarea value={config.target_pre_sql} onChange={(e) => setConfig({ ...config, target_pre_sql: e.target.value })}
                  rows={2} className="w-full border rounded-lg px-2.5 py-1.5 text-xs font-mono" placeholder="TRUNCATE TABLE ..." />
              </div>
              <div>
                <label className="block text-[10px] text-gray-500 mb-1 font-medium">Post-SQL</label>
                <textarea value={config.target_post_sql} onChange={(e) => setConfig({ ...config, target_post_sql: e.target.value })}
                  rows={2} className="w-full border rounded-lg px-2.5 py-1.5 text-xs font-mono" placeholder="EXEC sp_update_stats;" />
              </div>
              <div className="col-span-3">
                <label className="block text-[10px] text-gray-500 mb-1 font-medium">Connection Override ($$Parameter)</label>
                <input value={config.connection_overrides?.target_connection_override || ""}
                  onChange={(e) => setConfig({ ...config, connection_overrides: { ...(config.connection_overrides || { ...DEFAULT_CONNECTION_OVERRIDES }), target_connection_override: e.target.value } })}
                  className="w-full border rounded-lg px-2.5 py-1.5 text-xs font-mono"
                  placeholder="$$TargetConnection" />
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-3 text-xs">
              <div>
                <span className="block text-[10px] text-gray-400 mb-0.5">接続タイプ</span>
                <span className="font-mono font-medium">{form.target_connection_type || "-"}</span>
              </div>
              <div>
                <span className="block text-[10px] text-gray-400 mb-0.5">接続名</span>
                <span className="font-mono">{form.target_connection_name || "-"}</span>
              </div>
              <div>
                <span className="block text-[10px] text-gray-400 mb-0.5">オブジェクト</span>
                <span className="font-mono font-medium">{form.target_object || "-"}</span>
              </div>
              <div>
                <span className="block text-[10px] text-gray-400 mb-0.5">書込操作</span>
                <span className="font-medium">{form.target_operation || "-"}</span>
              </div>
              {config.target_pre_sql && (
                <div className="col-span-2">
                  <span className="block text-[10px] text-gray-400 mb-0.5">Pre-SQL</span>
                  <pre className="font-mono text-[10px] bg-white rounded-lg px-2.5 py-1.5 border whitespace-pre-wrap">{config.target_pre_sql}</pre>
                </div>
              )}
              {config.target_post_sql && (
                <div className="col-span-2">
                  <span className="block text-[10px] text-gray-400 mb-0.5">Post-SQL</span>
                  <pre className="font-mono text-[10px] bg-white rounded-lg px-2.5 py-1.5 border whitespace-pre-wrap">{config.target_post_sql}</pre>
                </div>
              )}
              {config.connection_overrides?.target_connection_override && (
                <div className="col-span-3">
                  <span className="block text-[10px] text-gray-400 mb-0.5">Connection Override</span>
                  <span className="font-mono text-[11px] bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded border border-indigo-200 inline-block">{config.connection_overrides.target_connection_override}</span>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Properties detail panel */}
      {activePanel === "properties" && isMappingTask && (
        <div className="border-2 border-slate-200 rounded-xl bg-slate-50/50 p-4 animate-in slide-in-from-top-2">
          <div className="flex items-center gap-2 mb-3">
            <span className="w-6 h-6 rounded-lg bg-slate-500 text-white flex items-center justify-center text-xs">⚙️</span>
            <h4 className="text-sm font-bold text-slate-800">Session Properties</h4>
          </div>
          <p className="text-[11px] text-slate-500 mb-3 leading-relaxed bg-slate-100 rounded-lg px-3 py-2">
            💡 IICSタスク実行時のセッション動作を定義します。<strong>ログレベル</strong>はデバッグ時にVerboseへ、<strong>Commit Interval</strong>は大量データ時に増やします。通常はデフォルト値で問題ありません。
          </p>
          {editing ? (
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-[10px] text-gray-500 mb-1 font-medium">ログレベル</label>
                  <select value={sp.log_level}
                    onChange={(e) => setConfig({ ...config, session_properties: { ...sp, log_level: e.target.value } })}
                    className="w-full border rounded-lg px-2.5 py-1.5 text-xs">
                    {["Terse", "Normal", "Verbose Initialization", "Verbose Data"].map((o) => <option key={o}>{o}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] text-gray-500 mb-1 font-medium">Commit Interval</label>
                  <input type="number" value={sp.commit_interval}
                    onChange={(e) => setConfig({ ...config, session_properties: { ...sp, commit_interval: Number(e.target.value) } })}
                    className="w-full border rounded-lg px-2.5 py-1.5 text-xs" />
                </div>
                <div>
                  <label className="block text-[10px] text-gray-500 mb-1 font-medium">Lookupキャッシュ</label>
                  <select value={sp.lookup_cache}
                    onChange={(e) => setConfig({ ...config, session_properties: { ...sp, lookup_cache: e.target.value } })}
                    className="w-full border rounded-lg px-2.5 py-1.5 text-xs">
                    {["Auto", "Static", "Dynamic", "Persistent", "No Cache"].map((o) => <option key={o}>{o}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] text-gray-500 mb-1 font-medium">NULL処理</label>
                  <select value={sp.null_handling}
                    onChange={(e) => setConfig({ ...config, session_properties: { ...sp, null_handling: e.target.value } })}
                    className="w-full border rounded-lg px-2.5 py-1.5 text-xs">
                    {["SET_DEFAULT", "SET_NULL", "ERROR"].map((o) => <option key={o}>{o}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] text-gray-500 mb-1 font-medium">DTMバッファ</label>
                  <input value={sp.dtm_buffer_size}
                    onChange={(e) => setConfig({ ...config, session_properties: { ...sp, dtm_buffer_size: e.target.value } })}
                    className="w-full border rounded-lg px-2.5 py-1.5 text-xs" />
                </div>
                <div>
                  <label className="block text-[10px] text-gray-500 mb-1 font-medium">ソート順</label>
                  <input value={sp.sort_order}
                    onChange={(e) => setConfig({ ...config, session_properties: { ...sp, sort_order: e.target.value } })}
                    className="w-full border rounded-lg px-2.5 py-1.5 text-xs font-mono" placeholder="field_name ASC" />
                </div>
              </div>
              {/* Advanced session properties */}
              <div className="border-t pt-3">
                <div className="text-[10px] text-gray-400 uppercase tracking-wider font-semibold mb-2">Advanced</div>
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[10px] text-gray-500 mb-1 font-medium">Recovery Strategy</label>
                    <select value={sp.recovery_strategy || "fail"}
                      onChange={(e) => setConfig({ ...config, session_properties: { ...sp, recovery_strategy: e.target.value as SessionProperties["recovery_strategy"] } })}
                      className="w-full border rounded-lg px-2.5 py-1.5 text-xs">
                      {[{ v: "fail", l: "Fail" }, { v: "resume", l: "Resume" }, { v: "restart", l: "Restart" }].map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] text-gray-500 mb-1 font-medium">Target Load Type</label>
                    <select value={sp.target_load_type || "Normal"}
                      onChange={(e) => setConfig({ ...config, session_properties: { ...sp, target_load_type: e.target.value as SessionProperties["target_load_type"] } })}
                      className="w-full border rounded-lg px-2.5 py-1.5 text-xs">
                      {["Normal", "Bulk"].map((o) => <option key={o}>{o}</option>)}
                    </select>
                  </div>
                  <div className="flex items-end gap-4 pb-0.5">
                    <label className="flex items-center gap-1.5 text-xs text-gray-700 cursor-pointer">
                      <input type="checkbox" checked={sp.high_precision || false}
                        onChange={(e) => setConfig({ ...config, session_properties: { ...sp, high_precision: e.target.checked } })}
                        className="rounded w-3.5 h-3.5" />
                      <span className="text-[10px]">High Precision</span>
                    </label>
                    <label className="flex items-center gap-1.5 text-xs text-gray-700 cursor-pointer">
                      <input type="checkbox" checked={sp.unicode_mode || false}
                        onChange={(e) => setConfig({ ...config, session_properties: { ...sp, unicode_mode: e.target.checked } })}
                        className="rounded w-3.5 h-3.5" />
                      <span className="text-[10px]">Unicode</span>
                    </label>
                    <label className="flex items-center gap-1.5 text-xs text-gray-700 cursor-pointer">
                      <input type="checkbox" checked={sp.bulk_mode || false}
                        onChange={(e) => setConfig({ ...config, session_properties: { ...sp, bulk_mode: e.target.checked } })}
                        className="rounded w-3.5 h-3.5" />
                      <span className="text-[10px]">Bulk Mode</span>
                    </label>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-3 text-xs">
                <div className="flex flex-col">
                  <span className="text-[10px] text-gray-400">ログレベル</span>
                  <span className="font-medium">{sp.log_level}</span>
                </div>
                <div className="flex flex-col">
                  <span className="text-[10px] text-gray-400">Commit Interval</span>
                  <span className="font-medium">{sp.commit_interval}</span>
                </div>
                <div className="flex flex-col">
                  <span className="text-[10px] text-gray-400">Lookupキャッシュ</span>
                  <span className="font-medium">{sp.lookup_cache}</span>
                </div>
                <div className="flex flex-col">
                  <span className="text-[10px] text-gray-400">NULL処理</span>
                  <span className="font-medium">{sp.null_handling}</span>
                </div>
                <div className="flex flex-col">
                  <span className="text-[10px] text-gray-400">DTMバッファ</span>
                  <span className="font-medium">{sp.dtm_buffer_size}</span>
                </div>
                {sp.sort_order && (
                  <div className="flex flex-col">
                    <span className="text-[10px] text-gray-400">ソート順</span>
                    <span className="font-mono">{sp.sort_order}</span>
                  </div>
                )}
              </div>
              {/* Advanced session properties (view) */}
              <div className="border-t pt-3">
                <div className="text-[10px] text-gray-400 uppercase tracking-wider font-semibold mb-2">Advanced</div>
                <div className="grid grid-cols-3 gap-3 text-xs">
                  <div className="flex flex-col">
                    <span className="text-[10px] text-gray-400">Recovery Strategy</span>
                    <span className="font-medium capitalize">{sp.recovery_strategy || "fail"}</span>
                  </div>
                  <div className="flex flex-col">
                    <span className="text-[10px] text-gray-400">Target Load Type</span>
                    <span className="font-medium">{sp.target_load_type || "Normal"}</span>
                  </div>
                  <div className="flex flex-col gap-1">
                    {sp.high_precision && <span className="text-[10px] bg-purple-100 text-purple-700 px-1.5 py-0.5 rounded w-fit">High Precision</span>}
                    {sp.unicode_mode && <span className="text-[10px] bg-blue-100 text-blue-700 px-1.5 py-0.5 rounded w-fit">Unicode</span>}
                    {sp.bulk_mode && <span className="text-[10px] bg-amber-100 text-amber-700 px-1.5 py-0.5 rounded w-fit">Bulk Mode</span>}
                    {!sp.high_precision && !sp.unicode_mode && !sp.bulk_mode && <span className="text-[10px] text-gray-300">-</span>}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Error Handling detail panel */}
      {activePanel === "error_handling" && isMappingTask && (() => {
        const eh = config.error_handling || { ...DEFAULT_ERROR_HANDLING };
        const updateEH = (patch: Partial<MappingErrorHandling>) => {
          setConfig({ ...config, error_handling: { ...eh, ...patch } });
        };
        return (
          <div className="border-2 border-red-200 rounded-xl bg-red-50/30 p-4 animate-in slide-in-from-top-2">
            <div className="flex items-center gap-2 mb-3">
              <span className="w-6 h-6 rounded-lg bg-red-500 text-white flex items-center justify-center text-xs">🚨</span>
              <h4 className="text-sm font-bold text-red-800">Error Handling</h4>
            </div>
            <p className="text-[11px] text-red-600/70 mb-3 leading-relaxed bg-red-50 rounded-lg px-3 py-2">
              💡 データ連携時のエラー処理方針を定義します。<strong>Skip</strong>=エラー行を飛ばして継続、<strong>Abort</strong>=即座に中断、<strong>Error Table</strong>=エラー行を別テーブルに退避。業務要件に応じて選択してください。
            </p>
            {editing ? (
              <div className="space-y-3">
                <div>
                  <label className="block text-[10px] text-gray-500 mb-1.5 font-medium">Row Error Handling</label>
                  <div className="flex gap-3">
                    {([["skip", "Skip (スキップ)"], ["error_table", "Error Table"], ["abort", "Abort (中断)"]] as const).map(([val, label]) => (
                      <label key={val} className="flex items-center gap-1.5 text-xs cursor-pointer">
                        <input type="radio" name="row_error_handling" value={val}
                          checked={eh.row_error_handling === val}
                          onChange={() => updateEH({ row_error_handling: val })}
                          className="w-3.5 h-3.5" />
                        <span>{label}</span>
                      </label>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[10px] text-gray-500 mb-1 font-medium">Error Threshold Type</label>
                    <select value={eh.error_threshold_type}
                      onChange={(e) => updateEH({ error_threshold_type: e.target.value as MappingErrorHandling["error_threshold_type"] })}
                      className="w-full border rounded-lg px-2.5 py-1.5 text-xs">
                      <option value="count">Count (件数)</option>
                      <option value="percentage">Percentage (%)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] text-gray-500 mb-1 font-medium">Threshold Value</label>
                    <input type="number" value={eh.error_threshold_value}
                      onChange={(e) => updateEH({ error_threshold_value: Number(e.target.value) })}
                      className="w-full border rounded-lg px-2.5 py-1.5 text-xs" placeholder="0 = unlimited" />
                  </div>
                  <div>
                    <label className="block text-[10px] text-gray-500 mb-1 font-medium">Error Log Type</label>
                    <select value={eh.error_log_type}
                      onChange={(e) => updateEH({ error_log_type: e.target.value as MappingErrorHandling["error_log_type"] })}
                      className="w-full border rounded-lg px-2.5 py-1.5 text-xs">
                      <option value="flat_file">Flat File</option>
                      <option value="database">Database</option>
                      <option value="none">None</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-[10px] text-gray-500 mb-1 font-medium">Error Log Destination</label>
                  <input value={eh.error_log_destination}
                    onChange={(e) => updateEH({ error_log_destination: e.target.value })}
                    className="w-full border rounded-lg px-2.5 py-1.5 text-xs font-mono" placeholder="/opt/informatica/logs/error_IF001.log" />
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-3 text-xs">
                <div className="flex flex-col">
                  <span className="text-[10px] text-gray-400">Row Error Handling</span>
                  <span className="font-medium capitalize">{eh.row_error_handling === "error_table" ? "Error Table" : eh.row_error_handling}</span>
                </div>
                <div className="flex flex-col">
                  <span className="text-[10px] text-gray-400">Threshold</span>
                  <span className="font-medium">{eh.error_threshold_value === 0 ? "Unlimited" : `${eh.error_threshold_value} (${eh.error_threshold_type})`}</span>
                </div>
                <div className="flex flex-col">
                  <span className="text-[10px] text-gray-400">Error Log</span>
                  <span className="font-medium">{eh.error_log_type === "none" ? "None" : eh.error_log_type}</span>
                </div>
                {eh.error_log_destination && (
                  <div className="flex flex-col col-span-3">
                    <span className="text-[10px] text-gray-400">Log Destination</span>
                    <span className="font-mono text-[11px]">{eh.error_log_destination}</span>
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })()}

      {/* Parameters panel */}
      {activePanel === "parameters" && isMappingTask && (() => {
        const params: TaskParameter[] = config.parameters || [];
        const updateParams = (newParams: TaskParameter[]) => {
          setConfig({ ...config, parameters: newParams });
        };
        return (
          <div className="border-2 border-indigo-200 rounded-xl bg-indigo-50/30 p-4 animate-in slide-in-from-top-2">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-lg bg-indigo-500 text-white flex items-center justify-center text-xs">📝</span>
                <h4 className="text-sm font-bold text-indigo-800">Task Parameters ($$)</h4>
              </div>
              {editing && (
                <button
                  onClick={() => updateParams([...params, { name: "$$NewParam", type: "string", default_value: "", description: "" }])}
                  className="text-xs text-indigo-600 hover:text-indigo-800 hover:bg-indigo-100 px-2 py-1 rounded border border-dashed border-indigo-300"
                >
                  + Add Parameter
                </button>
              )}
            </div>
            <p className="text-[11px] text-indigo-600/70 mb-3 leading-relaxed bg-indigo-50 rounded-lg px-3 py-2">
              💡 タスク実行時に外部から値を渡すパラメータです。例: <code className="bg-white px-1 rounded border text-[10px]">$$BatchDate</code> で実行日をフィルタに使用、<code className="bg-white px-1 rounded border text-[10px]">$$SourceFilter</code> で抽出条件を動的変更。Taskflowからバインド可能。
            </p>
            {params.length > 0 ? (
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-b-2">
                    <th className="px-2 py-1.5 text-left text-[10px] font-medium text-gray-500 bg-gray-50">Name</th>
                    <th className="px-2 py-1.5 text-left text-[10px] font-medium text-gray-500 bg-gray-50 w-24">Type</th>
                    <th className="px-2 py-1.5 text-left text-[10px] font-medium text-gray-500 bg-gray-50">Default</th>
                    <th className="px-2 py-1.5 text-left text-[10px] font-medium text-gray-500 bg-gray-50">Description</th>
                    {editing && <th className="px-2 py-1.5 text-center text-[10px] font-medium text-gray-500 bg-gray-50 w-10"></th>}
                  </tr>
                </thead>
                <tbody>
                  {params.map((p, i) => (
                    <tr key={i} className="border-b hover:bg-white/50">
                      {editing ? (
                        <>
                          <td className="px-1.5 py-1">
                            <input value={p.name} onChange={(e) => { const np = [...params]; np[i] = { ...np[i], name: e.target.value }; updateParams(np); }}
                              className="w-full border rounded px-1.5 py-0.5 text-xs font-mono" />
                          </td>
                          <td className="px-1.5 py-1">
                            <select value={p.type} onChange={(e) => { const np = [...params]; np[i] = { ...np[i], type: e.target.value as TaskParameter["type"] }; updateParams(np); }}
                              className="w-full border rounded px-1.5 py-0.5 text-xs">
                              <option value="string">string</option>
                              <option value="date">date</option>
                              <option value="number">number</option>
                              <option value="boolean">boolean</option>
                            </select>
                          </td>
                          <td className="px-1.5 py-1">
                            <input value={p.default_value} onChange={(e) => { const np = [...params]; np[i] = { ...np[i], default_value: e.target.value }; updateParams(np); }}
                              className="w-full border rounded px-1.5 py-0.5 text-xs font-mono" />
                          </td>
                          <td className="px-1.5 py-1">
                            <input value={p.description} onChange={(e) => { const np = [...params]; np[i] = { ...np[i], description: e.target.value }; updateParams(np); }}
                              className="w-full border rounded px-1.5 py-0.5 text-xs" />
                          </td>
                          <td className="px-1 py-1 text-center">
                            <button onClick={() => updateParams(params.filter((_, j) => j !== i))}
                              className="text-red-300 hover:text-red-600 text-xs px-1">✕</button>
                          </td>
                        </>
                      ) : (
                        <>
                          <td className="px-2 py-1.5 font-mono font-medium">{p.name}</td>
                          <td className="px-2 py-1.5"><span className="bg-gray-100 text-gray-600 px-1.5 py-0.5 rounded text-[10px]">{p.type}</span></td>
                          <td className="px-2 py-1.5 font-mono text-gray-600">{p.default_value || <span className="text-gray-300">-</span>}</td>
                          <td className="px-2 py-1.5 text-gray-500">{p.description || <span className="text-gray-300">-</span>}</td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div className="text-center py-6 text-xs text-gray-400 space-y-1">
                <div className="text-2xl opacity-40">📋</div>
                <div>パラメータ未定義</div>
                {editing && <div className="text-gray-300">「+ Add Parameter」ボタンで追加できます</div>}
              </div>
            )}
          </div>
        );
      })()}

      {/* Performance Tuning panel */}
      {activePanel === "performance" && isMappingTask && (() => {
        const pt: PerformanceTuning = config.performance_tuning || { ...DEFAULT_PERFORMANCE_TUNING };
        const updatePT = (patch: Partial<PerformanceTuning>) => {
          setConfig({ ...config, performance_tuning: { ...pt, ...patch } });
        };
        return (
          <div className="border-2 border-orange-200 rounded-xl bg-orange-50/30 p-4 animate-in slide-in-from-top-2">
            <div className="flex items-center gap-2 mb-3">
              <span className="w-6 h-6 rounded-lg bg-orange-500 text-white flex items-center justify-center text-xs">🚀</span>
              <h4 className="text-sm font-bold text-orange-800">パフォーマンスチューニング</h4>
            </div>
            <p className="text-[11px] text-orange-600/70 mb-3 leading-relaxed bg-orange-50 rounded-lg px-3 py-2">
              💡 大量データ処理や性能要件がある場合に設定します。<strong>パーティション</strong>で並列読み込み、<strong>プッシュダウン</strong>でDB側に処理を委譲、<strong>バッチサイズ</strong>でI/O効率を調整。少量データなら変更不要です。
            </p>
            {editing ? (
              <div className="space-y-4">
                {/* パーティション設定 */}
                <div>
                  <div className="text-[10px] text-gray-400 uppercase tracking-wider font-semibold mb-2">パーティション設定</div>
                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[10px] text-gray-500 mb-1 font-medium">Partitioning Type</label>
                      <select value={pt.partitioning_type}
                        onChange={(e) => updatePT({ partitioning_type: e.target.value as PerformanceTuning["partitioning_type"] })}
                        className="w-full border rounded-lg px-2.5 py-1.5 text-xs">
                        {["none", "pass_through", "round_robin", "key_range", "hash"].map((o) => <option key={o} value={o}>{o}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] text-gray-500 mb-1 font-medium">Partition Count</label>
                      <input type="number" value={pt.partition_count} min={1}
                        onChange={(e) => updatePT({ partition_count: Number(e.target.value) })}
                        className="w-full border rounded-lg px-2.5 py-1.5 text-xs" />
                    </div>
                    {(pt.partitioning_type === "key_range" || pt.partitioning_type === "hash") && (
                      <div>
                        <label className="block text-[10px] text-gray-500 mb-1 font-medium">Partition Key</label>
                        <input type="text" value={pt.partition_key || ""}
                          onChange={(e) => updatePT({ partition_key: e.target.value })}
                          className="w-full border rounded-lg px-2.5 py-1.5 text-xs font-mono" placeholder="key_field_name" />
                      </div>
                    )}
                  </div>
                </div>
                {/* パイプライン */}
                <div className="border-t pt-3">
                  <div className="text-[10px] text-gray-400 uppercase tracking-wider font-semibold mb-2">パイプライン</div>
                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[10px] text-gray-500 mb-1 font-medium">Pipeline Parallelism (1-64)</label>
                      <input type="number" value={pt.pipeline_parallelism} min={1} max={64}
                        onChange={(e) => updatePT({ pipeline_parallelism: Number(e.target.value) })}
                        className="w-full border rounded-lg px-2.5 py-1.5 text-xs" />
                    </div>
                  </div>
                </div>
                {/* プッシュダウン最適化 */}
                <div className="border-t pt-3">
                  <div className="text-[10px] text-gray-400 uppercase tracking-wider font-semibold mb-2">プッシュダウン最適化</div>
                  <div className="grid grid-cols-3 gap-3">
                    <div className="flex items-end pb-0.5">
                      <label className="flex items-center gap-1.5 text-xs text-gray-700 cursor-pointer">
                        <input type="checkbox" checked={pt.pushdown_optimization}
                          onChange={(e) => updatePT({ pushdown_optimization: e.target.checked })}
                          className="rounded w-3.5 h-3.5" />
                        <span className="text-[10px]">Pushdown Optimization</span>
                      </label>
                    </div>
                    <div>
                      <label className="block text-[10px] text-gray-500 mb-1 font-medium">Pushdown Type</label>
                      <select value={pt.pushdown_type}
                        onChange={(e) => updatePT({ pushdown_type: e.target.value as PerformanceTuning["pushdown_type"] })}
                        className="w-full border rounded-lg px-2.5 py-1.5 text-xs">
                        {["none", "source", "target", "full"].map((o) => <option key={o} value={o}>{o}</option>)}
                      </select>
                    </div>
                  </div>
                </div>
                {/* キャッシュ設定 */}
                <div className="border-t pt-3">
                  <div className="text-[10px] text-gray-400 uppercase tracking-wider font-semibold mb-2">キャッシュ設定 (MB)</div>
                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[10px] text-gray-500 mb-1 font-medium">Session Cache Size</label>
                      <input type="number" value={pt.session_cache_size} min={0}
                        onChange={(e) => updatePT({ session_cache_size: Number(e.target.value) })}
                        className="w-full border rounded-lg px-2.5 py-1.5 text-xs" />
                    </div>
                    <div>
                      <label className="block text-[10px] text-gray-500 mb-1 font-medium">Index Cache Size</label>
                      <input type="number" value={pt.index_cache_size} min={0}
                        onChange={(e) => updatePT({ index_cache_size: Number(e.target.value) })}
                        className="w-full border rounded-lg px-2.5 py-1.5 text-xs" />
                    </div>
                    <div>
                      <label className="block text-[10px] text-gray-500 mb-1 font-medium">Data Cache Size</label>
                      <input type="number" value={pt.data_cache_size} min={0}
                        onChange={(e) => updatePT({ data_cache_size: Number(e.target.value) })}
                        className="w-full border rounded-lg px-2.5 py-1.5 text-xs" />
                    </div>
                  </div>
                </div>
                {/* バッチ設定 */}
                <div className="border-t pt-3">
                  <div className="text-[10px] text-gray-400 uppercase tracking-wider font-semibold mb-2">バッチ設定</div>
                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[10px] text-gray-500 mb-1 font-medium">Batch Size</label>
                      <input type="number" value={pt.batch_size} min={1}
                        onChange={(e) => updatePT({ batch_size: Number(e.target.value) })}
                        className="w-full border rounded-lg px-2.5 py-1.5 text-xs" />
                    </div>
                    <div>
                      <label className="block text-[10px] text-gray-500 mb-1 font-medium">Read Batch Size</label>
                      <input type="number" value={pt.read_batch_size} min={1}
                        onChange={(e) => updatePT({ read_batch_size: Number(e.target.value) })}
                        className="w-full border rounded-lg px-2.5 py-1.5 text-xs" />
                    </div>
                    <div>
                      <label className="block text-[10px] text-gray-500 mb-1 font-medium">Write Batch Size</label>
                      <input type="number" value={pt.write_batch_size} min={1}
                        onChange={(e) => updatePT({ write_batch_size: Number(e.target.value) })}
                        className="w-full border rounded-lg px-2.5 py-1.5 text-xs" />
                    </div>
                  </div>
                </div>
                {/* ネットワーク */}
                <div className="border-t pt-3">
                  <div className="text-[10px] text-gray-400 uppercase tracking-wider font-semibold mb-2">ネットワーク</div>
                  <div className="grid grid-cols-3 gap-3">
                    <div className="flex items-end pb-0.5">
                      <label className="flex items-center gap-1.5 text-xs text-gray-700 cursor-pointer">
                        <input type="checkbox" checked={pt.compression_enabled}
                          onChange={(e) => updatePT({ compression_enabled: e.target.checked })}
                          className="rounded w-3.5 h-3.5" />
                        <span className="text-[10px]">Compression</span>
                      </label>
                    </div>
                    <div>
                      <label className="block text-[10px] text-gray-500 mb-1 font-medium">Encryption Type</label>
                      <select value={pt.encryption_type}
                        onChange={(e) => updatePT({ encryption_type: e.target.value as PerformanceTuning["encryption_type"] })}
                        className="w-full border rounded-lg px-2.5 py-1.5 text-xs">
                        {["none", "ssl", "tls"].map((o) => <option key={o} value={o}>{o}</option>)}
                      </select>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {/* パーティション設定 (view) */}
                <div className="grid grid-cols-3 gap-3 text-xs">
                  <div className="flex flex-col">
                    <span className="text-[10px] text-gray-400">Partitioning Type</span>
                    <span className="font-medium">{pt.partitioning_type}</span>
                  </div>
                  <div className="flex flex-col">
                    <span className="text-[10px] text-gray-400">Partition Count</span>
                    <span className="font-medium">{pt.partition_count}</span>
                  </div>
                  {pt.partition_key && (
                    <div className="flex flex-col">
                      <span className="text-[10px] text-gray-400">Partition Key</span>
                      <span className="font-mono">{pt.partition_key}</span>
                    </div>
                  )}
                </div>
                {/* パイプライン (view) */}
                <div className="border-t pt-3">
                  <div className="grid grid-cols-3 gap-3 text-xs">
                    <div className="flex flex-col">
                      <span className="text-[10px] text-gray-400">Pipeline Parallelism</span>
                      <span className="font-medium">{pt.pipeline_parallelism}</span>
                    </div>
                  </div>
                </div>
                {/* プッシュダウン (view) */}
                <div className="border-t pt-3">
                  <div className="grid grid-cols-3 gap-3 text-xs">
                    <div className="flex flex-col">
                      <span className="text-[10px] text-gray-400">Pushdown Optimization</span>
                      <span className="font-medium">{pt.pushdown_optimization ? "有効" : "無効"}</span>
                    </div>
                    <div className="flex flex-col">
                      <span className="text-[10px] text-gray-400">Pushdown Type</span>
                      <span className="font-medium">{pt.pushdown_type}</span>
                    </div>
                  </div>
                </div>
                {/* キャッシュ (view) */}
                <div className="border-t pt-3">
                  <div className="text-[10px] text-gray-400 uppercase tracking-wider font-semibold mb-2">キャッシュ (MB)</div>
                  <div className="grid grid-cols-3 gap-3 text-xs">
                    <div className="flex flex-col">
                      <span className="text-[10px] text-gray-400">Session Cache</span>
                      <span className="font-medium">{pt.session_cache_size}</span>
                    </div>
                    <div className="flex flex-col">
                      <span className="text-[10px] text-gray-400">Index Cache</span>
                      <span className="font-medium">{pt.index_cache_size}</span>
                    </div>
                    <div className="flex flex-col">
                      <span className="text-[10px] text-gray-400">Data Cache</span>
                      <span className="font-medium">{pt.data_cache_size}</span>
                    </div>
                  </div>
                </div>
                {/* バッチ (view) */}
                <div className="border-t pt-3">
                  <div className="text-[10px] text-gray-400 uppercase tracking-wider font-semibold mb-2">バッチ設定</div>
                  <div className="grid grid-cols-3 gap-3 text-xs">
                    <div className="flex flex-col">
                      <span className="text-[10px] text-gray-400">Batch Size</span>
                      <span className="font-medium">{pt.batch_size}</span>
                    </div>
                    <div className="flex flex-col">
                      <span className="text-[10px] text-gray-400">Read Batch</span>
                      <span className="font-medium">{pt.read_batch_size}</span>
                    </div>
                    <div className="flex flex-col">
                      <span className="text-[10px] text-gray-400">Write Batch</span>
                      <span className="font-medium">{pt.write_batch_size}</span>
                    </div>
                  </div>
                </div>
                {/* ネットワーク (view) */}
                <div className="border-t pt-3">
                  <div className="text-[10px] text-gray-400 uppercase tracking-wider font-semibold mb-2">ネットワーク</div>
                  <div className="grid grid-cols-3 gap-3 text-xs">
                    <div className="flex flex-col">
                      <span className="text-[10px] text-gray-400">Compression</span>
                      <span className="font-medium">{pt.compression_enabled ? "有効" : "無効"}</span>
                    </div>
                    <div className="flex flex-col">
                      <span className="text-[10px] text-gray-400">Encryption</span>
                      <span className="font-medium">{pt.encryption_type}</span>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {/* Mapplets panel */}
      {activePanel === "mapplets" && isMappingTask && (() => {
        const mapplets: MappletDefinition[] = config.mapplets || [];
        const updateMapplets = (newMapplets: MappletDefinition[]) => {
          setConfig({ ...config, mapplets: newMapplets });
        };
        const newMapplet: MappletDefinition = {
          mapplet_name: "NewMapplet",
          description: "",
          input_ports: [{ name: "in1", type: "string" }],
          output_ports: [{ name: "out1", type: "string" }],
          transformations: [],
          reuse_scope: "local",
          version: "1.0",
        };
        return (
          <div className="border-2 border-teal-200 rounded-xl bg-teal-50/30 p-4 animate-in slide-in-from-top-2">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-lg bg-teal-500 text-white flex items-center justify-center text-xs">🧩</span>
                <h4 className="text-sm font-bold text-teal-800">マップレット</h4>
              </div>
              <p className="text-[11px] text-teal-600/70 leading-relaxed bg-teal-50 rounded-lg px-3 py-2 mb-3">
                💡 複数マッピングで共通利用する変換ロジックを「マップレット」として定義できます。例: 住所正規化、電話番号フォーマット変換など。<strong>shared</strong>スコープにすると他のマッピングからも再利用可能です。
              </p>
              {editing && (
                <button
                  onClick={() => updateMapplets([...mapplets, { ...newMapplet }])}
                  className="text-xs text-teal-600 hover:text-teal-800 hover:bg-teal-100 px-2 py-1 rounded border border-dashed border-teal-300"
                >
                  + Add Mapplet
                </button>
              )}
            </div>
            {mapplets.length > 0 ? (
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-b-2">
                    <th className="px-2 py-1.5 text-left text-[10px] font-medium text-gray-500 bg-gray-50">Name</th>
                    <th className="px-2 py-1.5 text-left text-[10px] font-medium text-gray-500 bg-gray-50">Description</th>
                    <th className="px-2 py-1.5 text-center text-[10px] font-medium text-gray-500 bg-gray-50 w-20">Input Ports</th>
                    <th className="px-2 py-1.5 text-center text-[10px] font-medium text-gray-500 bg-gray-50 w-20">Output Ports</th>
                    <th className="px-2 py-1.5 text-center text-[10px] font-medium text-gray-500 bg-gray-50 w-20">Scope</th>
                    {editing && <th className="px-2 py-1.5 text-center text-[10px] font-medium text-gray-500 bg-gray-50 w-10"></th>}
                  </tr>
                </thead>
                <tbody>
                  {mapplets.map((m, i) => (
                    <tr key={i} className="border-b hover:bg-white/50">
                      {editing ? (
                        <>
                          <td className="px-1.5 py-1">
                            <input value={m.mapplet_name} onChange={(e) => { const nm = [...mapplets]; nm[i] = { ...nm[i], mapplet_name: e.target.value }; updateMapplets(nm); }}
                              className="w-full border rounded px-1.5 py-0.5 text-xs font-mono" />
                          </td>
                          <td className="px-1.5 py-1">
                            <input value={m.description} onChange={(e) => { const nm = [...mapplets]; nm[i] = { ...nm[i], description: e.target.value }; updateMapplets(nm); }}
                              className="w-full border rounded px-1.5 py-0.5 text-xs" />
                          </td>
                          <td className="px-1.5 py-1 text-center">
                            <div className="flex items-center justify-center gap-1">
                              <button onClick={() => {
                                const nm = [...mapplets];
                                nm[i] = { ...nm[i], input_ports: [...nm[i].input_ports, { name: `in${nm[i].input_ports.length + 1}`, type: "string" }] };
                                updateMapplets(nm);
                              }} className="text-teal-500 hover:text-teal-700 text-[10px]">+</button>
                              <span className="font-medium">{m.input_ports.length}</span>
                              <button onClick={() => {
                                if (m.input_ports.length <= 1) return;
                                const nm = [...mapplets];
                                nm[i] = { ...nm[i], input_ports: nm[i].input_ports.slice(0, -1) };
                                updateMapplets(nm);
                              }} className="text-red-400 hover:text-red-600 text-[10px]">-</button>
                            </div>
                          </td>
                          <td className="px-1.5 py-1 text-center">
                            <div className="flex items-center justify-center gap-1">
                              <button onClick={() => {
                                const nm = [...mapplets];
                                nm[i] = { ...nm[i], output_ports: [...nm[i].output_ports, { name: `out${nm[i].output_ports.length + 1}`, type: "string" }] };
                                updateMapplets(nm);
                              }} className="text-teal-500 hover:text-teal-700 text-[10px]">+</button>
                              <span className="font-medium">{m.output_ports.length}</span>
                              <button onClick={() => {
                                if (m.output_ports.length <= 1) return;
                                const nm = [...mapplets];
                                nm[i] = { ...nm[i], output_ports: nm[i].output_ports.slice(0, -1) };
                                updateMapplets(nm);
                              }} className="text-red-400 hover:text-red-600 text-[10px]">-</button>
                            </div>
                          </td>
                          <td className="px-1.5 py-1">
                            <select value={m.reuse_scope} onChange={(e) => { const nm = [...mapplets]; nm[i] = { ...nm[i], reuse_scope: e.target.value as MappletDefinition["reuse_scope"] }; updateMapplets(nm); }}
                              className="w-full border rounded px-1.5 py-0.5 text-xs">
                              <option value="local">local</option>
                              <option value="shared">shared</option>
                            </select>
                          </td>
                          <td className="px-1 py-1 text-center">
                            <button onClick={() => updateMapplets(mapplets.filter((_, j) => j !== i))}
                              className="text-red-300 hover:text-red-600 text-xs px-1">✕</button>
                          </td>
                        </>
                      ) : (
                        <>
                          <td className="px-2 py-1.5 font-mono font-medium">{m.mapplet_name}</td>
                          <td className="px-2 py-1.5 text-gray-500">{m.description || <span className="text-gray-300">-</span>}</td>
                          <td className="px-2 py-1.5 text-center">
                            <span className="bg-blue-100 text-blue-700 px-1.5 py-0.5 rounded text-[10px]">{m.input_ports.length}</span>
                          </td>
                          <td className="px-2 py-1.5 text-center">
                            <span className="bg-green-100 text-green-700 px-1.5 py-0.5 rounded text-[10px]">{m.output_ports.length}</span>
                          </td>
                          <td className="px-2 py-1.5 text-center">
                            <span className={`px-1.5 py-0.5 rounded text-[10px] ${m.reuse_scope === "shared" ? "bg-purple-100 text-purple-700" : "bg-gray-100 text-gray-600"}`}>{m.reuse_scope}</span>
                          </td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div className="text-center py-6 text-xs text-gray-400 space-y-1">
                <div className="text-2xl opacity-40">🧩</div>
                <div>マップレット未定義</div>
                {editing && <div className="text-gray-300">「+ Add Mapplet」ボタンで追加できます</div>}
              </div>
            )}
          </div>
        );
      })()}
    </div>
  );
}

// --- Add task modal ---
function AddTaskModal({
  designDocId,
  onClose,
  onCreated,
  onMessage,
}: {
  designDocId: string;
  onClose: () => void;
  onCreated: (task: TaskDesign) => void;
  onMessage: (msg: string) => void;
}) {
  const [form, setForm] = useState({
    task_name: "",
    task_type: "mapping" as IICSTaskType,
    task_description: "",
  });
  const [saving, setSaving] = useState(false);

  const handleCreate = async () => {
    if (!form.task_name) { onMessage("タスク名を入力してください"); return; }
    setSaving(true);
    try {
      const task = await apiClient<TaskDesign>(`/api/design/${designDocId}/tasks`, {
        method: "POST",
        body: JSON.stringify(form),
      });
      onCreated(task);
    } catch (err) {
      onMessage(err instanceof Error ? err.message : "作成エラー");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30">
      <div className="bg-white rounded-xl shadow-xl p-5 w-[440px]">
        <h3 className="text-sm font-bold text-gray-800 mb-3">タスク追加</h3>
        <div className="space-y-2">
          <div>
            <label className="block text-[10px] text-gray-500 mb-0.5">タスク種別</label>
            <select value={form.task_type} onChange={(e) => setForm({ ...form, task_type: e.target.value as IICSTaskType })}
              className="w-full border rounded px-2 py-1.5 text-sm">
              {Object.entries(TASK_TYPE_LABELS).map(([k, v]) => (
                <option key={k} value={k}>{TASK_TYPE_ICONS[k as IICSTaskType]} {v}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[10px] text-gray-500 mb-0.5">タスク名 (IICS上の名前)</label>
            <input value={form.task_name} onChange={(e) => setForm({ ...form, task_name: e.target.value })}
              className="w-full border rounded px-2 py-1.5 text-sm font-mono" placeholder="m_IF001_Account" />
          </div>
          <div>
            <label className="block text-[10px] text-gray-500 mb-0.5">説明</label>
            <input value={form.task_description} onChange={(e) => setForm({ ...form, task_description: e.target.value })}
              className="w-full border rounded px-2 py-1.5 text-sm" placeholder="処理内容の説明" />
          </div>
        </div>
        <div className="flex justify-end gap-2 mt-4">
          <button onClick={onClose} className="px-3 py-1.5 text-xs text-gray-600 border rounded-lg hover:bg-gray-50">キャンセル</button>
          <button onClick={handleCreate} disabled={saving} className="px-3 py-1.5 text-xs bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50">
            {saving ? "作成中..." : "作成"}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════
   ExpressionFieldEditor — フィールド単位のExpression変換エディタ
   IICSのExpressionトランスフォーメーションをポート単位で表示・編集
   ═══════════════════════════════════════════════════════════════ */

const EXPRESSION_OUTPUT_TYPES = [
  "string", "integer", "bigint", "decimal", "double", "date", "datetime", "boolean", "text",
];

function ExpressionFieldEditor({
  fields,
  editing,
  transformName,
  transformDesc,
  onUpdateFields,
  onUpdateMeta,
  legacyLogic,
  mappings,
}: {
  fields: ExpressionField[];
  editing: boolean;
  transformName: string;
  transformDesc: string;
  onUpdateFields: (fields: ExpressionField[]) => void;
  onUpdateMeta: (name: string, desc: string) => void;
  legacyLogic?: string;
  mappings?: FieldMapping[];
}) {
  // フィールドリスト解決の優先順位:
  // 1. expression_fields が存在 → そのまま使う
  // 2. legacyLogic が存在 → パースして変換
  // 3. mappings が存在 → フィールドマッピングから自動生成
  const displayFields: ExpressionField[] = fields.length > 0
    ? fields
    : legacyLogic
      ? parseLegacyLogic(legacyLogic)
      : mappings && mappings.length > 0
        ? generateFieldsFromMappings(mappings)
        : [];

  const updateField = (idx: number, updates: Partial<ExpressionField>) => {
    const nf = [...displayFields];
    nf[idx] = { ...nf[idx], ...updates };
    onUpdateFields(nf);
  };

  const addField = () => {
    onUpdateFields([
      ...displayFields,
      { output_field: "", output_type: "string", expression: "", is_passthrough: false },
    ]);
  };

  const removeField = (idx: number) => {
    onUpdateFields(displayFields.filter((_, i) => i !== idx));
  };

  const passthroughCount = displayFields.filter((f) => f.is_passthrough).length;
  const expressionCount = displayFields.filter((f) => !f.is_passthrough && f.expression).length;

  return (
    <div className="space-y-3">
      {/* 名前・説明（編集モード） */}
      {editing && (
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-[10px] text-gray-500 mb-0.5 font-medium">名前</label>
            <input value={transformName} onChange={(e) => onUpdateMeta(e.target.value, transformDesc)}
              className="w-full border rounded-lg px-2.5 py-1.5 text-xs font-mono" />
          </div>
          <div>
            <label className="block text-[10px] text-gray-500 mb-0.5 font-medium">説明</label>
            <input value={transformDesc} onChange={(e) => onUpdateMeta(transformName, e.target.value)}
              className="w-full border rounded-lg px-2.5 py-1.5 text-xs" />
          </div>
        </div>
      )}

      {/* ポート一覧 サマリー */}
      {!editing && displayFields.length > 0 && (
        <div className="flex gap-3 text-[10px] text-gray-500">
          <span>全{displayFields.length}ポート</span>
          {expressionCount > 0 && <span className="text-purple-600 font-medium">🔣 変換: {expressionCount}件</span>}
          {passthroughCount > 0 && <span>変換なし: {passthroughCount}件</span>}
        </div>
      )}

      {/* フィールド単位のテーブル */}
      {displayFields.length > 0 ? (
        <div className="border rounded-lg overflow-hidden">
          {/* テーブルヘッダー */}
          <div className="grid grid-cols-12 gap-0 bg-gray-100 border-b text-[10px] font-semibold text-gray-500 uppercase tracking-wider">
            <div className="col-span-2 px-3 py-2 border-r">入力フィールド</div>
            <div className="col-span-5 px-3 py-2 border-r">式 (Expression)</div>
            <div className="col-span-3 px-3 py-2 border-r">出力フィールド</div>
            <div className="col-span-1 px-2 py-2 border-r">出力型</div>
            <div className="col-span-1 px-2 py-2">{editing ? "操作" : ""}</div>
          </div>

          {/* フィールド行 */}
          {displayFields.map((f, i) => {
            const hasExpr = !f.is_passthrough && !!f.expression;
            return (
              <div
                key={i}
                className={`grid grid-cols-12 gap-0 border-b last:border-b-0 ${
                  hasExpr ? "bg-purple-50/30" : "bg-white"
                } ${editing ? "" : "hover:bg-amber-50/30"}`}
              >
                {/* 入力フィールド */}
                <div className="col-span-2 px-3 py-1.5 border-r flex items-center">
                  {editing ? (
                    <input
                      value={(f.input_fields || []).join(", ")}
                      onChange={(e) => updateField(i, { input_fields: e.target.value.split(",").map((s) => s.trim()).filter(Boolean) })}
                      className="w-full border rounded px-1.5 py-1 text-[11px] font-mono"
                      placeholder="source_field"
                    />
                  ) : (
                    <code className="text-[11px] font-mono text-blue-700">
                      {(f.input_fields && f.input_fields.length > 0) ? f.input_fields.join(", ") : f.output_field}
                    </code>
                  )}
                </div>

                {/* 式 */}
                <div className="col-span-5 px-3 py-1.5 border-r flex items-center">
                  {editing ? (
                    <input
                      value={f.expression}
                      onChange={(e) => updateField(i, { expression: e.target.value, is_passthrough: !e.target.value })}
                      className="w-full border rounded px-1.5 py-1 text-[11px] font-mono"
                      placeholder="例: TO_DATE(field, 'YYYY-MM-DD')  ※空欄＝変換なし"
                    />
                  ) : hasExpr ? (
                    <code className="text-[11px] font-mono text-purple-700">{f.expression}</code>
                  ) : (
                    <span className="text-[10px] text-gray-300">— 変換なし（そのまま出力）</span>
                  )}
                </div>

                {/* 出力フィールド */}
                <div className="col-span-3 px-3 py-1.5 border-r flex items-center gap-1">
                  {editing ? (
                    <input
                      value={f.output_field}
                      onChange={(e) => updateField(i, { output_field: e.target.value })}
                      className="w-full border rounded px-1.5 py-1 text-[11px] font-mono"
                      placeholder="output_field"
                    />
                  ) : (
                    <>
                      {hasExpr && <span className="text-amber-500 text-[10px]">→</span>}
                      <code className={`text-[11px] font-mono ${hasExpr ? "font-semibold text-green-700" : "text-gray-600"}`}>{f.output_field}</code>
                    </>
                  )}
                </div>

                {/* 出力型 */}
                <div className="col-span-1 px-2 py-1.5 border-r flex items-center">
                  {editing ? (
                    <select
                      value={f.output_type}
                      onChange={(e) => updateField(i, { output_type: e.target.value })}
                      className="w-full border rounded px-1 py-1 text-[10px] font-mono bg-white"
                    >
                      {EXPRESSION_OUTPUT_TYPES.map((t) => (
                        <option key={t} value={t}>{t}</option>
                      ))}
                    </select>
                  ) : (
                    <span className="text-[10px] font-mono text-gray-400">{f.output_type}</span>
                  )}
                </div>

                {/* 操作 */}
                <div className="col-span-1 px-2 py-1.5 flex items-center justify-center">
                  {editing && (
                    <button
                      onClick={() => removeField(i)}
                      className="text-[10px] text-red-300 hover:text-red-500"
                    >
                      ✕
                    </button>
                  )}
                </div>
              </div>
            );
          })}

          {/* フィールド追加ボタン（編集モード） */}
          {editing && (
            <div className="px-3 py-2 bg-gray-50 border-t">
              <button
                onClick={addField}
                className="text-[10px] text-purple-500 hover:text-purple-700 font-medium"
              >
                + ポート追加
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="text-center py-6">
          <div className="text-2xl mb-1">🔣</div>
          <p className="text-xs text-gray-400">ポート未定義</p>
          {editing && (
            <button onClick={addField} className="mt-2 text-[10px] text-purple-500 hover:text-purple-700 font-medium px-3 py-1 border border-purple-200 rounded-lg hover:bg-purple-50">
              + ポートを追加
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** レガシーの logic 文字列を ExpressionField[] に変換 */
function parseLegacyLogic(logic: string): ExpressionField[] {
  if (!logic) return [];
  return logic.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--")).map((line) => {
    const trimmed = line.trim();
    if (trimmed.includes("→")) {
      const [expr, output] = trimmed.split("→").map((s) => s.trim());
      let outputType = "string";
      if (expr.startsWith("TO_DATE") || expr.startsWith("TO_TIMESTAMP")) outputType = "date";
      else if (expr.startsWith("TO_DECIMAL") || expr.startsWith("TO_NUMBER")) outputType = "decimal";
      else if (expr.startsWith("TO_INTEGER") || expr.startsWith("TO_INT")) outputType = "integer";
      // 式から入力フィールド名を抽出（文字列リテラル・関数名・キーワードを除外）
      const exprNoStrings = expr.replace(/'[^']*'/g, ""); // 文字列リテラル除去
      const FUNC_NAMES = new Set(["TO_DATE","TO_CHAR","TO_DECIMAL","TO_NUMBER","TO_INTEGER","TO_INT","TO_TIMESTAMP","ISNULL","IIF","LTRIM","RTRIM","TRIM","LOWER","UPPER","CONCAT","REPLACECHR","SUBSTR","LENGTH","ABS","ROUND","TRUNC","DECODE","LPAD","RPAD","NVL","COALESCE","AND","OR","NOT","TRUE","FALSE","NULL"]);
      const identifiers = exprNoStrings.match(/\b[A-Za-z_]\w*\b/g) || [];
      const inputFields = [...new Set(identifiers.filter(id => !FUNC_NAMES.has(id.toUpperCase()) && !/^\d/.test(id) && id.length > 1))];
      return {
        output_field: output,
        output_type: outputType,
        expression: expr,
        input_fields: inputFields,
        is_passthrough: false,
      };
    }
    return {
      output_field: trimmed,
      output_type: "string",
      expression: "",
      is_passthrough: true,
    };
  });
}

/** フィールドマッピングから ExpressionField[] を自動生成 */
function generateFieldsFromMappings(mappings: FieldMapping[]): ExpressionField[] {
  return mappings
    .filter((m) => m.target_field_name && !m.target_field_name.includes("未マッピング") && !m.source_field_name.includes("未マッピング"))
    .map((m) => {
      const targetType = guessOutputType(m.target_field_type, m.source_field_type);

      // transformation_logic がある場合はそれを式として使用（typeに関係なく）
      if (m.transformation_logic && m.transformation_logic.trim()) {
        return {
          output_field: m.target_field_name,
          output_type: targetType,
          expression: m.transformation_logic.trim(),
          input_fields: [m.source_field_name],
          description: m.notes || undefined,
          is_passthrough: false,
        };
      }

      // ソースとターゲットの型が異なる場合は型変換式を推定
      if (m.source_field_type && m.target_field_type && needsTypeConversion(m.source_field_type, m.target_field_type)) {
        return {
          output_field: m.target_field_name,
          output_type: targetType,
          expression: generateTypeConversion(m.source_field_name, m.source_field_type, m.target_field_type),
          input_fields: [m.source_field_name],
          is_passthrough: false,
        };
      }

      // 同名・同型 → パススルー
      return {
        output_field: m.target_field_name,
        output_type: targetType,
        expression: "",
        input_fields: [m.source_field_name],
        is_passthrough: true,
      };
    });
}

function guessOutputType(targetType: string | null, sourceType: string | null): string {
  const t = (targetType || sourceType || "string").toLowerCase();
  if (t.includes("int")) return "integer";
  if (t.includes("decimal") || t.includes("numeric") || t.includes("number") || t.includes("float") || t.includes("double") || t.includes("currency")) return "decimal";
  if (t.includes("date") && t.includes("time")) return "datetime";
  if (t.includes("date")) return "date";
  if (t.includes("bool")) return "boolean";
  if (t.includes("text") || t.includes("clob")) return "text";
  return "string";
}

function needsTypeConversion(sourceType: string, targetType: string): boolean {
  const s = sourceType.toLowerCase();
  const t = targetType.toLowerCase();
  if (s === t) return false;
  // 文字列→数値 or 数値→文字列
  const isStrS = s.includes("char") || s.includes("string") || s.includes("text") || s === "id";
  const isStrT = t.includes("char") || t.includes("string") || t.includes("text");
  const isNumS = s.includes("int") || s.includes("decimal") || s.includes("number") || s.includes("float") || s.includes("double") || s.includes("currency");
  const isNumT = t.includes("int") || t.includes("decimal") || t.includes("number") || t.includes("float") || t.includes("double");
  const isDateS = s.includes("date") || s.includes("time");
  const isDateT = t.includes("date") || t.includes("time");
  if (isStrS && isNumT) return true;
  if (isNumS && isStrT) return true;
  if (isStrS && isDateT) return true;
  if (isDateS && isStrT) return true;
  if (isNumS && isDateT) return true;
  return false;
}

function generateTypeConversion(fieldName: string, sourceType: string, targetType: string): string {
  const s = sourceType.toLowerCase();
  const t = targetType.toLowerCase();
  const isDateT = t.includes("date") || t.includes("time");
  const isNumT = t.includes("int") || t.includes("decimal") || t.includes("number") || t.includes("float") || t.includes("double");
  const isStrT = t.includes("char") || t.includes("string") || t.includes("text");
  const isDateS = s.includes("date") || s.includes("time");

  if (isDateT && !isDateS) return `TO_DATE(${fieldName}, 'YYYY-MM-DD')`;
  if (isNumT && t.includes("int")) return `TO_INTEGER(${fieldName})`;
  if (isNumT) return `TO_DECIMAL(${fieldName})`;
  if (isStrT && isDateS) return `TO_CHAR(${fieldName}, 'YYYY-MM-DD HH24:MI:SS')`;
  if (isStrT) return `TO_CHAR(${fieldName})`;
  return fieldName;
}
