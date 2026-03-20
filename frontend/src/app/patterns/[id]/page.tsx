"use client";

import { useEffect, useState, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import MermaidEditor from "@/components/patterns/MermaidEditor";
import TypeComboBox, { typeLabelMap, typeColorMap } from "@/components/patterns/TypeComboBox";
import SelectWithCustom from "@/components/ui/SelectWithCustom";

const API = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

interface DataFlowStep {
  step: number;
  component: string;
  detail: string;
}

interface PatternDetail {
  id: string;
  pattern_id: string;
  pattern_name: string;
  source_type: string;
  target_type: string;
  task_type: string;
  description: string;
  recommended_processing: string;
  data_flow: DataFlowStep[];
  iics_components: string[];
  notes: string[];
  mermaid: string;
  trigger_type: string | null;
  scheduler: string | null;
  frequency: string | null;
  data_volume: string | null;
  infra_config: InfraConfig;
  is_custom: number;
}

interface InfraConfig {
  secure_agent_location?: string;
  runtime_environment?: string;
  source_connection_type?: string;
  target_connection_type?: string;
  network_config?: string;
  file_storage_location?: string;
  error_notification?: string;
  monitoring?: string;
  pre_post_processing?: string;
  other_notes?: string;
}

const typeLabel = typeLabelMap;

const processingLabel: Record<string, string> = {
  full_replace: "洗替（Full Replace）",
  differential: "差分同期（Differential）",
};

export default function PatternDetailPage() {
  const params = useParams();
  const router = useRouter();
  const id = params.id as string;
  const [pattern, setPattern] = useState<PatternDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState("");

  // Editable state
  const [form, setForm] = useState<Partial<PatternDetail>>({});

  const load = useCallback(() => {
    fetch(`${API}/api/patterns/${id}`)
      .then((r) => {
        if (!r.ok) throw new Error("パターンが見つかりません");
        return r.json();
      })
      .then((data) => {
        setPattern(data);
        setForm(data);
        setLoading(false);
      })
      .catch((e) => {
        setError(e.message);
        setLoading(false);
      });
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  // Mermaid rendering
  useEffect(() => {
    const mermaidCode = editing ? form.mermaid : pattern?.mermaid;
    if (!mermaidCode) return;
    const el = document.getElementById("mermaid-diagram");
    if (!el) return;

    import("mermaid").then((mermaid) => {
      mermaid.default.initialize({ startOnLoad: false, theme: "default", securityLevel: "loose" });
      const svgId = "mermaid-svg-" + Date.now();
      mermaid.default.render(svgId, mermaidCode).then(({ svg }) => {
        el.innerHTML = svg;
      }).catch(() => {
        el.innerHTML = `<pre class="text-xs bg-slate-50 p-4 rounded overflow-auto whitespace-pre-wrap">${mermaidCode}</pre>`;
      });
    }).catch(() => {
      el.innerHTML = `<pre class="text-xs bg-slate-50 p-4 rounded overflow-auto whitespace-pre-wrap">${mermaidCode}</pre>`;
    });
  }, [pattern, editing, form.mermaid]);

  const handleSave = async () => {
    setSaving(true);
    setSaveMsg("");
    try {
      const res = await fetch(`${API}/api/patterns/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pattern_name: form.pattern_name,
          source_type: form.source_type,
          target_type: form.target_type,
          task_type: form.task_type,
          description: form.description,
          recommended_processing: form.recommended_processing,
          data_flow: form.data_flow,
          iics_components: form.iics_components,
          notes: form.notes,
          mermaid: form.mermaid,
          trigger_type: form.trigger_type,
          scheduler: form.scheduler,
          frequency: form.frequency,
          data_volume: form.data_volume,
          infra_config: form.infra_config,
        }),
      });
      if (!res.ok) throw new Error("保存に失敗しました");
      const data = await res.json();
      setPattern(data);
      setForm(data);
      setEditing(false);
      setSaveMsg("保存しました");
      setTimeout(() => setSaveMsg(""), 2000);
    } catch {
      setSaveMsg("保存に失敗しました");
    }
    setSaving(false);
  };

  const handleDelete = async () => {
    if (!confirm(`「${pattern?.pattern_name}」を削除しますか？この操作は取り消せません。`)) return;
    await fetch(`${API}/api/patterns/${id}`, { method: "DELETE" });
    router.push("/patterns");
  };

  const handleCancel = () => {
    setForm(pattern || {});
    setEditing(false);
  };

  // Helper to update notes array
  const updateNote = (idx: number, value: string) => {
    const arr = [...(form.notes || [])];
    arr[idx] = value;
    setForm({ ...form, notes: arr });
  };
  const addNote = () => setForm({ ...form, notes: [...(form.notes || []), ""] });
  const removeNote = (idx: number) => {
    const arr = [...(form.notes || [])];
    arr.splice(idx, 1);
    setForm({ ...form, notes: arr });
  };

  // Helper to update components array
  const updateComponent = (idx: number, value: string) => {
    const arr = [...(form.iics_components || [])];
    arr[idx] = value;
    setForm({ ...form, iics_components: arr });
  };
  const addComponent = () => setForm({ ...form, iics_components: [...(form.iics_components || []), ""] });
  const removeComponent = (idx: number) => {
    const arr = [...(form.iics_components || [])];
    arr.splice(idx, 1);
    setForm({ ...form, iics_components: arr });
  };

  // Helper to update data_flow
  const updateFlowStep = (idx: number, field: keyof DataFlowStep, value: string | number) => {
    const arr = [...(form.data_flow || [])];
    arr[idx] = { ...arr[idx], [field]: value };
    setForm({ ...form, data_flow: arr });
  };
  const addFlowStep = () => {
    const arr = [...(form.data_flow || [])];
    arr.push({ step: arr.length + 1, component: "", detail: "" });
    setForm({ ...form, data_flow: arr });
  };
  const removeFlowStep = (idx: number) => {
    const arr = [...(form.data_flow || [])];
    arr.splice(idx, 1);
    // Renumber steps
    arr.forEach((s, i) => (s.step = i + 1));
    setForm({ ...form, data_flow: arr });
  };

  if (loading) {
    return <div className="p-6 text-center text-slate-400">読み込み中...</div>;
  }

  if (error || !pattern) {
    return (
      <div className="p-6">
        <Link href="/patterns" className="text-blue-600 hover:underline text-sm">← パターン一覧に戻る</Link>
        <div className="mt-6 bg-red-50 text-red-600 p-4 rounded-lg">{error || "パターンが見つかりません"}</div>
      </div>
    );
  }

  const p = editing ? form : pattern;

  return (
    <div className="p-6">
      <div className="flex items-center justify-between mb-2">
        <Link href="/patterns" className="text-blue-600 hover:underline text-sm">← パターン一覧に戻る</Link>
        <div className="flex items-center gap-2">
          {saveMsg && (
            <span className={`text-sm ${saveMsg.includes("失敗") ? "text-red-500" : "text-green-600"}`}>
              {saveMsg}
            </span>
          )}
          {editing ? (
            <>
              <button onClick={handleCancel} className="px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-100 rounded-lg">
                キャンセル
              </button>
              <button
                onClick={handleSave}
                disabled={saving}
                className="px-4 py-1.5 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50"
              >
                {saving ? "保存中..." : "保存"}
              </button>
            </>
          ) : (
            <>
              <button
                onClick={() => setEditing(true)}
                className="px-4 py-1.5 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700"
              >
                編集
              </button>
              <button
                onClick={handleDelete}
                className="px-3 py-1.5 text-sm text-red-500 hover:bg-red-50 rounded-lg"
              >
                削除
              </button>
            </>
          )}
        </div>
      </div>

      {/* ヘッダー */}
      <div className="mt-2 mb-6">
        <div className="flex items-center gap-3 mb-2">
          <span className="text-xs font-mono bg-slate-100 text-slate-500 px-2 py-0.5 rounded">
            {pattern.pattern_id}
          </span>
          {editing ? (
            <select
              value={form.task_type || ""}
              onChange={(e) => setForm({ ...form, task_type: e.target.value })}
              className="text-xs border border-slate-300 rounded px-2 py-0.5"
            >
              <option value="Mapping">Mapping</option>
              <option value="Synchronization">Synchronization</option>
              <option value="Replication">Replication</option>
              <option value="Mass Ingestion">Mass Ingestion</option>
            </select>
          ) : (
            <span className="text-xs font-medium bg-amber-50 text-amber-700 px-2 py-0.5 rounded">
              {p?.task_type}
            </span>
          )}
        </div>
        {editing ? (
          <input
            value={form.pattern_name || ""}
            onChange={(e) => setForm({ ...form, pattern_name: e.target.value })}
            className="text-2xl font-bold text-slate-800 border border-slate-300 rounded px-2 py-1 w-full"
          />
        ) : (
          <h1 className="text-2xl font-bold text-slate-800">{p?.pattern_name}</h1>
        )}
        {editing ? (
          <textarea
            value={form.description || ""}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            rows={2}
            className="text-sm text-slate-500 mt-1 border border-slate-300 rounded px-2 py-1 w-full"
          />
        ) : (
          <p className="text-sm text-slate-500 mt-1">{p?.description}</p>
        )}
      </div>

      {/* データフロー図 (Mermaid) */}
      <section className="bg-white border border-slate-200 rounded-lg p-6 mb-4">
        <h2 className="font-bold text-slate-700 mb-4">データフロー図</h2>
        {editing ? (
          <MermaidEditor
            mermaid={form.mermaid || ""}
            onChange={(code) => setForm({ ...form, mermaid: code })}
          />
        ) : (
          <div id="mermaid-diagram" className="flex justify-center min-h-[120px] items-center text-slate-400">
            図を読み込み中...
          </div>
        )}
      </section>

      {/* 基本情報 */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
        <section className="bg-white border border-slate-200 rounded-lg p-5">
          <h2 className="font-bold text-slate-700 mb-3">基本情報</h2>
          {editing ? (
            <div className="space-y-3">
              <TypeComboBox
                label="ソース種別"
                value={form.source_type || ""}
                onChange={(v) => setForm({ ...form, source_type: v })}
              />
              <TypeComboBox
                label="ターゲット種別"
                value={form.target_type || ""}
                onChange={(v) => setForm({ ...form, target_type: v })}
              />
              <div>
                <label className="block text-xs text-slate-500 mb-1">推奨処理方式</label>
                <select
                  value={form.recommended_processing || ""}
                  onChange={(e) => setForm({ ...form, recommended_processing: e.target.value })}
                  className="w-full border border-slate-300 rounded px-3 py-2 text-sm"
                >
                  <option value="full_replace">洗替（Full Replace）</option>
                  <option value="differential">差分同期（Differential）</option>
                </select>
              </div>
            </div>
          ) : (
            <table className="w-full text-sm">
              <tbody>
                <tr className="border-b border-slate-50">
                  <td className="py-2 text-slate-500 w-32">ソース</td>
                  <td className="py-2 font-medium">{typeLabel[p?.source_type || ""] || p?.source_type}</td>
                </tr>
                <tr className="border-b border-slate-50">
                  <td className="py-2 text-slate-500">ターゲット</td>
                  <td className="py-2 font-medium">{typeLabel[p?.target_type || ""] || p?.target_type}</td>
                </tr>
                <tr className="border-b border-slate-50">
                  <td className="py-2 text-slate-500">タスク種別</td>
                  <td className="py-2 font-medium">{p?.task_type}</td>
                </tr>
                <tr>
                  <td className="py-2 text-slate-500">推奨処理方式</td>
                  <td className="py-2 font-medium">{processingLabel[p?.recommended_processing || ""] || p?.recommended_processing}</td>
                </tr>
              </tbody>
            </table>
          )}
        </section>

        <section className="bg-white border border-slate-200 rounded-lg p-5">
          <h2 className="font-bold text-slate-700 mb-3">IICS コンポーネント</h2>
          {editing ? (
            <div className="space-y-2">
              {(form.iics_components || []).map((c, i) => (
                <div key={i} className="flex items-center gap-2">
                  <span className="text-xs text-slate-400 w-5">{i + 1}</span>
                  <input
                    value={c}
                    onChange={(e) => updateComponent(i, e.target.value)}
                    className="flex-1 border border-slate-300 rounded px-2 py-1 text-sm"
                  />
                  <button onClick={() => removeComponent(i)} className="text-red-400 hover:text-red-600 text-sm">✕</button>
                </div>
              ))}
              <button onClick={addComponent} className="text-xs text-blue-600 hover:underline">+ コンポーネント追加</button>
            </div>
          ) : (
            <ul className="space-y-2">
              {(p?.iics_components || []).map((c, i) => (
                <li key={i} className="flex items-center gap-2 text-sm">
                  <span className="w-5 h-5 bg-blue-100 text-blue-600 rounded flex items-center justify-center text-xs font-bold">
                    {i + 1}
                  </span>
                  {c}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* データフロー手順 */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 mb-4">
        <h2 className="font-bold text-slate-700 mb-3">データフロー手順</h2>
        {editing ? (
          <div className="space-y-2">
            {(form.data_flow || []).map((step, i) => (
              <div key={i} className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-lg p-3">
                <span className="text-xs text-slate-400 w-12">Step {step.step}</span>
                <input
                  value={step.component}
                  onChange={(e) => updateFlowStep(i, "component", e.target.value)}
                  placeholder="コンポーネント名"
                  className="w-32 border border-slate-300 rounded px-2 py-1 text-sm"
                />
                <input
                  value={step.detail}
                  onChange={(e) => updateFlowStep(i, "detail", e.target.value)}
                  placeholder="詳細"
                  className="flex-1 border border-slate-300 rounded px-2 py-1 text-sm"
                />
                <button onClick={() => removeFlowStep(i)} className="text-red-400 hover:text-red-600 text-sm">✕</button>
              </div>
            ))}
            <button onClick={addFlowStep} className="text-xs text-blue-600 hover:underline">+ ステップ追加</button>
          </div>
        ) : (
          <div className="flex items-center gap-2 flex-wrap">
            {(p?.data_flow || []).map((step, i) => (
              <div key={i} className="flex items-center gap-2">
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-center min-w-[160px]">
                  <div className="text-xs text-slate-400 mb-1">Step {step.step}</div>
                  <div className="font-medium text-sm text-slate-700">{step.component}</div>
                  <div className="text-xs text-slate-500 mt-1">{step.detail}</div>
                </div>
                {i < (p?.data_flow?.length || 0) - 1 && (
                  <span className="text-slate-300 text-xl">→</span>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 注意事項 */}
      <section className="bg-white border border-slate-200 rounded-lg p-5">
        <h2 className="font-bold text-slate-700 mb-3">⚠️ 注意事項・ベストプラクティス</h2>
        {editing ? (
          <div className="space-y-2">
            {(form.notes || []).map((note, i) => (
              <div key={i} className="flex items-center gap-2">
                <span className="text-amber-500">•</span>
                <input
                  value={note}
                  onChange={(e) => updateNote(i, e.target.value)}
                  className="flex-1 border border-slate-300 rounded px-2 py-1 text-sm"
                />
                <button onClick={() => removeNote(i)} className="text-red-400 hover:text-red-600 text-sm">✕</button>
              </div>
            ))}
            <button onClick={addNote} className="text-xs text-blue-600 hover:underline">+ 注意事項追加</button>
          </div>
        ) : (
          <ul className="space-y-2">
            {(p?.notes || []).map((note, i) => (
              <li key={i} className="flex gap-2 text-sm text-slate-600">
                <span className="text-amber-500 mt-0.5">•</span>
                {note}
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* 実行方式・運用情報 */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 mt-4">
        <h2 className="font-bold text-slate-700 mb-3">🕐 実行方式・運用情報</h2>
        {editing ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <SelectWithCustom
              label="実行トリガー"
              value={form.trigger_type || ""}
              onChange={(v) => setForm({ ...form, trigger_type: v })}
              options={["未設定", "スケジュール実行（定時）", "ファイルトリガー（ファイル到着検知）", "イベント駆動（API呼出等）", "手動実行", "リアルタイム（CDC等）", "メッセージキュー連携", "Webhook受信"]}
            />
            <SelectWithCustom
              label="スケジューラー / 起動方式"
              value={form.scheduler || ""}
              onChange={(v) => setForm({ ...form, scheduler: v })}
              options={["未設定", "IICS スケジュール", "JP1/AJS", "cron / タスクスケジューラ", "シェルスクリプト（REST API経由）", "Apache Airflow", "AWS Step Functions", "Azure Data Factory", "Rundeck", "Systemwalker"]}
            />
            <SelectWithCustom
              label="連携頻度"
              value={form.frequency || ""}
              onChange={(v) => setForm({ ...form, frequency: v })}
              options={["未設定", "リアルタイム", "ニアリアルタイム（数秒〜数分）", "数分間隔", "1時間毎", "日次（1日1回）", "日次（複数回）", "週次", "月次", "随時（手動）"]}
            />
            <SelectWithCustom
              label="データ量目安"
              value={form.data_volume || ""}
              onChange={(v) => setForm({ ...form, data_volume: v })}
              options={["未設定", "少量（～1,000件）", "中量（1,000～10,000件）", "大量（10,000～100,000件）", "超大量（100,000件～）", "～10MB", "10MB～100MB", "100MB～1GB", "1GB以上"]}
            />
          </div>
        ) : (
          <table className="w-full text-sm">
            <tbody>
              <tr className="border-b border-slate-50">
                <td className="py-2 text-slate-500 w-40">実行トリガー</td>
                <td className="py-2 font-medium">{p?.trigger_type || "未設定"}</td>
              </tr>
              <tr className="border-b border-slate-50">
                <td className="py-2 text-slate-500">スケジューラー</td>
                <td className="py-2 font-medium">{p?.scheduler || "未設定"}</td>
              </tr>
              <tr className="border-b border-slate-50">
                <td className="py-2 text-slate-500">連携頻度</td>
                <td className="py-2 font-medium">{p?.frequency || "未設定"}</td>
              </tr>
              <tr>
                <td className="py-2 text-slate-500">データ量目安</td>
                <td className="py-2 font-medium">{p?.data_volume || "未設定"}</td>
              </tr>
            </tbody>
          </table>
        )}
      </section>

      {/* IICS周辺システム構成 */}
      <InfraConfigSection
        editing={editing}
        config={(editing ? form.infra_config : pattern?.infra_config) || {}}
        onChange={(cfg) => setForm({ ...form, infra_config: cfg })}
      />
    </div>
  );
}

/* ===== IICS周辺システム構成セクション ===== */
const INFRA_FIELDS: { key: keyof InfraConfig; label: string; type: "select" | "text" | "textarea"; options?: string[]; help?: string }[] = [
  {
    key: "secure_agent_location",
    label: "Secure Agent 配置",
    type: "select",
    options: ["未設定", "オンプレミス", "AWS EC2", "Azure VM", "GCP Compute Engine", "IICS Hosted Agent", "その他"],
    help: "Secure Agentの配置場所（オンプレ or クラウドVM等）",
  },
  {
    key: "runtime_environment",
    label: "ランタイム環境",
    type: "select",
    options: ["未設定", "CDI (Cloud Data Integration)", "CAI (Cloud Application Integration)", "CDI-E (Elastic)", "Mass Ingestion", "Data Quality"],
    help: "利用するIICSランタイム環境",
  },
  {
    key: "source_connection_type",
    label: "ソース接続方式",
    type: "select",
    options: ["未設定", "JDBC", "ODBC", "Salesforce Connector", "REST V2 Connector", "File (Local)", "File (SFTP/S3)", "Kafka", "その他"],
    help: "ソースへの接続コネクタ種別",
  },
  {
    key: "target_connection_type",
    label: "ターゲット接続方式",
    type: "select",
    options: ["未設定", "JDBC", "ODBC", "Salesforce Connector", "REST V2 Connector", "File (Local)", "File (SFTP/S3)", "Kafka", "その他"],
    help: "ターゲットへの接続コネクタ種別",
  },
  {
    key: "network_config",
    label: "ネットワーク構成",
    type: "select",
    options: ["未設定", "インターネット経由（直接）", "VPN接続", "AWS PrivateLink", "Azure Private Endpoint", "専用線", "プロキシ経由", "その他"],
    help: "Secure Agentと接続先間のネットワーク経路",
  },
  {
    key: "file_storage_location",
    label: "ファイル配置場所",
    type: "select",
    options: ["未設定", "Secure Agent ローカル", "共有ファイルサーバ（NAS）", "AWS S3", "Azure Blob Storage", "GCS", "SFTP サーバ", "該当なし"],
    help: "ファイル連携の場合のファイル格納場所",
  },
  {
    key: "error_notification",
    label: "エラー通知方式",
    type: "select",
    options: ["未設定", "IICS メール通知", "JP1 アラート", "Slack 通知", "Teams 通知", "PagerDuty", "カスタムWebhook", "メール（SMTP）", "その他"],
    help: "エラー発生時の通知先・通知方法",
  },
  {
    key: "monitoring",
    label: "監視・ログ",
    type: "select",
    options: ["未設定", "IICS Monitor", "IICS Activity Log", "外部監視ツール（Zabbix/Datadog等）", "CloudWatch/Azure Monitor", "JP1/IM", "その他"],
    help: "実行監視・ログ収集の方式",
  },
  {
    key: "pre_post_processing",
    label: "前後処理",
    type: "textarea",
    help: "Taskflow内の前処理（ファイル移動、TRUNCATE等）、後処理（ファイルアーカイブ、通知等）を記載",
  },
  {
    key: "other_notes",
    label: "その他のインフラ備考",
    type: "textarea",
    help: "認証方式、証明書管理、IP制限、セキュリティ要件等",
  },
];

function InfraConfigSection({
  editing,
  config,
  onChange,
}: {
  editing: boolean;
  config: InfraConfig;
  onChange: (cfg: InfraConfig) => void;
}) {
  const update = (key: keyof InfraConfig, value: string) => {
    onChange({ ...config, [key]: value });
  };

  return (
    <section className="bg-white border border-slate-200 rounded-lg p-5 mt-4">
      <h2 className="font-bold text-slate-700 mb-3">🖥️ IICS周辺システム構成</h2>
      <p className="text-xs text-slate-400 mb-4">Secure Agent配置、接続方式、ネットワーク、監視等のインフラ設計情報</p>
      {editing ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {INFRA_FIELDS.map((field) => (
            <div key={field.key} className={field.type === "textarea" ? "md:col-span-2" : ""}>
              {field.type === "select" && field.options ? (
                <SelectWithCustom
                  label={field.label}
                  value={config[field.key] || ""}
                  onChange={(v) => update(field.key, v)}
                  options={field.options}
                  help={field.help}
                />
              ) : field.type === "textarea" ? (
                <>
                  <label className="block text-xs text-slate-500 mb-1">{field.label}</label>
                  <textarea
                    value={config[field.key] || ""}
                    onChange={(e) => update(field.key, e.target.value)}
                    rows={2}
                    placeholder={field.help}
                    className="w-full border border-slate-300 rounded px-3 py-2 text-sm"
                  />
                </>
              ) : (
                <>
                  <label className="block text-xs text-slate-500 mb-1">{field.label}</label>
                  <input
                    value={config[field.key] || ""}
                    onChange={(e) => update(field.key, e.target.value)}
                    placeholder={field.help}
                    className="w-full border border-slate-300 rounded px-3 py-2 text-sm"
                  />
                  {field.help && <p className="text-xs text-slate-400 mt-0.5">{field.help}</p>}
                </>
              )}
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-1">
          {INFRA_FIELDS.map((field) => {
            const value = config[field.key];
            return (
              <div key={field.key} className={`py-2 border-b border-slate-50 ${field.type === "textarea" ? "md:col-span-2" : ""}`}>
                <span className="text-xs text-slate-500">{field.label}</span>
                <div className="text-sm font-medium mt-0.5 whitespace-pre-wrap">{value || "未設定"}</div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
