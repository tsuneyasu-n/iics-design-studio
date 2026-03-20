"use client";

import { useEffect, useState, useCallback } from "react";
import { useParams } from "next/navigation";
import { apiClient } from "@/lib/api";

interface FieldDefinition {
  name: string;
  type: string;
  length: string;
  precision: string;
  nullable: string;
  description: string;
}

interface Comment {
  id: string;
  field_mapping_id: string | null;
  author_role: string;
  author_name: string;
  content: string;
  created_at: string;
}

interface MappingRow {
  id: string;
  display_order: number;
  source_field_name: string;
  source_field_type: string | null;
  target_field_name: string;
  target_field_type: string | null;
  transformation_logic: string | null;
  notes: string | null;
}

interface SharePageData {
  design_id: string;
  interface_name: string;
  interface_id: string;
  role: string;
  status: string;
  source_status: string;
  target_status: string;
  source_object: string | null;
  target_object: string | null;
  source_fields: FieldDefinition[];
  target_fields: FieldDefinition[];
  mappings: MappingRow[] | null;
  comments: Comment[];
}

const EMPTY_FIELD: FieldDefinition = { name: "", type: "string", length: "", precision: "", nullable: "", description: "" };

export default function SharePage() {
  const params = useParams();
  const token = params.token as string;

  const [data, setData] = useState<SharePageData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  // 自分側のフィールド編集
  const [fields, setFields] = useState<FieldDefinition[]>([]);
  const [objectName, setObjectName] = useState("");

  // DDL/CSVインポート
  const [importMode, setImportMode] = useState<"" | "ddl" | "csv">("");
  const [importText, setImportText] = useState("");
  const [importing, setImporting] = useState(false);

  // コメント
  const [commentName, setCommentName] = useState("");
  const [commentText, setCommentText] = useState("");
  const [commentMappingId, setCommentMappingId] = useState<string | null>(null);

  // タブ
  const [activeTab, setActiveTab] = useState<"fields" | "mappings" | "comments">("fields");

  const fetchData = useCallback(async () => {
    try {
      const result = await apiClient<SharePageData>(`/api/share/page/${token}`);
      setData(result);

      // 自分側のフィールドを編集用にセット
      if (result.role === "source") {
        setFields(result.source_fields.length > 0 ? result.source_fields : [{ ...EMPTY_FIELD }]);
        setObjectName(result.source_object || "");
      } else if (result.role === "target") {
        setFields(result.target_fields.length > 0 ? result.target_fields : [{ ...EMPTY_FIELD }]);
        setObjectName(result.target_object || "");
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "データの取得に失敗しました");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const canEdit = data?.role === "source" || data?.role === "target";
  const myStatus = data?.role === "source" ? data.source_status : data?.role === "target" ? data.target_status : null;
  const mySide = data?.role === "source" ? "ソース" : data?.role === "target" ? "ターゲット" : "閲覧";

  // フィールド操作
  const updateField = (idx: number, key: keyof FieldDefinition, value: string) => {
    setFields(prev => prev.map((f, i) => i === idx ? { ...f, [key]: value } : f));
    setSaved(false);
  };
  const addField = () => {
    setFields(prev => [...prev, { ...EMPTY_FIELD }]);
    setSaved(false);
  };
  const removeField = (idx: number) => {
    setFields(prev => prev.filter((_, i) => i !== idx));
    setSaved(false);
  };

  // 保存
  const handleSave = async () => {
    setSaving(true);
    try {
      const validFields = fields.filter(f => f.name.trim());
      await apiClient(`/api/share/page/${token}/fields`, {
        method: "PUT",
        body: JSON.stringify({ fields: validFields, object_name: objectName || null }),
      });
      setSaved(true);
      await fetchData();
    } catch (e: unknown) {
      alert(e instanceof Error ? e.message : "保存に失敗しました");
    } finally {
      setSaving(false);
    }
  };

  // DDL/CSVインポート
  const handleImport = async () => {
    if (!importText.trim()) return;
    setImporting(true);
    try {
      const endpoint = importMode === "ddl" ? "/api/share/parse-ddl" : "/api/share/parse-csv";
      const result = await apiClient<{ fields: FieldDefinition[] }>(endpoint, {
        method: "POST",
        body: JSON.stringify({ text: importText }),
      });
      if (result.fields.length > 0) {
        setFields(result.fields);
        setImportMode("");
        setImportText("");
        setSaved(false);
      } else {
        alert("フィールドを検出できませんでした。形式を確認してください。");
      }
    } catch {
      alert("パースに失敗しました");
    } finally {
      setImporting(false);
    }
  };

  // コメント投稿
  const handleComment = async () => {
    if (!commentName.trim() || !commentText.trim()) return;
    try {
      await apiClient(`/api/share/page/${token}/comments`, {
        method: "POST",
        body: JSON.stringify({
          field_mapping_id: commentMappingId,
          author_name: commentName,
          content: commentText,
        }),
      });
      setCommentText("");
      setCommentMappingId(null);
      await fetchData();
    } catch {
      alert("コメントの投稿に失敗しました");
    }
  };

  // 承認
  const handleApprove = async () => {
    if (!confirm(`${mySide}側の内容を承認しますか？`)) return;
    try {
      await apiClient(`/api/share/page/${token}/approve`, { method: "POST" });
      await fetchData();
    } catch (e: unknown) {
      alert(e instanceof Error ? e.message : "承認に失敗しました");
    }
  };

  if (loading) return <div className="flex items-center justify-center min-h-screen"><div className="text-gray-500">読み込み中...</div></div>;
  if (error) return <div className="flex items-center justify-center min-h-screen"><div className="text-red-500">{error}</div></div>;
  if (!data) return null;

  const statusLabel: Record<string, string> = {
    pending: "入力待ち",
    submitted: "入力済み",
    approved: "承認済み",
  };
  const statusColor: Record<string, string> = {
    pending: "bg-yellow-100 text-yellow-800",
    submitted: "bg-blue-100 text-blue-800",
    approved: "bg-green-100 text-green-800",
  };

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <div className="bg-white border-b shadow-sm">
        <div className="max-w-6xl mx-auto px-6 py-4">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-xl font-bold">IICS Design Studio</h1>
              <p className="text-sm text-gray-500">
                {data.interface_id}: {data.interface_name} —{" "}
                <span className="font-semibold text-blue-600">{mySide}担当</span>
              </p>
            </div>
            <div className="flex items-center gap-4">
              <div className="text-sm">
                <span className="text-gray-500 mr-2">ソース:</span>
                <span className={`px-2 py-0.5 rounded text-xs font-medium ${statusColor[data.source_status] || ""}`}>
                  {statusLabel[data.source_status] || data.source_status}
                </span>
              </div>
              <div className="text-sm">
                <span className="text-gray-500 mr-2">ターゲット:</span>
                <span className={`px-2 py-0.5 rounded text-xs font-medium ${statusColor[data.target_status] || ""}`}>
                  {statusLabel[data.target_status] || data.target_status}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="max-w-6xl mx-auto px-6 mt-4">
        <div className="flex border-b">
          {[
            { key: "fields" as const, label: `${mySide}テーブル定義` },
            { key: "mappings" as const, label: "マッピング定義" },
            { key: "comments" as const, label: `コメント (${data.comments.length})` },
          ].map(tab => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`px-6 py-3 text-sm font-medium border-b-2 transition-colors ${
                activeTab === tab.key
                  ? "border-blue-500 text-blue-600"
                  : "border-transparent text-gray-500 hover:text-gray-700"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-6 py-6">
        {/* Tab: Fields */}
        {activeTab === "fields" && (
          <div className="bg-white rounded-lg shadow p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold">{mySide}テーブル定義</h2>
              <div className="flex items-center gap-2">
                {canEdit && (
                  <>
                    <button
                      onClick={() => setImportMode(importMode === "ddl" ? "" : "ddl")}
                      className={`px-3 py-1.5 text-sm rounded border ${importMode === "ddl" ? "bg-blue-50 border-blue-300" : "hover:bg-gray-50"}`}
                    >
                      DDL取込
                    </button>
                    <button
                      onClick={() => setImportMode(importMode === "csv" ? "" : "csv")}
                      className={`px-3 py-1.5 text-sm rounded border ${importMode === "csv" ? "bg-blue-50 border-blue-300" : "hover:bg-gray-50"}`}
                    >
                      CSV取込
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Import panel */}
            {importMode && (
              <div className="mb-4 p-4 bg-gray-50 rounded-lg border">
                <p className="text-sm font-medium mb-2">
                  {importMode === "ddl" ? "CREATE TABLE文またはカラム定義を貼り付け" : "CSV/TSVデータを貼り付け（ヘッダー行: name,type,length,precision,nullable,description）"}
                </p>
                <textarea
                  value={importText}
                  onChange={e => setImportText(e.target.value)}
                  rows={8}
                  className="w-full border rounded p-2 text-sm font-mono"
                  placeholder={importMode === "ddl"
                    ? "CREATE TABLE account (\n  id VARCHAR(18) NOT NULL,\n  account_name VARCHAR(255),\n  revenue DECIMAL(18,2)\n);"
                    : "name,type,length,precision,nullable,description\nid,varchar,18,,NO,主キー\naccount_name,varchar,255,,YES,取引先名"
                  }
                />
                <div className="flex justify-end gap-2 mt-2">
                  <button onClick={() => { setImportMode(""); setImportText(""); }} className="px-3 py-1.5 text-sm border rounded hover:bg-gray-100">キャンセル</button>
                  <button onClick={handleImport} disabled={importing} className="px-4 py-1.5 text-sm bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-50">
                    {importing ? "解析中..." : "取込"}
                  </button>
                </div>
              </div>
            )}

            {/* Object name */}
            {canEdit && (
              <div className="mb-4">
                <label className="text-sm font-medium text-gray-600">オブジェクト/テーブル名</label>
                <input
                  value={objectName}
                  onChange={e => { setObjectName(e.target.value); setSaved(false); }}
                  className="mt-1 w-64 border rounded px-3 py-1.5 text-sm"
                  placeholder="例: Account, orders"
                />
              </div>
            )}

            {/* Field table */}
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-gray-50 border-y">
                    <th className="px-2 py-2 text-left w-8">#</th>
                    <th className="px-2 py-2 text-left">フィールド名</th>
                    <th className="px-2 py-2 text-left w-28">型</th>
                    <th className="px-2 py-2 text-left w-20">桁</th>
                    <th className="px-2 py-2 text-left w-20">精度</th>
                    <th className="px-2 py-2 text-left w-20">NULL</th>
                    <th className="px-2 py-2 text-left">備考</th>
                    {canEdit && <th className="px-2 py-2 w-10"></th>}
                  </tr>
                </thead>
                <tbody>
                  {fields.map((f, i) => (
                    <tr key={i} className="border-b hover:bg-gray-50">
                      <td className="px-2 py-1.5 text-gray-400">{i + 1}</td>
                      <td className="px-2 py-1.5">
                        {canEdit ? (
                          <input value={f.name} onChange={e => updateField(i, "name", e.target.value)}
                            className="w-full border rounded px-2 py-1" placeholder="field_name" />
                        ) : <span>{f.name}</span>}
                      </td>
                      <td className="px-2 py-1.5">
                        {canEdit ? (
                          <input value={f.type} onChange={e => updateField(i, "type", e.target.value)}
                            className="w-full border rounded px-2 py-1" placeholder="varchar" />
                        ) : <span className="text-gray-500">{f.type}</span>}
                      </td>
                      <td className="px-2 py-1.5">
                        {canEdit ? (
                          <input value={f.length} onChange={e => updateField(i, "length", e.target.value)}
                            className="w-full border rounded px-2 py-1" placeholder="" />
                        ) : <span className="text-gray-500">{f.length}</span>}
                      </td>
                      <td className="px-2 py-1.5">
                        {canEdit ? (
                          <input value={f.precision} onChange={e => updateField(i, "precision", e.target.value)}
                            className="w-full border rounded px-2 py-1" placeholder="" />
                        ) : <span className="text-gray-500">{f.precision}</span>}
                      </td>
                      <td className="px-2 py-1.5">
                        {canEdit ? (
                          <select value={f.nullable} onChange={e => updateField(i, "nullable", e.target.value)}
                            className="w-full border rounded px-1 py-1">
                            <option value="">-</option>
                            <option value="YES">YES</option>
                            <option value="NO">NO</option>
                          </select>
                        ) : <span className="text-gray-500">{f.nullable}</span>}
                      </td>
                      <td className="px-2 py-1.5">
                        {canEdit ? (
                          <input value={f.description} onChange={e => updateField(i, "description", e.target.value)}
                            className="w-full border rounded px-2 py-1" placeholder="" />
                        ) : <span className="text-gray-500">{f.description}</span>}
                      </td>
                      {canEdit && (
                        <td className="px-2 py-1.5">
                          <button onClick={() => removeField(i)} className="text-red-400 hover:text-red-600 text-lg">×</button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {canEdit && (
              <div className="flex items-center justify-between mt-4">
                <button onClick={addField} className="text-sm text-blue-600 hover:text-blue-800">+ フィールド追加</button>
                <div className="flex items-center gap-3">
                  {saved && <span className="text-sm text-green-600">保存しました</span>}
                  <button
                    onClick={handleSave}
                    disabled={saving}
                    className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50"
                  >
                    {saving ? "保存中..." : "保存"}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Tab: Mappings */}
        {activeTab === "mappings" && (
          <div className="bg-white rounded-lg shadow p-6">
            <h2 className="text-lg font-bold mb-4">マッピング定義</h2>
            {data.mappings && data.mappings.length > 0 ? (
              <>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-gray-50 border-y">
                      <th className="px-3 py-2 text-left w-8">#</th>
                      <th className="px-3 py-2 text-left border-l-2 border-blue-300">ソース項目</th>
                      <th className="px-3 py-2 text-left">型</th>
                      <th className="px-3 py-2 text-left border-l-2 border-green-300">ターゲット項目</th>
                      <th className="px-3 py-2 text-left">型</th>
                      <th className="px-3 py-2 text-left">変換ロジック</th>
                      <th className="px-3 py-2 text-left">備考</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.mappings.map((m, i) => {
                      const unmatched = m.source_field_name.includes("未マッピング") || m.target_field_name.includes("未マッピング");
                      return (
                        <tr key={m.id} className={`border-b ${unmatched ? "bg-amber-50" : "hover:bg-gray-50"}`}>
                          <td className="px-3 py-2 text-gray-400">{i + 1}</td>
                          <td className="px-3 py-2 border-l-2 border-blue-200 font-mono">{m.source_field_name}</td>
                          <td className="px-3 py-2 text-gray-500">{m.source_field_type}</td>
                          <td className="px-3 py-2 border-l-2 border-green-200 font-mono">{m.target_field_name}</td>
                          <td className="px-3 py-2 text-gray-500">{m.target_field_type}</td>
                          <td className="px-3 py-2">{m.transformation_logic}</td>
                          <td className="px-3 py-2 text-gray-500">{m.notes}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>

                {/* 承認ボタン */}
                {canEdit && data.status === "review" && myStatus !== "approved" && (
                  <div className="mt-6 flex justify-end">
                    <button
                      onClick={handleApprove}
                      className="px-6 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700"
                    >
                      {mySide}側の内容を承認する
                    </button>
                  </div>
                )}
                {myStatus === "approved" && (
                  <div className="mt-4 text-center text-green-600 font-medium">
                    {mySide}側: 承認済み
                  </div>
                )}
              </>
            ) : (
              <div className="text-center py-12 text-gray-400">
                マッピングはまだ作成されていません。<br />
                基盤担当がフィールド定義をもとにマッピングを生成します。
              </div>
            )}
          </div>
        )}

        {/* Tab: Comments */}
        {activeTab === "comments" && (
          <div className="bg-white rounded-lg shadow p-6">
            <h2 className="text-lg font-bold mb-4">コメント</h2>

            {/* Comment list */}
            <div className="space-y-3 mb-6">
              {data.comments.length === 0 ? (
                <p className="text-gray-400 text-center py-8">コメントはまだありません</p>
              ) : (
                data.comments.map(c => (
                  <div key={c.id} className={`p-3 rounded-lg border ${
                    c.author_role === "source" ? "border-blue-200 bg-blue-50" :
                    c.author_role === "target" ? "border-green-200 bg-green-50" :
                    "border-gray-200 bg-gray-50"
                  }`}>
                    <div className="flex items-center gap-2 mb-1">
                      <span className={`text-xs px-1.5 py-0.5 rounded ${
                        c.author_role === "source" ? "bg-blue-200 text-blue-800" :
                        c.author_role === "target" ? "bg-green-200 text-green-800" :
                        "bg-gray-200 text-gray-800"
                      }`}>
                        {c.author_role === "source" ? "ソース" : c.author_role === "target" ? "ターゲット" : "基盤"}
                      </span>
                      <span className="font-medium text-sm">{c.author_name}</span>
                      <span className="text-xs text-gray-400">{new Date(c.created_at).toLocaleString("ja-JP")}</span>
                    </div>
                    <p className="text-sm">{c.content}</p>
                    {c.field_mapping_id && data.mappings && (
                      <p className="text-xs text-gray-400 mt-1">
                        対象: {data.mappings.find(m => m.id === c.field_mapping_id)?.source_field_name || ""} → {data.mappings.find(m => m.id === c.field_mapping_id)?.target_field_name || ""}
                      </p>
                    )}
                  </div>
                ))
              )}
            </div>

            {/* Comment form */}
            <div className="border-t pt-4">
              <div className="flex gap-3 mb-2">
                <input
                  value={commentName}
                  onChange={e => setCommentName(e.target.value)}
                  className="border rounded px-3 py-1.5 text-sm w-40"
                  placeholder="あなたの名前"
                />
                {data.mappings && data.mappings.length > 0 && (
                  <select
                    value={commentMappingId || ""}
                    onChange={e => setCommentMappingId(e.target.value || null)}
                    className="border rounded px-3 py-1.5 text-sm"
                  >
                    <option value="">全体に対するコメント</option>
                    {data.mappings.map(m => (
                      <option key={m.id} value={m.id}>
                        {m.source_field_name} → {m.target_field_name}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <div className="flex gap-2">
                <textarea
                  value={commentText}
                  onChange={e => setCommentText(e.target.value)}
                  rows={2}
                  className="flex-1 border rounded px-3 py-1.5 text-sm"
                  placeholder="コメントを入力..."
                />
                <button
                  onClick={handleComment}
                  disabled={!commentName.trim() || !commentText.trim()}
                  className="px-4 py-1.5 bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-50 text-sm self-end"
                >
                  投稿
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
