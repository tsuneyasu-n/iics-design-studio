"use client";

import { useEffect, useState, useRef, useCallback } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { apiClient, getApiBase } from "@/lib/api";
import { InterfaceData } from "@/types/interface";
import { HearingForm } from "@/types/hearing";
import { DesignDocument, FieldMapping, IntegrationPattern } from "@/types/design";
import MermaidEditor from "@/components/patterns/MermaidEditor";
import TaskDesignTab from "@/components/design/TaskDesignTab";
import TaskflowDesignTab from "@/components/design/TaskflowDesignTab";
import { TaskDesign, TaskflowDesign, TaskflowStep, TASK_TYPE_ICONS, TASK_TYPE_LABELS, IICSTaskType } from "@/types/design";

const PROCESSING_METHOD_LABELS: Record<string, string> = {
  full_replace: "洗替（全件入替）",
  differential: "差分更新",
  append: "追記",
};

export default function DesignPage() {
  const params = useParams();
  const id = params.id as string;
  const [iface, setIface] = useState<InterfaceData | null>(null);
  const [hearingForm, setHearingForm] = useState<HearingForm | null>(null);
  const [doc, setDoc] = useState<DesignDocument | null>(null);
  const [pattern, setPattern] = useState<IntegrationPattern | null>(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [message, setMessage] = useState("");
  const [activeTab, setActiveTab] = useState<"overview" | "tasks" | "taskflow">("overview");
  const [testSpec, setTestSpec] = useState<{fields: {source_field: string; target_field: string; source_type: string; target_type: string; is_required: boolean; is_key: boolean; test_cases: {case: string; description: string; test_value: string; expected: string}[]}[]} | null>(null);
  const [fullTestSpec, setFullTestSpec] = useState<any>(null);
  const [testLoading, setTestLoading] = useState(false);
  const [expandedFields, setExpandedFields] = useState<Set<string>>(new Set());
  const [editingMapping, setEditingMapping] = useState<Record<string, Partial<FieldMapping>>>({});
  const [aiAvailable, setAiAvailable] = useState(false);
  const [aiSuggesting, setAiSuggesting] = useState(false);
  const [aiSuggestions, setAiSuggestions] = useState<{source_field: string; target_field: string | null; confidence: number; transformation_logic: string; reason: string}[]>([]);
  const [shareTokens, setShareTokens] = useState<{source?: {token: string; share_url: string; label: string | null; last_accessed_at: string | null}; target?: {token: string; share_url: string; label: string | null; last_accessed_at: string | null}} | null>(null);
  const [showSharePanel, setShowSharePanel] = useState(false);
  const [shareGenerating, setShareGenerating] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);
  const mermaidRef = useRef<HTMLDivElement>(null);
  const [editingDiagram, setEditingDiagram] = useState(false);
  const [diagramCode, setDiagramCode] = useState("");
  const [savingDiagram, setSavingDiagram] = useState(false);
  const [overviewTasks, setOverviewTasks] = useState<TaskDesign[]>([]);
  const [overviewTaskflow, setOverviewTaskflow] = useState<TaskflowDesign | null>(null);

  useEffect(() => {
    Promise.all([
      apiClient<InterfaceData>(`/api/interfaces/${id}`),
      apiClient<HearingForm>(`/api/hearing/by-interface/${id}`).catch(() => null),
      apiClient<DesignDocument>(`/api/design/by-interface/${id}`).catch(() => null),
    ])
      .then(([ifaceData, formData, docData]) => {
        setIface(ifaceData);
        setHearingForm(formData);
        setDoc(docData);
        // AI利用可否チェック
        apiClient<{available: boolean}>("/api/design/ai-status")
          .then((res) => setAiAvailable(res.available))
          .catch(() => setAiAvailable(false));
        // 共有トークン取得
        if (docData) {
          apiClient<{token: string; share_url: string; role: string; label: string | null; last_accessed_at: string | null}[]>(`/api/share/tokens/${docData.id}`)
            .then((tokens) => {
              const src = tokens.find(t => t.role === "source");
              const tgt = tokens.find(t => t.role === "target");
              if (src || tgt) setShareTokens({ source: src, target: tgt });
            })
            .catch(() => null);
        }
        // パターン取得
        if (ifaceData) {
          apiClient<IntegrationPattern>(
            `/api/patterns/${ifaceData.source_system_type}/${ifaceData.target_system_type}`
          )
            .then(setPattern)
            .catch(() => null);
        }
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [id]);

  // Mermaid図のレンダリング
  const renderMermaid = useCallback(async () => {
    const diagram = doc?.mermaid_diagram || pattern?.mermaid;
    if (!diagram || !mermaidRef.current) return;
    try {
      const mermaid = (await import("mermaid")).default;
      mermaid.initialize({ startOnLoad: false, theme: "default", securityLevel: "loose" });
      const { svg } = await mermaid.render("mermaid-diagram", diagram);
      if (mermaidRef.current) {
        mermaidRef.current.innerHTML = svg;
      }
    } catch (err) {
      console.error("Mermaid render error:", err);
    }
  }, [doc?.mermaid_diagram, pattern?.mermaid]);

  useEffect(() => {
    if (activeTab === "overview") {
      // 少し遅延させてDOMが準備完了してからレンダリング
      const timer = setTimeout(renderMermaid, 100);
      // タスク・Taskflowデータも取得して概要に表示
      if (doc) {
        apiClient<TaskDesign[]>(`/api/design/${doc.id}/tasks`).then(setOverviewTasks).catch(() => setOverviewTasks([]));
        apiClient<TaskflowDesign | null>(`/api/design/${doc.id}/taskflow`).then(setOverviewTaskflow).catch(() => setOverviewTaskflow(null));
      }
      return () => clearTimeout(timer);
    }
  }, [activeTab, renderMermaid, doc?.id]);

  async function handleGenerate() {
    if (!iface || !hearingForm) return;
    setGenerating(true);
    setMessage("");
    try {
      const newDoc = await apiClient<DesignDocument>("/api/design/generate", {
        method: "POST",
        body: JSON.stringify({
          interface_id: iface.id,
          hearing_form_id: hearingForm.id,
        }),
      });
      setDoc(newDoc);
      setMessage("設計書を自動生成しました");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "エラーが発生しました");
    } finally {
      setGenerating(false);
    }
  }

  function handleExport() {
    if (!doc) return;
    window.open(`${getApiBase()}/api/design/export/${doc.id}`, "_blank");
  }

  // データフロー図の編集開始
  function startEditDiagram() {
    const currentCode = doc?.mermaid_diagram || pattern?.mermaid || "";
    setDiagramCode(currentCode);
    setEditingDiagram(true);
  }

  // データフロー図の保存
  async function saveDiagram() {
    if (!doc) return;
    setSavingDiagram(true);
    try {
      await apiClient(`/api/design/${doc.id}/mermaid`, {
        method: "PUT",
        body: JSON.stringify({ mermaid_diagram: diagramCode }),
      });
      setDoc({ ...doc, mermaid_diagram: diagramCode });
      setEditingDiagram(false);
      setMessage("データフロー図を保存しました");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "保存エラー");
    } finally {
      setSavingDiagram(false);
    }
  }

  // パターン取り込み機能は廃止（設計書は個別の詳細設計を記載するため）

  async function handleRegenerateMappings() {
    if (!doc) return;
    setGenerating(true);
    setMessage("");
    try {
      const updated = await apiClient<DesignDocument>(`/api/design/${doc.id}/regenerate-mappings`, {
        method: "POST",
      });
      setDoc(updated);
      setActiveTab("tasks");
      setMessage("フィールド定義からマッピングを自動生成しました");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "マッピング生成エラー");
    } finally {
      setGenerating(false);
    }
  }

  async function handleSaveMappings() {
    if (!doc) return;
    const updatedMappings = doc.mappings.map((m) => {
      const edit = editingMapping[m.id];
      return {
        source_field_name: edit?.source_field_name ?? m.source_field_name,
        source_field_type: edit?.source_field_type ?? m.source_field_type,
        source_field_length: edit?.source_field_length ?? m.source_field_length,
        source_field_precision: edit?.source_field_precision ?? m.source_field_precision,
        target_field_name: edit?.target_field_name ?? m.target_field_name,
        target_field_type: edit?.target_field_type ?? m.target_field_type,
        target_field_length: edit?.target_field_length ?? m.target_field_length,
        target_field_precision: edit?.target_field_precision ?? m.target_field_precision,
        transformation_logic: edit?.transformation_logic ?? m.transformation_logic,
        transformation_type: edit?.transformation_type ?? m.transformation_type,
        is_key_field: edit?.is_key_field ?? m.is_key_field,
        notes: edit?.notes ?? m.notes,
      };
    });

    try {
      const updated = await apiClient<DesignDocument>(`/api/design/${doc.id}/mappings`, {
        method: "PUT",
        body: JSON.stringify({ mappings: updatedMappings }),
      });
      setDoc(updated);
      setEditingMapping({});
      setMessage("マッピング定義を保存しました");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "エラーが発生しました");
    }
  }

  function handleMoveMapping(index: number, direction: "up" | "down") {
    if (!doc) return;
    const newIndex = direction === "up" ? index - 1 : index + 1;
    if (newIndex < 0 || newIndex >= doc.mappings.length) return;
    const newMappings = [...doc.mappings];
    [newMappings[index], newMappings[newIndex]] = [newMappings[newIndex], newMappings[index]];
    // display_orderを振り直す
    newMappings.forEach((m, i) => { m.display_order = i + 1; });
    setDoc({ ...doc, mappings: newMappings });
  }

  function handleAddMapping() {
    if (!doc) return;
    const newMapping: FieldMapping = {
      id: `new_${Date.now()}`,
      display_order: doc.mappings.length + 1,
      source_field_name: "",
      source_field_type: null,
      source_field_length: null,
      source_field_precision: null,
      target_field_name: "",
      target_field_type: null,
      target_field_length: null,
      target_field_precision: null,
      transformation_logic: null,
      transformation_type: "direct",
      is_key_field: 0,
      is_required: 0,
      notes: null,
    };
    setDoc({ ...doc, mappings: [...doc.mappings, newMapping] });
  }

  function handleDeleteMapping(index: number) {
    if (!doc) return;
    const newMappings = doc.mappings.filter((_, i) => i !== index);
    newMappings.forEach((m, i) => { m.display_order = i + 1; });
    setDoc({ ...doc, mappings: newMappings });
  }

  function handleCopyMapping(mappingId: string) {
    const m = doc?.mappings.find((x) => x.id === mappingId);
    if (!m) return;
    const edit = editingMapping[mappingId] || {};
    setEditingMapping((prev) => ({
      ...prev,
      [mappingId]: {
        ...edit,
        target_field_name: edit.source_field_name ?? m.source_field_name,
        target_field_type: edit.source_field_type ?? m.source_field_type,
        target_field_length: edit.source_field_length ?? m.source_field_length,
        target_field_precision: edit.source_field_precision ?? m.source_field_precision,
      },
    }));
  }

  async function handleAiSuggest() {
    if (!doc) return;
    setAiSuggesting(true);
    setMessage("");
    try {
      const res = await apiClient<{suggestions: typeof aiSuggestions}>(`/api/design/${doc.id}/ai-suggest`, {
        method: "POST",
      });
      setAiSuggestions(res.suggestions);

      // AI提案を未マッピング行に適用
      const newEdits: Record<string, Partial<FieldMapping>> = { ...editingMapping };
      for (const suggestion of res.suggestions) {
        if (!suggestion.target_field) continue;
        // ソースフィールド名が一致する未マッピング行を探す
        const mapping = doc.mappings.find(
          (m) => m.source_field_name === suggestion.source_field && m.target_field_name.includes("未マッピング")
        );
        if (mapping) {
          newEdits[mapping.id] = {
            ...newEdits[mapping.id],
            target_field_name: suggestion.target_field,
            transformation_logic: suggestion.transformation_logic,
            notes: `AI提案 (${Math.round(suggestion.confidence * 100)}%): ${suggestion.reason}`,
          };
        }
      }
      // ターゲット側未マッピング行で、AI提案でマッチしたものを消す
      const suggestedTargets = new Set(res.suggestions.filter(s => s.target_field).map(s => s.target_field));
      for (const m of doc.mappings) {
        if (m.source_field_name.includes("未マッピング") && suggestedTargets.has(m.target_field_name)) {
          newEdits[m.id] = {
            ...newEdits[m.id],
            notes: "AI提案により他行でマッピング済み - 削除可",
          };
        }
      }
      setEditingMapping(newEdits);
      setMessage(`AI提案: ${res.suggestions.filter(s => s.target_field).length}件のマッピングを提案しました。内容を確認して保存してください。`);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "AI提案エラー");
    } finally {
      setAiSuggesting(false);
    }
  }

  async function handleGenerateTestSpec() {
    if (!doc) return;
    setTestLoading(true);
    try {
      const fullSpec = await apiClient<any>(`/api/design/${doc.id}/test-spec-full`);
      setFullTestSpec(fullSpec);
      // Extract field_test_cases for backward compatibility
      if (fullSpec?.field_test_cases) {
        setTestSpec({ fields: fullSpec.field_test_cases });
      } else if (fullSpec?.fields) {
        setTestSpec({ fields: fullSpec.fields });
      }
      setExpandedFields(new Set(
        (fullSpec?.field_test_cases || fullSpec?.fields || []).map((f: any) => f.source_field)
      ));
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "テストケース生成エラー");
    } finally {
      setTestLoading(false);
    }
  }

  async function handleSaveFileProperties(side: "source" | "target", props: Record<string, unknown>) {
    if (!doc) return;
    try {
      const updated = await apiClient<DesignDocument>(`/api/design/${doc.id}/file-properties`, {
        method: "PUT",
        body: JSON.stringify({ [side]: props }),
      });
      setDoc(updated);
      setMessage("ファイル定義を保存しました");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "保存エラー");
    }
  }

  async function handleCreateShareTokens() {
    if (!doc) return;
    setShareGenerating(true);
    try {
      const res = await apiClient<{source: {token: string; share_url: string; label: string | null; last_accessed_at: string | null}; target: {token: string; share_url: string; label: string | null; last_accessed_at: string | null}}>(`/api/share/tokens/${doc.id}`, {
        method: "POST",
        body: JSON.stringify({}),
      });
      setShareTokens(res);
      setShowSharePanel(true);
      // Refresh doc to get updated status
      const updatedDoc = await apiClient<DesignDocument>(`/api/design/${doc.id}`);
      setDoc(updatedDoc);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "共有URL発行エラー");
    } finally {
      setShareGenerating(false);
    }
  }

  function handleCopyUrl(url: string) {
    navigator.clipboard.writeText(url);
    setCopiedUrl(url);
    setTimeout(() => setCopiedUrl(null), 2000);
  }

  function updateMappingField(mappingId: string, field: string, value: string | number) {
    setEditingMapping((prev) => ({
      ...prev,
      [mappingId]: { ...prev[mappingId], [field]: value },
    }));
  }

  function getMappingValue(m: FieldMapping, field: keyof FieldMapping): string {
    const edit = editingMapping[m.id];
    if (edit && field in edit) return String(edit[field as keyof typeof edit] ?? "");
    return String(m[field] ?? "");
  }

  if (loading) return <div className="p-8 text-gray-500">読み込み中...</div>;
  if (!iface) return <div className="p-8 text-red-500">インターフェースが見つかりません</div>;

  // ソースとターゲットのフィールドリストをパース
  const sourceFields: { name: string; type: string }[] = doc?.source_fields
    ? JSON.parse(doc.source_fields)
    : [];
  const targetFields: { name: string; type: string }[] = doc?.target_fields
    ? JSON.parse(doc.target_fields)
    : [];

  return (
    <div>
      <div className="flex items-center gap-3 mb-6">
        <Link href={`/interfaces/${id}`} className="text-gray-500 hover:text-gray-700">
          ← 戻る
        </Link>
        <h1 className="text-2xl font-bold text-gray-900">設計書</h1>
      </div>

      {message && (
        <div className="mb-4 px-4 py-3 rounded-lg bg-blue-50 text-blue-700 text-sm">{message}</div>
      )}

      {!hearingForm || hearingForm.status === "unanswered" ? (
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-8 text-center">
          <p className="text-gray-600 mb-4">設計書を生成するには、まずヒアリングを完了してください。</p>
          <Link
            href={`/interfaces/${id}/hearing`}
            className="bg-yellow-600 text-white px-6 py-3 rounded-lg hover:bg-yellow-700 inline-block"
          >
            ヒアリングへ
          </Link>
        </div>
      ) : !doc ? (
        <div className="space-y-6">
          {/* パターン情報（生成前でも表示） */}
          {pattern && (
            <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
              <h3 className="font-semibold text-gray-800 mb-3">
                連携パターン: {pattern.pattern_id} - {pattern.pattern_name}
              </h3>
              <p className="text-sm text-gray-600 mb-4">{pattern.description}</p>
              <div className="grid grid-cols-3 gap-4 text-sm mb-4">
                <div><span className="text-gray-500">タスク種別:</span> <span className="font-medium">{pattern.task_type}</span></div>
                <div><span className="text-gray-500">推奨処理方式:</span> <span className="font-medium">{PROCESSING_METHOD_LABELS[pattern.recommended_processing] || pattern.recommended_processing}</span></div>
                <div><span className="text-gray-500">IICSコンポーネント:</span> <span className="font-medium">{pattern.iics_components.join(", ")}</span></div>
              </div>
              <div ref={mermaidRef} className="flex justify-center p-4 bg-gray-50 rounded-lg" />
            </div>
          )}
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-8 text-center">
            <p className="text-gray-600 mb-4">
              ヒアリング回答を元に、IICSマッピング設計書を自動生成します。
            </p>
            <button
              onClick={handleGenerate}
              disabled={generating}
              className="bg-purple-600 text-white px-6 py-3 rounded-lg hover:bg-purple-700 disabled:opacity-50"
            >
              {generating ? "生成中..." : "設計書を自動生成"}
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {/* ヘッダーアクション */}
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4 flex items-center justify-between">
            <div className="flex items-center gap-3 text-sm">
              {doc.pattern_id && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-blue-50 text-blue-700 rounded-lg border border-blue-200 font-medium text-xs">
                  📋 {doc.pattern_id}
                  <span className="text-blue-500 font-normal">: {doc.pattern_name}</span>
                </span>
              )}
              <span className="text-gray-400">タスク種別:</span>
              <span className="font-medium text-gray-700">{doc.task_type ? (doc.task_type.charAt(0).toUpperCase() + doc.task_type.slice(1)) : "-"}</span>
              <span className="text-gray-300">|</span>
              <span className="text-gray-400">処理方式:</span>
              <span className="font-medium text-gray-700">{PROCESSING_METHOD_LABELS[doc.processing_method || ""] || doc.processing_method || "-"}</span>
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => { if (shareTokens) { setShowSharePanel(!showSharePanel); } else { handleCreateShareTokens(); } }}
                disabled={shareGenerating}
                className="inline-flex items-center gap-1.5 border border-purple-300 text-purple-700 px-3 py-1.5 rounded-lg text-xs font-medium hover:bg-purple-50 disabled:opacity-50 transition-colors"
              >
                🔗 {shareGenerating ? "発行中..." : "共有URL"}
              </button>
              {doc.status === "fields_ready" && (
                <button
                  onClick={handleRegenerateMappings}
                  disabled={generating}
                  className="inline-flex items-center gap-1.5 bg-blue-600 text-white px-3 py-1.5 rounded-lg text-xs font-medium hover:bg-blue-700 disabled:opacity-50 transition-colors shadow-sm"
                >
                  {generating ? "生成中..." : "🔄 マッピング生成"}
                </button>
              )}
              <button
                onClick={handleGenerate}
                disabled={generating}
                className="inline-flex items-center gap-1.5 border border-gray-300 text-gray-600 px-3 py-1.5 rounded-lg text-xs font-medium hover:bg-gray-50 disabled:opacity-50 transition-colors"
              >
                再生成
              </button>
              <button
                onClick={handleExport}
                className="inline-flex items-center gap-1.5 bg-green-600 text-white px-3 py-1.5 rounded-lg text-xs font-medium hover:bg-green-700 transition-colors shadow-sm"
              >
                📥 Excel出力
              </button>
            </div>
          </div>

          {/* ステータスバー */}
          {doc.status && doc.status !== "draft" && (
            <div className="bg-white rounded-xl shadow-sm border border-gray-200 px-4 py-3 flex items-center gap-4 text-sm">
              <span className="font-medium text-gray-500 text-xs uppercase tracking-wide">進捗:</span>
              <div className="flex items-center gap-1">
                {[
                  { key: "fields_pending", label: "フィールド入力待ち", icon: "📝" },
                  { key: "fields_ready", label: "フィールド入力完了", icon: "✅" },
                  { key: "mapping", label: "マッピング設計", icon: "🔗" },
                  { key: "review", label: "確認中", icon: "👀" },
                  { key: "approved", label: "確定", icon: "🎯" },
                ].map((step, i, arr) => {
                  const steps = arr.map(s => s.key);
                  const currentIdx = steps.indexOf(doc.status || "");
                  const stepIdx = i;
                  const isDone = stepIdx < currentIdx;
                  const isCurrent = stepIdx === currentIdx;
                  return (
                    <span key={step.key} className="flex items-center gap-1">
                      {i > 0 && <span className="text-gray-300 mx-0.5">→</span>}
                      <span className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-all ${
                        isDone ? "bg-green-50 text-green-700 border border-green-200" :
                        isCurrent ? "bg-blue-50 text-blue-700 border border-blue-300 ring-2 ring-blue-100 shadow-sm" :
                        "bg-gray-50 text-gray-400 border border-gray-100"
                      }`}>{step.label}</span>
                    </span>
                  );
                })}
              </div>
              <div className="ml-auto flex items-center gap-3 border-l border-gray-200 pl-4">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs text-gray-400">ソース:</span>
                  <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium border ${
                    doc.source_status === "approved" ? "bg-green-50 text-green-700 border-green-200" :
                    doc.source_status === "submitted" ? "bg-blue-50 text-blue-700 border-blue-200" :
                    "bg-yellow-50 text-yellow-700 border-yellow-200"
                  }`}>
                    {doc.source_status === "approved" ? "承認済" : doc.source_status === "submitted" ? "入力済" : "入力待ち"}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="text-xs text-gray-400">ターゲット:</span>
                  <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium border ${
                    doc.target_status === "approved" ? "bg-green-50 text-green-700 border-green-200" :
                    doc.target_status === "submitted" ? "bg-blue-50 text-blue-700 border-blue-200" :
                    "bg-yellow-50 text-yellow-700 border-yellow-200"
                  }`}>
                    {doc.target_status === "approved" ? "承認済" : doc.target_status === "submitted" ? "入力済" : "入力待ち"}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* 共有URLパネル */}
          {showSharePanel && shareTokens && (
            <div className="bg-purple-50 border border-purple-200 rounded-lg p-4">
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-semibold text-purple-800">共有URL</h3>
                <button onClick={() => setShowSharePanel(false)} className="text-gray-400 hover:text-gray-600">✕</button>
              </div>
              <div className="grid grid-cols-2 gap-4">
                {shareTokens.source && (
                  <div className="bg-white rounded-lg p-3 border border-blue-200">
                    <div className="text-xs font-medium text-blue-600 mb-1">ソース担当用URL</div>
                    <div className="flex items-center gap-2">
                      <input readOnly value={shareTokens.source.share_url} className="flex-1 text-xs bg-gray-50 border rounded px-2 py-1 font-mono" />
                      <button
                        onClick={() => handleCopyUrl(shareTokens.source!.share_url)}
                        className="px-3 py-1 text-xs bg-blue-600 text-white rounded hover:bg-blue-700"
                      >
                        {copiedUrl === shareTokens.source.share_url ? "コピー済!" : "コピー"}
                      </button>
                    </div>
                    {shareTokens.source.last_accessed_at && (
                      <div className="text-xs text-gray-400 mt-1">最終アクセス: {new Date(shareTokens.source.last_accessed_at).toLocaleString("ja-JP")}</div>
                    )}
                  </div>
                )}
                {shareTokens.target && (
                  <div className="bg-white rounded-lg p-3 border border-green-200">
                    <div className="text-xs font-medium text-green-600 mb-1">ターゲット担当用URL</div>
                    <div className="flex items-center gap-2">
                      <input readOnly value={shareTokens.target.share_url} className="flex-1 text-xs bg-gray-50 border rounded px-2 py-1 font-mono" />
                      <button
                        onClick={() => handleCopyUrl(shareTokens.target!.share_url)}
                        className="px-3 py-1 text-xs bg-green-600 text-white rounded hover:bg-green-700"
                      >
                        {copiedUrl === shareTokens.target.share_url ? "コピー済!" : "コピー"}
                      </button>
                    </div>
                    {shareTokens.target.last_accessed_at && (
                      <div className="text-xs text-gray-400 mt-1">最終アクセス: {new Date(shareTokens.target.last_accessed_at).toLocaleString("ja-JP")}</div>
                    )}
                  </div>
                )}
              </div>
              <p className="text-xs text-purple-600 mt-2">上記URLをソース/ターゲット担当者にそれぞれ共有してください。担当者はURLからテーブル定義を入力できます。</p>
            </div>
          )}

          {/* タブ切り替え */}
          <div className="flex gap-1 bg-gray-100 p-1 rounded-xl">
            {[
              { key: "overview" as const, label: "処理概要・データフロー", icon: "📊", badge: "" },
              { key: "tasks" as const, label: "タスク・マッピング設計", icon: "⚙️", badge: overviewTasks.length > 0 ? `${overviewTasks.length}` : "" },
              { key: "taskflow" as const, label: "Taskflow設計", icon: "🔄", badge: overviewTaskflow ? "1" : "" },
            ].map((tab) => (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`flex-1 px-4 py-2.5 rounded-lg text-sm font-medium transition-all flex items-center justify-center gap-2 ${
                  activeTab === tab.key
                    ? "bg-white text-blue-700 shadow-sm ring-1 ring-blue-100"
                    : "text-gray-500 hover:text-gray-700 hover:bg-white/50"
                }`}
              >
                <span className="text-base">{tab.icon}</span>
                <span>{tab.label}</span>
                {tab.badge && (
                  <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-semibold ${
                    activeTab === tab.key ? "bg-blue-100 text-blue-700" : "bg-gray-200 text-gray-500"
                  }`}>{tab.badge}</span>
                )}
              </button>
            ))}
          </div>

          {/* タブ: 処理概要 */}
          {activeTab === "overview" && (
            <div className="space-y-6">
              {/* 概要情報 */}
              <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-5">
                <h3 className="font-semibold text-gray-800 mb-4 flex items-center gap-2">
                  <span className="w-6 h-6 rounded-lg bg-gray-100 flex items-center justify-center text-sm">📌</span>
                  概要
                </h3>
                <div className="grid grid-cols-2 gap-4 text-sm">
                  <div className="flex items-center gap-2">
                    <span className="text-gray-400 text-xs min-w-[120px]">ソースオブジェクト:</span>
                    <span className="font-mono font-medium text-blue-700 bg-blue-50 px-2 py-0.5 rounded">{doc.source_object || "-"}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-gray-400 text-xs min-w-[120px]">ターゲットオブジェクト:</span>
                    <span className="font-mono font-medium text-green-700 bg-green-50 px-2 py-0.5 rounded">{doc.target_object || "-"}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-gray-400 text-xs min-w-[120px]">処理方式:</span>
                    <span className="font-medium">{PROCESSING_METHOD_LABELS[doc.processing_method || ""] || "-"}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-gray-400 text-xs min-w-[120px]">タスク種別:</span>
                    <span className="font-medium">{doc.task_type || "-"}</span>
                  </div>
                </div>
              </div>

              {/* データフロー図 */}
              <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-5">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="font-semibold text-gray-800">データフロー図</h3>
                  <div className="flex gap-2">
                    {!editingDiagram && (
                      <button
                        onClick={startEditDiagram}
                        className="px-3 py-1.5 text-xs bg-blue-50 text-blue-700 border border-blue-200 rounded-lg hover:bg-blue-100"
                      >
                        ✏️ 編集
                      </button>
                    )}
                    {editingDiagram && (
                      <>
                        <button
                          onClick={() => setEditingDiagram(false)}
                          className="px-3 py-1.5 text-xs bg-gray-50 text-gray-600 border border-gray-200 rounded-lg hover:bg-gray-100"
                        >
                          キャンセル
                        </button>
                        <button
                          onClick={saveDiagram}
                          disabled={savingDiagram}
                          className="px-3 py-1.5 text-xs bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50"
                        >
                          {savingDiagram ? "保存中..." : "💾 保存"}
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {/* 図の表示 or 編集 */}
                {editingDiagram ? (
                  <MermaidEditor mermaid={diagramCode} onChange={setDiagramCode} />
                ) : (
                  <div ref={mermaidRef} className="flex justify-center p-4 bg-gray-50 rounded-lg min-h-[150px]" />
                )}
              </div>

              {/* ─── タスク構成サマリ（Tab 2 連動） ─── */}
              {overviewTasks.length > 0 && (
                <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-5">
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="font-semibold text-gray-800">タスク構成</h3>
                    <button onClick={() => setActiveTab("tasks")} className="text-xs text-blue-600 hover:text-blue-800 hover:underline">
                      タスク・マッピング設計 →
                    </button>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    {overviewTasks.map((t, i) => {
                      const icon = TASK_TYPE_ICONS[t.task_type as IICSTaskType] || "📋";
                      const label = TASK_TYPE_LABELS[t.task_type as IICSTaskType] || t.task_type;
                      const colorMap: Record<string, string> = {
                        command: "border-gray-300 bg-gray-50",
                        mapping: "border-blue-300 bg-blue-50",
                        synchronization: "border-green-300 bg-green-50",
                      };
                      const color = colorMap[t.task_type] || "border-gray-300 bg-gray-50";
                      return (
                        <div key={t.id} className="flex items-center gap-2">
                          {i > 0 && (
                            <svg width="24" height="16" viewBox="0 0 24 16" fill="none" className="flex-shrink-0">
                              <line x1="0" y1="8" x2="18" y2="8" stroke="#94a3b8" strokeWidth="1.5" strokeDasharray="3 2" />
                              <polygon points="18,4 24,8 18,12" fill="#94a3b8" />
                            </svg>
                          )}
                          <div className={`border-2 ${color} rounded-lg px-3 py-2 min-w-[140px]`}>
                            <div className="flex items-center gap-1.5">
                              <span className="text-sm">{icon}</span>
                              <span className="font-mono text-xs font-bold text-gray-800 truncate">{t.task_name}</span>
                            </div>
                            <div className="text-[10px] text-gray-500 mt-0.5">{label}</div>
                            {t.task_description && <div className="text-[10px] text-gray-400 mt-0.5 truncate max-w-[200px]">{t.task_description}</div>}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* ─── Taskflow サマリ（Tab 3 連動） ─── */}
              {overviewTaskflow && (() => {
                let steps: TaskflowStep[] = [];
                try { steps = JSON.parse(overviewTaskflow.steps_json || "[]"); } catch { /* */ }
                if (steps.length === 0) return null;
                return (
                  <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-5">
                    <div className="flex items-center justify-between mb-4">
                      <h3 className="font-semibold text-gray-800">
                        Taskflow: <span className="font-mono text-blue-700">{overviewTaskflow.taskflow_name}</span>
                      </h3>
                      <button onClick={() => setActiveTab("taskflow")} className="text-xs text-blue-600 hover:text-blue-800 hover:underline">
                        Taskflow設計 →
                      </button>
                    </div>
                    <p className="text-xs text-gray-500 mb-3">{overviewTaskflow.description}</p>
                    <div className="flex items-center gap-1 flex-wrap">
                      <div className="flex items-center gap-1 px-2 py-1 bg-green-100 text-green-700 rounded text-xs font-medium">
                        ▶ Start
                      </div>
                      {steps.map((s, i) => {
                        const stepIcon = s.step_type === "command" ? "🖥️" : s.step_type === "task" ? "⚙️" : s.step_type === "decision" ? "❓" : "📋";
                        return (
                          <div key={i} className="flex items-center gap-1">
                            <svg width="20" height="12" viewBox="0 0 20 12" fill="none" className="flex-shrink-0">
                              <line x1="0" y1="6" x2="14" y2="6" stroke="#94a3b8" strokeWidth="1.5" />
                              <polygon points="14,3 20,6 14,9" fill="#94a3b8" />
                            </svg>
                            <div className="flex items-center gap-1 px-2 py-1 bg-white border border-gray-200 rounded text-xs shadow-sm">
                              <span>{stepIcon}</span>
                              <span className="font-mono text-gray-700">{s.task_name || `Step ${s.step_order}`}</span>
                            </div>
                          </div>
                        );
                      })}
                      <svg width="20" height="12" viewBox="0 0 20 12" fill="none" className="flex-shrink-0">
                        <line x1="0" y1="6" x2="14" y2="6" stroke="#94a3b8" strokeWidth="1.5" />
                        <polygon points="14,3 20,6 14,9" fill="#94a3b8" />
                      </svg>
                      <div className="flex items-center gap-1 px-2 py-1 bg-green-100 text-green-700 rounded text-xs font-medium">
                        ⏹ End
                      </div>
                    </div>
                    {/* 整合性チェック */}
                    {overviewTasks.length > 0 && (() => {
                      const taskNames = new Set(overviewTasks.map(t => t.task_name));
                      const stepTaskNames = steps.filter(s => s.task_name).map(s => s.task_name!);
                      const missingInTasks = stepTaskNames.filter(n => !taskNames.has(n));
                      const missingInFlow = overviewTasks.map(t => t.task_name).filter(n => !stepTaskNames.includes(n));
                      if (missingInTasks.length === 0 && missingInFlow.length === 0) {
                        return (
                          <div className="mt-3 px-3 py-1.5 bg-green-50 border border-green-200 rounded-lg text-xs text-green-700 flex items-center gap-1.5">
                            ✅ タスク構成とTaskflowの整合性OK（{overviewTasks.length}タスク = {steps.length}ステップ）
                          </div>
                        );
                      }
                      return (
                        <div className="mt-3 px-3 py-2 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-700 space-y-1">
                          <div className="font-medium">⚠ タスク構成とTaskflowの不整合を検出</div>
                          {missingInTasks.length > 0 && (
                            <div>Taskflowにあるがタスク未定義: <span className="font-mono">{missingInTasks.join(", ")}</span></div>
                          )}
                          {missingInFlow.length > 0 && (
                            <div>タスク定義済みだがTaskflow未登録: <span className="font-mono">{missingInFlow.join(", ")}</span></div>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                );
              })()}

              {/* データフローステップ */}
              {doc.data_flow && (
                <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-5">
                  <h3 className="font-semibold text-gray-800 mb-4">処理フロー</h3>
                  <div className="space-y-3">
                    {JSON.parse(doc.data_flow).map((step: { step: number; component: string; detail: string }) => (
                      <div key={step.step} className="flex items-start gap-4">
                        <div className="flex-shrink-0 w-8 h-8 bg-blue-100 text-blue-700 rounded-full flex items-center justify-center text-sm font-bold">
                          {step.step}
                        </div>
                        <div>
                          <p className="font-medium text-gray-800">{step.component}</p>
                          <p className="text-sm text-gray-600">{step.detail}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* IICSコンポーネント */}
              {doc.iics_components && (
                <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-5">
                  <h3 className="font-semibold text-gray-800 mb-3">使用IICSコンポーネント</h3>
                  <div className="flex gap-2 flex-wrap">
                    {JSON.parse(doc.iics_components).map((comp: string, i: number) => (
                      <span key={i} className="px-3 py-1 bg-blue-50 text-blue-700 rounded-full text-sm">{comp}</span>
                    ))}
                  </div>
                </div>
              )}

              {/* 注意事項 */}
              {doc.pattern_notes && (
                <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-5">
                  <h3 className="font-semibold text-gray-800 mb-3">注意事項・ベストプラクティス</h3>
                  <ul className="space-y-2">
                    {JSON.parse(doc.pattern_notes).map((note: string, i: number) => (
                      <li key={i} className="flex items-start gap-2 text-sm text-gray-700">
                        <span className="text-yellow-500 mt-0.5">⚠</span>
                        {note}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* エラー処理方針 */}
              {doc.error_handling && (
                <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-5">
                  <h3 className="font-semibold text-gray-800 mb-3">エラー処理方針</h3>
                  {(() => {
                    const eh = JSON.parse(doc.error_handling);
                    return (
                      <div className="text-sm text-gray-700 space-y-1">
                        {eh.policy && <p><span className="text-gray-500">方針:</span> {eh.policy}</p>}
                        {eh.notification && <p><span className="text-gray-500">通知:</span> {eh.notification}</p>}
                      </div>
                    );
                  })()}
                </div>
              )}

              {/* IICS詳細設計は「タスク設計」「Taskflow設計」タブに移行済み */}
            </div>
          )}

          {/* タブ: タスク・マッピング設計 */}
          {activeTab === "tasks" && doc && (
            <TaskDesignTab
              designDocId={doc.id}
              onMessage={setMessage}
              doc={doc}
              setDoc={setDoc}
              editingMapping={editingMapping}
              setEditingMapping={setEditingMapping}
              aiAvailable={aiAvailable}
              aiSuggesting={aiSuggesting}
              aiSuggestions={aiSuggestions}
              handleSaveMappings={handleSaveMappings}
              handleAddMapping={handleAddMapping}
              handleDeleteMapping={handleDeleteMapping}
              handleMoveMapping={handleMoveMapping}
              handleCopyMapping={handleCopyMapping}
              handleAiSuggest={handleAiSuggest}
              updateMappingField={updateMappingField}
              getMappingValue={getMappingValue}
              testSpec={testSpec}
              testLoading={testLoading}
              expandedFields={expandedFields}
              setExpandedFields={setExpandedFields}
              handleGenerateTestSpec={handleGenerateTestSpec}
              fullTestSpec={fullTestSpec}
            />
          )}

          {/* タブ: Taskflow設計 */}
          {activeTab === "taskflow" && doc && (
            <TaskflowDesignTab designDocId={doc.id} onMessage={setMessage} />
          )}


          {/* ファイル定義セクション（概要タブ内に表示） */}
          {activeTab === "overview" && iface && (iface.source_system_type === "csv" || iface.target_system_type === "csv") && (
            <FilePropertiesSection
              doc={doc}
              iface={iface}
              onSave={handleSaveFileProperties}
            />
          )}
        </div>
      )}
    </div>
  );
}

function FilePropertiesSection({ doc, iface, onSave }: { doc: DesignDocument; iface: { source_system_type: string; target_system_type: string }; onSave: (side: "source" | "target", props: Record<string, unknown>) => void }) {
  const defaultProps = { has_header: true, encoding: "UTF-8", delimiter: ",", quote_char: '"', line_terminator: "CRLF", file_format: "variable", record_length: null, file_name_pattern: "", null_string: "", date_format: "YYYY-MM-DD" };
  const [srcProps, setSrcProps] = useState(() => doc.source_file_properties ? JSON.parse(doc.source_file_properties) : { ...defaultProps });
  const [tgtProps, setTgtProps] = useState(() => doc.target_file_properties ? JSON.parse(doc.target_file_properties) : { ...defaultProps });

  const renderSide = (side: "source" | "target", props: Record<string, unknown>, setProps: (p: Record<string, unknown>) => void) => {
    const isFile = side === "source" ? iface.source_system_type === "csv" : iface.target_system_type === "csv";
    if (!isFile) return null;
    const color = side === "source" ? "blue" : "green";
    const label = side === "source" ? "ソース" : "ターゲット";
    return (
      <div className={`border border-${color}-200 rounded-lg p-4`}>
        <div className="flex items-center justify-between mb-3">
          <h4 className={`font-medium text-${color}-800 text-sm`}>{label}ファイル定義</h4>
          <button onClick={() => onSave(side, props)} className={`text-xs bg-${color}-600 text-white px-3 py-1 rounded hover:bg-${color}-700`}>保存</button>
        </div>
        <div className="grid grid-cols-2 gap-3 text-sm">
          <label className="flex items-center gap-2">
            <span className="text-gray-600 text-xs w-24">ヘッダー行</span>
            <select value={props.has_header ? "true" : "false"} onChange={e => setProps({ ...props, has_header: e.target.value === "true" })} className="border rounded px-2 py-1 text-xs flex-1">
              <option value="true">有り</option>
              <option value="false">無し</option>
            </select>
          </label>
          <label className="flex items-center gap-2">
            <span className="text-gray-600 text-xs w-24">文字コード</span>
            <select value={String(props.encoding || "UTF-8")} onChange={e => setProps({ ...props, encoding: e.target.value })} className="border rounded px-2 py-1 text-xs flex-1">
              <option>UTF-8</option>
              <option>Shift_JIS</option>
              <option>EUC-JP</option>
              <option>ISO-8859-1</option>
            </select>
          </label>
          <label className="flex items-center gap-2">
            <span className="text-gray-600 text-xs w-24">区切り文字</span>
            <select value={String(props.delimiter || ",")} onChange={e => setProps({ ...props, delimiter: e.target.value })} className="border rounded px-2 py-1 text-xs flex-1">
              <option value=",">カンマ (,)</option>
              <option value="\t">タブ</option>
              <option value="|">パイプ (|)</option>
              <option value=";">セミコロン (;)</option>
            </select>
          </label>
          <label className="flex items-center gap-2">
            <span className="text-gray-600 text-xs w-24">囲み文字</span>
            <input type="text" value={String(props.quote_char || "")} onChange={e => setProps({ ...props, quote_char: e.target.value })} className="border rounded px-2 py-1 text-xs flex-1" />
          </label>
          <label className="flex items-center gap-2">
            <span className="text-gray-600 text-xs w-24">レコード形式</span>
            <select value={String(props.file_format || "variable")} onChange={e => setProps({ ...props, file_format: e.target.value })} className="border rounded px-2 py-1 text-xs flex-1">
              <option value="variable">可変長</option>
              <option value="fixed">固定長</option>
            </select>
          </label>
          <label className="flex items-center gap-2">
            <span className="text-gray-600 text-xs w-24">改行コード</span>
            <select value={String(props.line_terminator || "CRLF")} onChange={e => setProps({ ...props, line_terminator: e.target.value })} className="border rounded px-2 py-1 text-xs flex-1">
              <option>CRLF</option>
              <option>LF</option>
              <option>CR</option>
            </select>
          </label>
          {props.file_format === "fixed" && (
            <label className="flex items-center gap-2">
              <span className="text-gray-600 text-xs w-24">レコード長</span>
              <input type="number" value={String(props.record_length || "")} onChange={e => setProps({ ...props, record_length: e.target.value ? Number(e.target.value) : null })} className="border rounded px-2 py-1 text-xs flex-1" />
            </label>
          )}
          <label className="flex items-center gap-2">
            <span className="text-gray-600 text-xs w-24">ファイル名</span>
            <input type="text" value={String(props.file_name_pattern || "")} onChange={e => setProps({ ...props, file_name_pattern: e.target.value })} className="border rounded px-2 py-1 text-xs flex-1" placeholder="例: data_YYYYMMDD.csv" />
          </label>
          <label className="flex items-center gap-2">
            <span className="text-gray-600 text-xs w-24">NULL表現</span>
            <input type="text" value={String(props.null_string || "")} onChange={e => setProps({ ...props, null_string: e.target.value })} className="border rounded px-2 py-1 text-xs flex-1" placeholder="例: \\N, NULL, (空)" />
          </label>
          <label className="flex items-center gap-2">
            <span className="text-gray-600 text-xs w-24">日付形式</span>
            <input type="text" value={String(props.date_format || "")} onChange={e => setProps({ ...props, date_format: e.target.value })} className="border rounded px-2 py-1 text-xs flex-1" placeholder="YYYY-MM-DD" />
          </label>
        </div>
      </div>
    );
  };

  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-5">
      <h3 className="font-semibold text-gray-800 mb-4">ファイル定義</h3>
      <div className="grid grid-cols-2 gap-4">
        {renderSide("source", srcProps, setSrcProps)}
        {renderSide("target", tgtProps, setTgtProps)}
      </div>
    </div>
  );
}

// IICSDetailSection は TaskDesignTab / TaskflowDesignTab に移行済みのため削除
