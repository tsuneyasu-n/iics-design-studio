"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

const API = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

interface PatternSummary {
  id: string;
  pattern_id: string;
  pattern_name: string;
  source_type: string;
  target_type: string;
  task_type: string;
  description: string;
  is_custom: number;
}

import TypeComboBox, { typeLabelMap, typeColorMap } from "@/components/patterns/TypeComboBox";

const typeLabel = typeLabelMap;
const typeColor = typeColorMap;

export default function PatternsPage() {
  const router = useRouter();
  const [patterns, setPatterns] = useState<PatternSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<string>("all");
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);

  const loadPatterns = () => {
    fetch(`${API}/api/patterns`)
      .then((r) => r.json())
      .then((data) => {
        setPatterns(data);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  };

  useEffect(() => {
    loadPatterns();
  }, []);

  const allTypes = [...new Set(patterns.flatMap((p) => [p.source_type, p.target_type]))];

  const filtered =
    filter === "all"
      ? patterns
      : patterns.filter((p) => p.source_type === filter || p.target_type === filter);

  const handleDelete = async (id: string, name: string) => {
    if (!confirm(`「${name}」を削除しますか？`)) return;
    setDeleting(id);
    try {
      await fetch(`${API}/api/patterns/${id}`, { method: "DELETE" });
      setPatterns((prev) => prev.filter((p) => p.id !== id));
    } catch {
      alert("削除に失敗しました");
    }
    setDeleting(null);
  };

  return (
    <div className="p-6">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">IFパターン一覧</h1>
          <p className="text-sm text-slate-500 mt-1">
            IICS/IDMCの標準連携パターンを確認・カスタマイズできます
          </p>
        </div>
        <button
          onClick={() => setShowCreateModal(true)}
          className="bg-blue-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-blue-700 transition-colors"
        >
          + 新規パターン作成
        </button>
      </div>

      {/* フィルター */}
      <div className="mb-4 flex gap-2 flex-wrap">
        <button
          onClick={() => setFilter("all")}
          className={`px-3 py-1 rounded-full text-sm font-medium transition-colors ${
            filter === "all"
              ? "bg-slate-800 text-white"
              : "bg-slate-100 text-slate-600 hover:bg-slate-200"
          }`}
        >
          すべて ({patterns.length})
        </button>
        {allTypes.map((t) => (
          <button
            key={t}
            onClick={() => setFilter(filter === t ? "all" : t)}
            className={`px-3 py-1 rounded-full text-sm font-medium transition-colors ${
              filter === t
                ? "bg-slate-800 text-white"
                : `${typeColor[t] || "bg-slate-100 text-slate-600"} hover:opacity-80`
            }`}
          >
            {typeLabel[t] || t}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="text-center py-12 text-slate-400">読み込み中...</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((p) => (
            <div
              key={p.id}
              className="bg-white border border-slate-200 rounded-lg p-5 hover:shadow-md hover:border-blue-300 transition-all relative group"
            >
              {/* 削除ボタン */}
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  handleDelete(p.id, p.pattern_name);
                }}
                disabled={deleting === p.id}
                className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity text-slate-300 hover:text-red-500 text-lg"
                title="削除"
              >
                ✕
              </button>

              <Link href={`/patterns/${p.id}`} className="block">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-mono bg-slate-100 text-slate-500 px-2 py-0.5 rounded">
                    {p.pattern_id}
                  </span>
                  <div className="flex items-center gap-2">
                    {p.is_custom === 1 && (
                      <span className="text-xs bg-green-50 text-green-600 px-2 py-0.5 rounded">
                        カスタム
                      </span>
                    )}
                    <span className="text-xs font-medium bg-amber-50 text-amber-700 px-2 py-0.5 rounded">
                      {p.task_type}
                    </span>
                  </div>
                </div>
                <h3 className="font-bold text-slate-800 mb-2">{p.pattern_name}</h3>
                <div className="flex items-center gap-2 mb-3">
                  <span className={`text-xs px-2 py-0.5 rounded ${typeColor[p.source_type] || ""}`}>
                    {typeLabel[p.source_type] || p.source_type}
                  </span>
                  <span className="text-slate-400">→</span>
                  <span className={`text-xs px-2 py-0.5 rounded ${typeColor[p.target_type] || ""}`}>
                    {typeLabel[p.target_type] || p.target_type}
                  </span>
                </div>
                <p className="text-xs text-slate-500 line-clamp-2">{p.description}</p>
              </Link>
            </div>
          ))}
        </div>
      )}

      {/* 新規作成モーダル */}
      {showCreateModal && (
        <CreatePatternModal
          onClose={() => setShowCreateModal(false)}
          onCreate={(id) => {
            setShowCreateModal(false);
            router.push(`/patterns/${id}`);
          }}
        />
      )}
    </div>
  );
}

/* ========== 新規作成モーダル ========== */
function CreatePatternModal({
  onClose,
  onCreate,
}: {
  onClose: () => void;
  onCreate: (id: string) => void;
}) {
  const [form, setForm] = useState({
    pattern_id: "",
    pattern_name: "",
    source_type: "csv",
    target_type: "csv",
    task_type: "Mapping",
    description: "",
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  // TypeComboBox uses shared options

  const handleSubmit = async () => {
    if (!form.pattern_id || !form.pattern_name) {
      setError("パターンIDとパターン名は必須です");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const res = await fetch(`${API}/api/patterns`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          data_flow: [
            { step: 1, component: "Source", detail: "データ取得" },
            { step: 2, component: "Mapping", detail: "変換・マッピング" },
            { step: 3, component: "Target", detail: "データ出力" },
          ],
          iics_components: ["Mapping Task"],
          notes: [],
        }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.detail || "作成に失敗しました");
      }
      const data = await res.json();
      onCreate(data.id);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "作成に失敗しました");
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <div className="bg-white rounded-xl shadow-xl p-6 w-full max-w-lg mx-4">
        <h2 className="text-lg font-bold text-slate-800 mb-4">新規パターン作成</h2>

        {error && <div className="mb-3 bg-red-50 text-red-600 text-sm p-2 rounded">{error}</div>}

        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-500 mb-1">パターンID *</label>
              <input
                value={form.pattern_id}
                onChange={(e) => setForm({ ...form, pattern_id: e.target.value })}
                placeholder="PTN-13"
                className="w-full border border-slate-300 rounded px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">タスク種別</label>
              <select
                value={form.task_type}
                onChange={(e) => setForm({ ...form, task_type: e.target.value })}
                className="w-full border border-slate-300 rounded px-3 py-2 text-sm"
              >
                <option value="Mapping">Mapping</option>
                <option value="Synchronization">Synchronization</option>
                <option value="Replication">Replication</option>
                <option value="Mass Ingestion">Mass Ingestion</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs text-slate-500 mb-1">パターン名 *</label>
            <input
              value={form.pattern_name}
              onChange={(e) => setForm({ ...form, pattern_name: e.target.value })}
              placeholder="例: カスタムAPI to DB連携"
              className="w-full border border-slate-300 rounded px-3 py-2 text-sm"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <TypeComboBox
              label="ソース種別"
              value={form.source_type}
              onChange={(v) => setForm({ ...form, source_type: v })}
            />
            <TypeComboBox
              label="ターゲット種別"
              value={form.target_type}
              onChange={(v) => setForm({ ...form, target_type: v })}
            />
          </div>

          <div>
            <label className="block text-xs text-slate-500 mb-1">説明</label>
            <textarea
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="このパターンの説明..."
              rows={2}
              className="w-full border border-slate-300 rounded px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div className="flex justify-end gap-2 mt-5">
          <button onClick={onClose} className="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded-lg">
            キャンセル
          </button>
          <button
            onClick={handleSubmit}
            disabled={saving}
            className="px-4 py-2 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50"
          >
            {saving ? "作成中..." : "作成"}
          </button>
        </div>
      </div>
    </div>
  );
}
