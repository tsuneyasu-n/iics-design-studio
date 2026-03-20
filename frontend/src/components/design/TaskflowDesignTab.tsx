"use client";

import { useState, useEffect, useMemo } from "react";
import { apiClient } from "@/lib/api";
import {
  TaskDesign,
  TaskflowDesign,
  TaskflowStep,
  TaskflowStepType,
  TaskflowParameter,
  AssignmentEntry,
  TASK_TYPE_ICONS,
  IICSTaskType,
  TASKFLOW_STEP_TYPE_META,
  AdvancedSchedule,
  DEFAULT_ADVANCED_SCHEDULE,
  MonitoringConfig,
  AlertChannel,
  DEFAULT_MONITORING_CONFIG,
} from "@/types/design";

/* ─────────── 定数 ─────────── */

interface Props {
  designDocId: string;
  onMessage: (msg: string) => void;
}

// Tailwind色クラスマッピング（TASKFLOW_STEP_TYPE_METAのcolorキーからBG/Borderクラスを導出）
const COLOR_CLASS_MAP: Record<string, { bgClass: string; borderClass: string }> = {
  blue:    { bgClass: "bg-blue-50",    borderClass: "border-blue-300" },
  gray:    { bgClass: "bg-gray-50",    borderClass: "border-gray-300" },
  amber:   { bgClass: "bg-amber-50",   borderClass: "border-amber-300" },
  purple:  { bgClass: "bg-purple-50",  borderClass: "border-purple-300" },
  orange:  { bgClass: "bg-orange-50",  borderClass: "border-orange-300" },
  teal:    { bgClass: "bg-teal-50",    borderClass: "border-teal-300" },
  indigo:  { bgClass: "bg-indigo-50",  borderClass: "border-indigo-300" },
  cyan:    { bgClass: "bg-cyan-50",    borderClass: "border-cyan-300" },
  emerald: { bgClass: "bg-emerald-50", borderClass: "border-emerald-300" },
  pink:    { bgClass: "bg-pink-50",    borderClass: "border-pink-300" },
  slate:   { bgClass: "bg-slate-50",   borderClass: "border-slate-300" },
};

const STEP_TYPES: Record<string, { label: string; icon: string; color: string; bgClass: string; borderClass: string; description: string }> =
  Object.fromEntries(
    Object.entries(TASKFLOW_STEP_TYPE_META).map(([key, meta]) => {
      const cls = COLOR_CLASS_MAP[meta.color] || COLOR_CLASS_MAP.gray;
      return [key, { label: meta.label, icon: meta.icon, color: meta.color, ...cls, description: meta.description }];
    })
  );

// ルーティング先の特殊値
const ROUTE_END_SUCCESS = "end_success";
const ROUTE_END_FAILURE = "end_failure";
// レガシー値→正規値の変換テーブル
const ROUTE_SUCCESS_ALIASES = new Set(["end", "end_success", "complete", "finish"]);
const ROUTE_FAILURE_ALIASES = new Set(["abort", "end_failure", "fail", "error"]);

function stepId(idx: number) { return `step_${idx + 1}`; }

/** レガシールーティング値を正規化（"next" → step_N, "end" → end_success, "abort" → end_failure） */
function normalizeSteps(rawSteps: TaskflowStep[]): TaskflowStep[] {
  return rawSteps.map((s, i) => {
    const normalize = (route: string | undefined): string => {
      if (!route) return ROUTE_END_SUCCESS;
      if (route === "next") return i + 1 < rawSteps.length ? stepId(i + 1) : ROUTE_END_SUCCESS;
      if (ROUTE_SUCCESS_ALIASES.has(route)) return ROUTE_END_SUCCESS;
      if (ROUTE_FAILURE_ALIASES.has(route)) return ROUTE_END_FAILURE;
      // "goto_post" のようなカスタム値 → step名からインデックスを探す
      const targetIdx = rawSteps.findIndex((t) => t.task_name?.includes(route.replace("goto_", "")));
      if (targetIdx >= 0) return stepId(targetIdx);
      // step_N形式ならそのまま
      if (/^step_\d+$/.test(route)) return route;
      // 不明な値はend_failureへ
      return ROUTE_END_FAILURE;
    };
    return {
      ...s,
      on_success: normalize(s.on_success),
      on_failure: s.on_failure === "notify_and_end" ? ROUTE_END_FAILURE : (ROUTE_FAILURE_ALIASES.has(s.on_failure || "") ? ROUTE_END_FAILURE : normalize(s.on_failure)),
    };
  });
}

function routeLabel(route: string | undefined, steps: TaskflowStep[]): string {
  if (!route) return "—";
  if (route === ROUTE_END_SUCCESS) return "End（成功）";
  if (route === ROUTE_END_FAILURE) return "End（失敗）";
  const match = route.match(/^step_(\d+)$/);
  if (match) {
    const idx = Number(match[1]) - 1;
    const s = steps[idx];
    if (s) {
      const info = STEP_TYPES[s.step_type];
      return `Step ${match[1]}: ${info?.icon || ""} ${s.task_name || info?.label || s.step_type}`;
    }
  }
  return route;
}

/* ─────────── コンポーネント ─────────── */

export default function TaskflowDesignTab({ designDocId, onMessage }: Props) {
  const [taskflow, setTaskflow] = useState<TaskflowDesign | null>(null);
  const [tasks, setTasks] = useState<TaskDesign[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [selectedStep, setSelectedStep] = useState<number | null>(null);
  const [showStepMenu, setShowStepMenu] = useState(false);

  const [form, setForm] = useState({
    taskflow_name: "",
    description: "",
    // schedule は Taskflow外だが、設計メモとして保持
    execution_trigger: "",
    schedule_expression: "",
  });
  const [steps, setSteps] = useState<TaskflowStep[]>([]);
  // パラメータ定義 (Taskflow の入出力パラメータ)
  const [parameters, setParameters] = useState<{ name: string; type: string; direction: "in" | "out" | "inout"; default_value: string }[]>([]);
  // エラーハンドリング（デフォルト設定 - 各ステップに適用）
  const [errorHandling, setErrorHandling] = useState({
    retry_count: 3,
    retry_interval: 300,
    timeout_seconds: 3600,
    error_notification_email: "",
    error_notification_method: "IICS Email",
  });
  // 高度なスケジュール設定
  const [showAdvancedSchedule, setShowAdvancedSchedule] = useState(false);
  const [advancedSchedule, setAdvancedSchedule] = useState<AdvancedSchedule>({ ...DEFAULT_ADVANCED_SCHEDULE });
  // モニタリング・SLA設定
  const [showMonitoring, setShowMonitoring] = useState(false);
  const [monitoring, setMonitoring] = useState<MonitoringConfig>({ ...DEFAULT_MONITORING_CONFIG });

  useEffect(() => {
    Promise.all([
      apiClient<TaskflowDesign>(`/api/design/${designDocId}/taskflow`).catch(() => null),
      apiClient<TaskDesign[]>(`/api/design/${designDocId}/tasks`).catch(() => []),
    ]).then(([tf, t]) => {
      setTaskflow(tf);
      setTasks(t as TaskDesign[]);
      if (tf) {
        setForm({
          taskflow_name: tf.taskflow_name || "",
          description: tf.description || "",
          execution_trigger: tf.execution_trigger || "",
          schedule_expression: tf.schedule_expression || "",
        });
        try { setSteps(tf.steps_json ? normalizeSteps(JSON.parse(tf.steps_json)) : []); } catch { setSteps([]); }
        try { setParameters(tf.parameters_json ? JSON.parse(tf.parameters_json) : []); } catch { setParameters([]); }
        try { setErrorHandling(tf.error_handling_json ? { ...errorHandling, ...JSON.parse(tf.error_handling_json) } : errorHandling); } catch { /* defaults */ }
        // notifications_json に advanced_schedule + monitoring を保存
        try {
          if (tf.notifications_json) {
            const nj = JSON.parse(tf.notifications_json);
            if (nj.advanced_schedule) setAdvancedSchedule({ ...DEFAULT_ADVANCED_SCHEDULE, ...nj.advanced_schedule });
            if (nj.monitoring) setMonitoring({ ...DEFAULT_MONITORING_CONFIG, ...nj.monitoring });
          }
        } catch { /* defaults */ }
      }
      setLoading(false);
    });
  }, [designDocId]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const updated = await apiClient<TaskflowDesign>(`/api/design/${designDocId}/taskflow`, {
        method: "PUT",
        body: JSON.stringify({
          taskflow_name: form.taskflow_name,
          description: form.description,
          execution_trigger: form.execution_trigger,
          schedule_expression: form.schedule_expression,
          steps_json: JSON.stringify(steps),
          parameters_json: JSON.stringify(parameters),
          error_handling_json: JSON.stringify(errorHandling),
          notifications_json: JSON.stringify({ advanced_schedule: advancedSchedule, monitoring }),
        }),
      });
      setTaskflow(updated);
      setEditing(false);
      onMessage("タスクフロー設計を保存しました");
    } catch (err) {
      onMessage(err instanceof Error ? err.message : "保存エラー");
    } finally { setSaving(false); }
  };

  const addStep = (type: string) => {
    const newIdx = steps.length;
    const newStep: TaskflowStep = {
      step_order: newIdx + 1,
      step_type: type as TaskflowStep["step_type"],
      task_name: type === "task" && tasks.length > 0 ? tasks[0].task_name : undefined,
      task_design_id: type === "task" && tasks.length > 0 ? tasks[0].id : undefined,
      on_success: ROUTE_END_SUCCESS,
      on_failure: ROUTE_END_FAILURE,
      retry_count: 3,
      retry_interval: 300,
      timeout_seconds: 3600,
    };
    // 前のステップがあれば、その成功先を新ステップに向ける
    const updated = [...steps];
    if (updated.length > 0) {
      const last = updated[updated.length - 1];
      if (last.on_success === ROUTE_END_SUCCESS) {
        updated[updated.length - 1] = { ...last, on_success: stepId(newIdx) };
      }
    }
    setSteps([...updated, newStep]);
    setSelectedStep(newIdx);
  };

  const updateStep = (index: number, updates: Partial<TaskflowStep>) => {
    const ns = [...steps];
    ns[index] = { ...ns[index], ...updates };
    setSteps(ns);
  };

  const removeStep = (index: number) => {
    const removedId = stepId(index);
    const ns = steps.filter((_, i) => i !== index);
    ns.forEach((s, i) => {
      s.step_order = i + 1;
      // ルーティング修正: 削除されたステップを指していたら end_success に
      if (s.on_success === removedId) s.on_success = ROUTE_END_SUCCESS;
      if (s.on_failure === removedId) s.on_failure = ROUTE_END_FAILURE;
      // step番号もズレるので再計算
    });
    // step番号のリナンバリング
    ns.forEach((s, i) => {
      const renumber = (route: string | undefined) => {
        if (!route) return route;
        const m = route.match(/^step_(\d+)$/);
        if (m) {
          const oldIdx = Number(m[1]) - 1;
          if (oldIdx > index) return stepId(oldIdx - 1);
        }
        return route;
      };
      s.on_success = renumber(s.on_success);
      s.on_failure = renumber(s.on_failure);
      if (s.true_path) s.true_path = renumber(s.true_path);
      if (s.false_path) s.false_path = renumber(s.false_path);
    });
    setSteps(ns);
    setSelectedStep(null);
  };

  // ルーティング先の選択肢
  const routeOptions = useMemo(() => {
    const opts: { value: string; label: string }[] = [];
    steps.forEach((s, i) => {
      const info = STEP_TYPES[s.step_type];
      opts.push({ value: stepId(i), label: `Step ${i + 1}: ${info?.icon || ""} ${s.task_name || info?.label || ""}` });
    });
    opts.push({ value: ROUTE_END_SUCCESS, label: "✅ End（成功）" });
    opts.push({ value: ROUTE_END_FAILURE, label: "❌ End（失敗）" });
    return opts;
  }, [steps]);

  // 成功パスを辿って順序を取得
  const successPath = useMemo(() => {
    const path: number[] = [];
    const visited = new Set<string>();
    let current: string | undefined = steps.length > 0 ? stepId(0) : undefined;
    while (current && !visited.has(current)) {
      visited.add(current);
      const m = current.match(/^step_(\d+)$/);
      if (!m) break;
      const idx = Number(m[1]) - 1;
      if (idx < 0 || idx >= steps.length) break;
      path.push(idx);
      current = steps[idx].on_success;
    }
    return path;
  }, [steps]);

  // 失敗先のステップを収集
  const failureTargets = useMemo(() => {
    const targets = new Set<string>();
    steps.forEach((s) => {
      if (s.on_failure && s.on_failure !== ROUTE_END_FAILURE) {
        targets.add(s.on_failure);
      }
    });
    return targets;
  }, [steps]);

  if (loading) return <div className="p-8 text-gray-400 text-sm">読み込み中...</div>;

  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-200">
      {/* ヘッダー */}
      <div className="px-5 py-3 border-b flex items-center justify-between">
        <div className="flex items-center gap-3">
          <h3 className="font-semibold text-gray-800">Taskflow 設計</h3>
          {form.taskflow_name && (
            <span className="text-xs font-mono bg-purple-50 text-purple-700 px-2 py-0.5 rounded-md border border-purple-200">
              {form.taskflow_name}
            </span>
          )}
        </div>
        <div className="flex gap-2">
          {editing ? (
            <>
              <button onClick={() => { setEditing(false); setSelectedStep(null); }} className="px-3 py-1.5 text-xs bg-gray-50 text-gray-600 border rounded-lg hover:bg-gray-100">キャンセル</button>
              <button onClick={handleSave} disabled={saving} className="px-3 py-1.5 text-xs bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50">
                {saving ? "保存中..." : "💾 保存"}
              </button>
            </>
          ) : (
            <button onClick={() => setEditing(true)} className="px-3 py-1.5 text-xs bg-blue-50 text-blue-700 border border-blue-200 rounded-lg hover:bg-blue-100">✏️ 編集</button>
          )}
        </div>
      </div>

      <div className="p-5 space-y-4">
        {/* ─── Taskflow 基本情報 ─── */}
        <div className="flex items-stretch gap-3">
          {/* Taskflow 名・説明 */}
          <div className="flex-[2] border rounded-lg p-3 bg-gradient-to-br from-purple-50 to-white border-purple-200">
            <div className="text-[10px] uppercase tracking-wider text-purple-400 font-semibold mb-1.5">Taskflow 定義</div>
            {editing ? (
              <div className="space-y-1.5">
                <input value={form.taskflow_name} onChange={(e) => setForm({ ...form, taskflow_name: e.target.value })} className="w-full border rounded px-2 py-1.5 text-sm font-mono" placeholder="TF_IF001_SF_to_DB" />
                <input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full border rounded px-2 py-1.5 text-xs" placeholder="処理の説明..." />
              </div>
            ) : (
              <div>
                <div className="text-sm font-mono font-semibold text-gray-800">{form.taskflow_name || "未設定"}</div>
                <div className="text-xs text-gray-500 mt-0.5">{form.description || "説明未設定"}</div>
              </div>
            )}
          </div>

          {/* 入出力パラメータ */}
          <div className="flex-[2] border rounded-lg p-3 bg-gradient-to-br from-blue-50 to-white border-blue-200">
            <div className="text-[10px] uppercase tracking-wider text-blue-400 font-semibold mb-1.5">入出力パラメータ</div>
            {parameters.length > 0 ? (
              <div className="space-y-1">
                {parameters.map((p, i) => (
                  <div key={i} className="flex items-center gap-2 text-xs">
                    {editing ? (
                      <>
                        <select
                          value={p.direction}
                          onChange={(e) => { const np = [...parameters]; np[i] = { ...np[i], direction: e.target.value as "in" | "out" | "inout" }; setParameters(np); }}
                          className={`px-1 py-0.5 rounded text-[10px] font-mono border ${p.direction === "in" ? "bg-green-50 border-green-200 text-green-700" : p.direction === "out" ? "bg-orange-50 border-orange-200 text-orange-700" : "bg-blue-50 border-blue-200 text-blue-700"}`}
                        >
                          <option value="in">IN</option>
                          <option value="out">OUT</option>
                          <option value="inout">INOUT</option>
                        </select>
                        <input
                          value={p.name}
                          onChange={(e) => { const np = [...parameters]; np[i] = { ...np[i], name: e.target.value }; setParameters(np); }}
                          className="flex-1 min-w-0 border rounded px-1.5 py-0.5 text-xs font-mono"
                          placeholder="パラメータ名"
                        />
                        <select
                          value={p.type}
                          onChange={(e) => { const np = [...parameters]; np[i] = { ...np[i], type: e.target.value }; setParameters(np); }}
                          className="border rounded px-1 py-0.5 text-[10px] font-mono bg-gray-50"
                        >
                          <option value="string">string</option>
                          <option value="integer">integer</option>
                          <option value="boolean">boolean</option>
                          <option value="date">date</option>
                          <option value="datetime">datetime</option>
                          <option value="number">number</option>
                        </select>
                        <input
                          value={p.default_value || ""}
                          onChange={(e) => { const np = [...parameters]; np[i] = { ...np[i], default_value: e.target.value }; setParameters(np); }}
                          className="w-20 border rounded px-1.5 py-0.5 text-[10px] font-mono text-gray-500"
                          placeholder="デフォルト値"
                        />
                        <button onClick={() => setParameters(parameters.filter((_, j) => j !== i))} className="text-red-300 hover:text-red-500 text-[10px]">✕</button>
                      </>
                    ) : (
                      <>
                        <span className={`px-1 py-0.5 rounded text-[10px] font-mono ${p.direction === "in" ? "bg-green-100 text-green-700" : p.direction === "out" ? "bg-orange-100 text-orange-700" : "bg-blue-100 text-blue-700"}`}>
                          {p.direction === "in" ? "IN" : p.direction === "out" ? "OUT" : "INOUT"}
                        </span>
                        <span className="font-mono text-gray-700">{p.name}</span>
                        <span className="text-gray-400">({p.type})</span>
                        {p.default_value && <span className="text-gray-400 text-[10px]">= {p.default_value}</span>}
                      </>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-xs text-gray-400">パラメータなし</div>
            )}
            {editing && (
              <button onClick={() => setParameters([...parameters, { name: `param_${parameters.length + 1}`, type: "string", direction: "in", default_value: "" }])}
                className="mt-1.5 text-[10px] text-blue-500 hover:text-blue-700">+ パラメータ追加</button>
            )}
          </div>

          {/* スケジュール (IICS外部設定の参考情報) */}
          <div className="flex-1 border rounded-lg p-3 bg-gradient-to-br from-gray-50 to-white border-gray-200">
            <div className="text-[10px] uppercase tracking-wider text-gray-400 font-semibold mb-1">
              スケジュール <span className="text-[9px] font-normal text-gray-300">※IICS別設定</span>
            </div>
            {editing ? (
              <div className="space-y-1.5">
                <input value={form.execution_trigger} onChange={(e) => setForm({ ...form, execution_trigger: e.target.value })}
                  className="w-full border rounded px-2 py-1 text-xs" placeholder="例: スケジュール実行" />
                <input value={form.schedule_expression} onChange={(e) => setForm({ ...form, schedule_expression: e.target.value })}
                  className="w-full border rounded px-2 py-1 text-xs font-mono" placeholder="0 2 * * *" />
              </div>
            ) : (
              <div className="text-xs">
                <div className="text-gray-600">{form.execution_trigger || "未設定"}</div>
                {form.schedule_expression && <div className="font-mono text-gray-400 mt-0.5">{form.schedule_expression}</div>}
                <div className="text-[9px] text-gray-300 mt-1 italic">IICSのScheduleオブジェクトで管理</div>
              </div>
            )}
          </div>
        </div>

        {/* ─── エラーハンドリング（デフォルト設定） ─── */}
        {!editing && (errorHandling.retry_count > 0 || errorHandling.timeout_seconds > 0 || errorHandling.error_notification_email) && (
          <div className="border rounded-lg p-3 bg-gradient-to-br from-red-50 to-white border-red-200">
            <div className="text-[10px] uppercase tracking-wider text-red-400 font-semibold mb-1.5">エラーハンドリング（デフォルト）</div>
            <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-gray-600">
              <span>リトライ回数: <strong className="text-gray-800">{errorHandling.retry_count}</strong></span>
              <span>リトライ間隔: <strong className="text-gray-800">{errorHandling.retry_interval}秒</strong></span>
              <span>タイムアウト: <strong className="text-gray-800">{errorHandling.timeout_seconds}秒</strong></span>
              {errorHandling.error_notification_email && (
                <span>通知先: <strong className="text-gray-800">{errorHandling.error_notification_email}</strong></span>
              )}
              {errorHandling.error_notification_method && (
                <span>通知方法: <strong className="text-gray-800">{errorHandling.error_notification_method}</strong></span>
              )}
            </div>
          </div>
        )}

        {/* ─── 高度なスケジュール設定（トグル） ─── */}
        <div>
          <button
            onClick={() => setShowAdvancedSchedule(!showAdvancedSchedule)}
            className="flex items-center gap-2 px-3 py-1.5 text-xs border rounded-lg hover:bg-gray-50 transition-colors"
          >
            <span>{showAdvancedSchedule ? "▼" : "▶"}</span>
            <span>📅 高度なスケジュール設定</span>
          </button>
          {showAdvancedSchedule && (
            <div className="mt-2 border rounded-lg p-4 bg-gradient-to-br from-indigo-50 to-white border-indigo-200 space-y-4">
              <div className="text-[10px] uppercase tracking-wider text-indigo-400 font-semibold mb-1">高度なスケジュール設定</div>
              <p className="text-[11px] text-indigo-600/70 leading-relaxed bg-indigo-50 rounded-lg px-3 py-2 mb-2">
                💡 Taskflowの実行スケジュールを詳細に定義します。<strong>cron</strong>=定期実行、<strong>calendar</strong>=営業日ベース、<strong>file_trigger</strong>=ファイル到着検知、<strong>event</strong>=イベント駆動。実行ウィンドウで許可時間帯を制限できます。
              </p>

              {/* スケジュール種別 + タイムゾーン */}
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-[10px] text-gray-400 mb-0.5">スケジュール種別</label>
                  {editing ? (
                    <select
                      value={advancedSchedule.schedule_type}
                      onChange={(e) => setAdvancedSchedule({ ...advancedSchedule, schedule_type: e.target.value as AdvancedSchedule["schedule_type"] })}
                      className="w-full border rounded px-2 py-1.5 text-xs"
                    >
                      <option value="cron">Cron</option>
                      <option value="calendar">カレンダー</option>
                      <option value="event">イベント</option>
                      <option value="file_trigger">ファイルトリガー</option>
                      <option value="realtime">リアルタイム</option>
                    </select>
                  ) : (
                    <div className="text-xs text-gray-700">{advancedSchedule.schedule_type}</div>
                  )}
                </div>
                <div>
                  <label className="block text-[10px] text-gray-400 mb-0.5">タイムゾーン</label>
                  {editing ? (
                    <select
                      value={advancedSchedule.timezone}
                      onChange={(e) => setAdvancedSchedule({ ...advancedSchedule, timezone: e.target.value })}
                      className="w-full border rounded px-2 py-1.5 text-xs"
                    >
                      <option value="Asia/Tokyo">Asia/Tokyo</option>
                      <option value="UTC">UTC</option>
                      <option value="US/Eastern">US/Eastern</option>
                      <option value="US/Pacific">US/Pacific</option>
                      <option value="Europe/London">Europe/London</option>
                      <option value="Europe/Berlin">Europe/Berlin</option>
                      <option value="Asia/Shanghai">Asia/Shanghai</option>
                      <option value="Asia/Singapore">Asia/Singapore</option>
                    </select>
                  ) : (
                    <div className="text-xs text-gray-700">{advancedSchedule.timezone}</div>
                  )}
                </div>
                <div>
                  <label className="block text-[10px] text-gray-400 mb-0.5">同時実行制御</label>
                  {editing ? (
                    <input
                      type="number" min={1}
                      value={advancedSchedule.max_concurrent_runs}
                      onChange={(e) => setAdvancedSchedule({ ...advancedSchedule, max_concurrent_runs: Number(e.target.value) })}
                      className="w-full border rounded px-2 py-1.5 text-xs"
                    />
                  ) : (
                    <div className="text-xs text-gray-700">最大 {advancedSchedule.max_concurrent_runs} 並列</div>
                  )}
                </div>
              </div>

              {/* 実行ウィンドウ */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] text-gray-400 mb-0.5">実行ウィンドウ（開始）</label>
                  {editing ? (
                    <input type="time" value={advancedSchedule.time_window_start || ""}
                      onChange={(e) => setAdvancedSchedule({ ...advancedSchedule, time_window_start: e.target.value })}
                      className="w-full border rounded px-2 py-1.5 text-xs" />
                  ) : (
                    <div className="text-xs text-gray-700">{advancedSchedule.time_window_start || "未設定"}</div>
                  )}
                </div>
                <div>
                  <label className="block text-[10px] text-gray-400 mb-0.5">実行ウィンドウ（終了）</label>
                  {editing ? (
                    <input type="time" value={advancedSchedule.time_window_end || ""}
                      onChange={(e) => setAdvancedSchedule({ ...advancedSchedule, time_window_end: e.target.value })}
                      className="w-full border rounded px-2 py-1.5 text-xs" />
                  ) : (
                    <div className="text-xs text-gray-700">{advancedSchedule.time_window_end || "未設定"}</div>
                  )}
                </div>
              </div>

              {/* カレンダー設定 (calendar 選択時) */}
              {advancedSchedule.schedule_type === "calendar" && (
                <div className="border rounded-lg p-3 bg-white/70 space-y-2">
                  <div className="text-[10px] font-semibold text-gray-500 uppercase tracking-wider">カレンダー設定</div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[10px] text-gray-400 mb-0.5">カレンダー名</label>
                      {editing ? (
                        <input value={advancedSchedule.calendar_name || ""}
                          onChange={(e) => setAdvancedSchedule({ ...advancedSchedule, calendar_name: e.target.value })}
                          className="w-full border rounded px-2 py-1.5 text-xs" placeholder="BusinessCalendar_JP" />
                      ) : (
                        <div className="text-xs text-gray-700">{advancedSchedule.calendar_name || "未設定"}</div>
                      )}
                    </div>
                    <div>
                      <label className="block text-[10px] text-gray-400 mb-0.5">休日カレンダー</label>
                      {editing ? (
                        <input value={advancedSchedule.holiday_calendar || ""}
                          onChange={(e) => setAdvancedSchedule({ ...advancedSchedule, holiday_calendar: e.target.value })}
                          className="w-full border rounded px-2 py-1.5 text-xs" placeholder="JP_Holidays" />
                      ) : (
                        <div className="text-xs text-gray-700">{advancedSchedule.holiday_calendar || "未設定"}</div>
                      )}
                    </div>
                  </div>
                  <div className="flex gap-4">
                    <label className="flex items-center gap-1.5 text-xs text-gray-600">
                      <input type="checkbox" checked={advancedSchedule.business_days_only} disabled={!editing}
                        onChange={(e) => setAdvancedSchedule({ ...advancedSchedule, business_days_only: e.target.checked })}
                        className="rounded" />
                      営業日のみ実行
                    </label>
                    <label className="flex items-center gap-1.5 text-xs text-gray-600">
                      <input type="checkbox" checked={advancedSchedule.exclude_holidays} disabled={!editing}
                        onChange={(e) => setAdvancedSchedule({ ...advancedSchedule, exclude_holidays: e.target.checked })}
                        className="rounded" />
                      祝日を除外
                    </label>
                  </div>
                </div>
              )}

              {/* ファイルトリガー設定 (file_trigger 選択時) */}
              {advancedSchedule.schedule_type === "file_trigger" && (
                <div className="border rounded-lg p-3 bg-white/70 space-y-2">
                  <div className="text-[10px] font-semibold text-gray-500 uppercase tracking-wider">ファイルトリガー</div>
                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[10px] text-gray-400 mb-0.5">監視パス</label>
                      {editing ? (
                        <input value={advancedSchedule.file_trigger_path || ""}
                          onChange={(e) => setAdvancedSchedule({ ...advancedSchedule, file_trigger_path: e.target.value })}
                          className="w-full border rounded px-2 py-1.5 text-xs font-mono" placeholder="/data/incoming/" />
                      ) : (
                        <div className="text-xs font-mono text-gray-700">{advancedSchedule.file_trigger_path || "未設定"}</div>
                      )}
                    </div>
                    <div>
                      <label className="block text-[10px] text-gray-400 mb-0.5">ファイルパターン</label>
                      {editing ? (
                        <input value={advancedSchedule.file_trigger_pattern || ""}
                          onChange={(e) => setAdvancedSchedule({ ...advancedSchedule, file_trigger_pattern: e.target.value })}
                          className="w-full border rounded px-2 py-1.5 text-xs font-mono" placeholder="*.csv" />
                      ) : (
                        <div className="text-xs font-mono text-gray-700">{advancedSchedule.file_trigger_pattern || "未設定"}</div>
                      )}
                    </div>
                    <div>
                      <label className="block text-[10px] text-gray-400 mb-0.5">監視接続名</label>
                      {editing ? (
                        <input value={advancedSchedule.file_trigger_connection || ""}
                          onChange={(e) => setAdvancedSchedule({ ...advancedSchedule, file_trigger_connection: e.target.value })}
                          className="w-full border rounded px-2 py-1.5 text-xs" placeholder="SFTP_Connection" />
                      ) : (
                        <div className="text-xs text-gray-700">{advancedSchedule.file_trigger_connection || "未設定"}</div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* イベントトリガー設定 (event 選択時) */}
              {advancedSchedule.schedule_type === "event" && (
                <div className="border rounded-lg p-3 bg-white/70 space-y-2">
                  <div className="text-[10px] font-semibold text-gray-500 uppercase tracking-wider">イベントトリガー</div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[10px] text-gray-400 mb-0.5">イベントソース</label>
                      {editing ? (
                        <input value={advancedSchedule.event_source || ""}
                          onChange={(e) => setAdvancedSchedule({ ...advancedSchedule, event_source: e.target.value })}
                          className="w-full border rounded px-2 py-1.5 text-xs" placeholder="Salesforce CDC" />
                      ) : (
                        <div className="text-xs text-gray-700">{advancedSchedule.event_source || "未設定"}</div>
                      )}
                    </div>
                    <div>
                      <label className="block text-[10px] text-gray-400 mb-0.5">トリガー条件</label>
                      {editing ? (
                        <input value={advancedSchedule.event_condition || ""}
                          onChange={(e) => setAdvancedSchedule({ ...advancedSchedule, event_condition: e.target.value })}
                          className="w-full border rounded px-2 py-1.5 text-xs font-mono" placeholder="changeType = 'CREATE'" />
                      ) : (
                        <div className="text-xs font-mono text-gray-700">{advancedSchedule.event_condition || "未設定"}</div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* 依存関係 + リトライ */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] text-gray-400 mb-0.5">依存関係（カンマ区切りTaskflow名）</label>
                  {editing ? (
                    <input value={(advancedSchedule.depends_on || []).join(", ")}
                      onChange={(e) => setAdvancedSchedule({ ...advancedSchedule, depends_on: e.target.value.split(",").map(s => s.trim()).filter(Boolean) })}
                      className="w-full border rounded px-2 py-1.5 text-xs font-mono" placeholder="TF_Pre_Process, TF_Master_Load" />
                  ) : (
                    <div className="text-xs font-mono text-gray-700">{(advancedSchedule.depends_on || []).join(", ") || "なし"}</div>
                  )}
                </div>
                <div className="flex items-end pb-1">
                  <label className="flex items-center gap-1.5 text-xs text-gray-600">
                    <input type="checkbox" checked={advancedSchedule.retry_on_schedule_miss} disabled={!editing}
                      onChange={(e) => setAdvancedSchedule({ ...advancedSchedule, retry_on_schedule_miss: e.target.checked })}
                      className="rounded" />
                    スケジュールミス時リトライ
                  </label>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* ─── モニタリング・SLA設定（トグル） ─── */}
        <div>
          <button
            onClick={() => setShowMonitoring(!showMonitoring)}
            className="flex items-center gap-2 px-3 py-1.5 text-xs border rounded-lg hover:bg-gray-50 transition-colors"
          >
            <span>{showMonitoring ? "▼" : "▶"}</span>
            <span>📊 モニタリング・SLA</span>
          </button>
          {showMonitoring && (
            <div className="mt-2 border rounded-lg p-4 bg-gradient-to-br from-emerald-50 to-white border-emerald-200 space-y-4">
              <div className="text-[10px] uppercase tracking-wider text-emerald-400 font-semibold mb-1">モニタリング・SLA設定</div>
              <p className="text-[11px] text-emerald-600/70 leading-relaxed bg-emerald-50 rounded-lg px-3 py-2 mb-2">
                💡 ジョブの稼働監視設計です。<strong>SLA</strong>=業務締切時間までに完了すべき期限、<strong>実行時間監視</strong>=想定時間の何倍で異常とするか、<strong>データ品質</strong>=0件/異常件数の検知。アラートチャンネルで通知先を設定します。
              </p>

              {/* SLA設定 */}
              <div className="border rounded-lg p-3 bg-white/70 space-y-2">
                <div className="text-[10px] font-semibold text-gray-500 uppercase tracking-wider">SLA設定</div>
                <div className="flex items-center gap-4 mb-2">
                  <label className="flex items-center gap-1.5 text-xs text-gray-600">
                    <input type="checkbox" checked={monitoring.sla_enabled} disabled={!editing}
                      onChange={(e) => setMonitoring({ ...monitoring, sla_enabled: e.target.checked })}
                      className="rounded" />
                    SLA有効
                  </label>
                </div>
                {monitoring.sla_enabled && (
                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[10px] text-gray-400 mb-0.5">SLAデッドライン</label>
                      {editing ? (
                        <input type="time" value={monitoring.sla_deadline}
                          onChange={(e) => setMonitoring({ ...monitoring, sla_deadline: e.target.value })}
                          className="w-full border rounded px-2 py-1.5 text-xs" />
                      ) : (
                        <div className="text-xs text-gray-700">{monitoring.sla_deadline}</div>
                      )}
                    </div>
                    <div>
                      <label className="block text-[10px] text-gray-400 mb-0.5">警告（SLA N分前）</label>
                      {editing ? (
                        <input type="number" value={monitoring.sla_warning_minutes}
                          onChange={(e) => setMonitoring({ ...monitoring, sla_warning_minutes: Number(e.target.value) })}
                          className="w-full border rounded px-2 py-1.5 text-xs" />
                      ) : (
                        <div className="text-xs text-gray-700">{monitoring.sla_warning_minutes}分前</div>
                      )}
                    </div>
                    <div>
                      <label className="block text-[10px] text-gray-400 mb-0.5">クリティカル（SLA N分前）</label>
                      {editing ? (
                        <input type="number" value={monitoring.sla_critical_minutes}
                          onChange={(e) => setMonitoring({ ...monitoring, sla_critical_minutes: Number(e.target.value) })}
                          className="w-full border rounded px-2 py-1.5 text-xs" />
                      ) : (
                        <div className="text-xs text-gray-700">{monitoring.sla_critical_minutes}分前</div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* 実行時間監視 */}
              <div className="border rounded-lg p-3 bg-white/70 space-y-2">
                <div className="text-[10px] font-semibold text-gray-500 uppercase tracking-wider">実行時間監視</div>
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[10px] text-gray-400 mb-0.5">想定実行時間（分）</label>
                    {editing ? (
                      <input type="number" value={monitoring.expected_duration_minutes}
                        onChange={(e) => setMonitoring({ ...monitoring, expected_duration_minutes: Number(e.target.value) })}
                        className="w-full border rounded px-2 py-1.5 text-xs" />
                    ) : (
                      <div className="text-xs text-gray-700">{monitoring.expected_duration_minutes}分</div>
                    )}
                  </div>
                  <div>
                    <label className="block text-[10px] text-gray-400 mb-0.5">警告閾値（倍率）</label>
                    {editing ? (
                      <input type="number" step="0.1" value={monitoring.duration_warning_threshold}
                        onChange={(e) => setMonitoring({ ...monitoring, duration_warning_threshold: Number(e.target.value) })}
                        className="w-full border rounded px-2 py-1.5 text-xs" />
                    ) : (
                      <div className="text-xs text-gray-700">{monitoring.duration_warning_threshold}倍</div>
                    )}
                  </div>
                  <div>
                    <label className="block text-[10px] text-gray-400 mb-0.5">異常閾値（倍率）</label>
                    {editing ? (
                      <input type="number" step="0.1" value={monitoring.duration_critical_threshold}
                        onChange={(e) => setMonitoring({ ...monitoring, duration_critical_threshold: Number(e.target.value) })}
                        className="w-full border rounded px-2 py-1.5 text-xs" />
                    ) : (
                      <div className="text-xs text-gray-700">{monitoring.duration_critical_threshold}倍</div>
                    )}
                  </div>
                </div>
              </div>

              {/* データ品質チェック */}
              <div className="border rounded-lg p-3 bg-white/70 space-y-2">
                <div className="text-[10px] font-semibold text-gray-500 uppercase tracking-wider">データ品質チェック</div>
                <div className="flex items-center gap-4 mb-2">
                  <label className="flex items-center gap-1.5 text-xs text-gray-600">
                    <input type="checkbox" checked={monitoring.row_count_check} disabled={!editing}
                      onChange={(e) => setMonitoring({ ...monitoring, row_count_check: e.target.checked })}
                      className="rounded" />
                    件数チェック有効
                  </label>
                  <label className="flex items-center gap-1.5 text-xs text-gray-600">
                    <input type="checkbox" checked={monitoring.zero_row_alert} disabled={!editing}
                      onChange={(e) => setMonitoring({ ...monitoring, zero_row_alert: e.target.checked })}
                      className="rounded" />
                    0件アラート
                  </label>
                </div>
                {monitoring.row_count_check && (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[10px] text-gray-400 mb-0.5">最小件数</label>
                      {editing ? (
                        <input type="number" value={monitoring.expected_min_rows}
                          onChange={(e) => setMonitoring({ ...monitoring, expected_min_rows: Number(e.target.value) })}
                          className="w-full border rounded px-2 py-1.5 text-xs" />
                      ) : (
                        <div className="text-xs text-gray-700">{monitoring.expected_min_rows}</div>
                      )}
                    </div>
                    <div>
                      <label className="block text-[10px] text-gray-400 mb-0.5">最大件数</label>
                      {editing ? (
                        <input type="number" value={monitoring.expected_max_rows}
                          onChange={(e) => setMonitoring({ ...monitoring, expected_max_rows: Number(e.target.value) })}
                          className="w-full border rounded px-2 py-1.5 text-xs" />
                      ) : (
                        <div className="text-xs text-gray-700">{monitoring.expected_max_rows}</div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* アラートチャンネル */}
              <div className="border rounded-lg p-3 bg-white/70 space-y-2">
                <div className="text-[10px] font-semibold text-gray-500 uppercase tracking-wider">アラートチャンネル</div>
                {monitoring.alert_channels.length > 0 ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b text-left text-[10px] text-gray-400 uppercase">
                          <th className="pb-1 pr-2">タイプ</th>
                          <th className="pb-1 pr-2">送信先</th>
                          <th className="pb-1 pr-2">重要度</th>
                          <th className="pb-1 pr-2">有効</th>
                          {editing && <th className="pb-1"></th>}
                        </tr>
                      </thead>
                      <tbody>
                        {monitoring.alert_channels.map((ch, ci) => (
                          <tr key={ci} className="border-b border-gray-100">
                            <td className="py-1 pr-2">
                              {editing ? (
                                <select value={ch.channel_type}
                                  onChange={(e) => {
                                    const nch = [...monitoring.alert_channels];
                                    nch[ci] = { ...nch[ci], channel_type: e.target.value as AlertChannel["channel_type"] };
                                    setMonitoring({ ...monitoring, alert_channels: nch });
                                  }}
                                  className="border rounded px-1 py-0.5 text-xs">
                                  <option value="email">Email</option>
                                  <option value="slack">Slack</option>
                                  <option value="teams">Teams</option>
                                  <option value="webhook">Webhook</option>
                                  <option value="pagerduty">PagerDuty</option>
                                </select>
                              ) : (
                                <span className="text-gray-700">{ch.channel_type}</span>
                              )}
                            </td>
                            <td className="py-1 pr-2">
                              {editing ? (
                                <input value={ch.destination}
                                  onChange={(e) => {
                                    const nch = [...monitoring.alert_channels];
                                    nch[ci] = { ...nch[ci], destination: e.target.value };
                                    setMonitoring({ ...monitoring, alert_channels: nch });
                                  }}
                                  className="w-full border rounded px-1.5 py-0.5 text-xs" placeholder="送信先..." />
                              ) : (
                                <span className="font-mono text-gray-700">{ch.destination}</span>
                              )}
                            </td>
                            <td className="py-1 pr-2">
                              {editing ? (
                                <div className="flex gap-1 flex-wrap">
                                  {(["info", "warning", "critical", "error"] as const).map((sev) => (
                                    <label key={sev} className="flex items-center gap-0.5 text-[10px]">
                                      <input type="checkbox"
                                        checked={ch.severity_filter.includes(sev)}
                                        onChange={(e) => {
                                          const nch = [...monitoring.alert_channels];
                                          const sf = e.target.checked
                                            ? [...ch.severity_filter, sev]
                                            : ch.severity_filter.filter(s => s !== sev);
                                          nch[ci] = { ...nch[ci], severity_filter: sf };
                                          setMonitoring({ ...monitoring, alert_channels: nch });
                                        }}
                                        className="rounded" />
                                      {sev}
                                    </label>
                                  ))}
                                </div>
                              ) : (
                                <span className="text-gray-500">{ch.severity_filter.join(", ")}</span>
                              )}
                            </td>
                            <td className="py-1 pr-2">
                              <input type="checkbox" checked={ch.enabled} disabled={!editing}
                                onChange={(e) => {
                                  const nch = [...monitoring.alert_channels];
                                  nch[ci] = { ...nch[ci], enabled: e.target.checked };
                                  setMonitoring({ ...monitoring, alert_channels: nch });
                                }}
                                className="rounded" />
                            </td>
                            {editing && (
                              <td className="py-1">
                                <button onClick={() => {
                                  setMonitoring({ ...monitoring, alert_channels: monitoring.alert_channels.filter((_, j) => j !== ci) });
                                }} className="text-red-300 hover:text-red-500 text-[10px]">✕</button>
                              </td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="text-xs text-gray-400">チャンネル未設定</div>
                )}
                {editing && (
                  <button onClick={() => {
                    setMonitoring({
                      ...monitoring,
                      alert_channels: [...monitoring.alert_channels, { channel_type: "email", destination: "", severity_filter: ["critical", "error"], enabled: true }],
                    });
                  }} className="text-[10px] text-emerald-500 hover:text-emerald-700">+ チャンネル追加</button>
                )}
              </div>

              {/* ダッシュボード */}
              <div className="border rounded-lg p-3 bg-white/70 space-y-2">
                <div className="text-[10px] font-semibold text-gray-500 uppercase tracking-wider">ダッシュボード</div>
                <div className="flex items-center gap-4">
                  <label className="flex items-center gap-1.5 text-xs text-gray-600">
                    <input type="checkbox" checked={monitoring.dashboard_enabled} disabled={!editing}
                      onChange={(e) => setMonitoring({ ...monitoring, dashboard_enabled: e.target.checked })}
                      className="rounded" />
                    ダッシュボード有効
                  </label>
                </div>
                {monitoring.dashboard_enabled && (
                  <div className="flex gap-3 flex-wrap">
                    {(["duration", "row_count", "error_count", "status"] as const).map((metric) => {
                      const labels: Record<string, string> = { duration: "実行時間", row_count: "件数", error_count: "エラー数", status: "ステータス" };
                      return (
                        <label key={metric} className="flex items-center gap-1.5 text-xs text-gray-600">
                          <input type="checkbox"
                            checked={monitoring.dashboard_metrics.includes(metric)}
                            disabled={!editing}
                            onChange={(e) => {
                              const dm = e.target.checked
                                ? [...monitoring.dashboard_metrics, metric]
                                : monitoring.dashboard_metrics.filter(m => m !== metric);
                              setMonitoring({ ...monitoring, dashboard_metrics: dm });
                            }}
                            className="rounded" />
                          {labels[metric]}
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* ─── フロー図 (DAG) ─── */}
        <div className="border rounded-lg overflow-hidden">
          <div className="px-4 py-2 bg-gray-50 border-b flex items-center justify-between">
            <span className="text-sm font-medium text-gray-700">🔄 実行フロー</span>
            {editing && (
              <div className="relative">
                <button
                  onClick={() => setShowStepMenu(!showStepMenu)}
                  className="px-3 py-1 text-xs bg-indigo-50 text-indigo-700 border border-indigo-200 rounded-lg hover:bg-indigo-100 transition-colors font-medium"
                >
                  ＋ ステップ追加
                </button>
                {showStepMenu && (
                  <div className="absolute right-0 top-full mt-1 z-20 bg-white border border-gray-200 rounded-lg shadow-lg p-2 grid grid-cols-3 gap-1 w-[360px]">
                    {Object.entries(STEP_TYPES).map(([k, v]) => (
                      <button key={k} onClick={() => { addStep(k); setShowStepMenu(false); }}
                        className={`flex items-center gap-1.5 px-2 py-1.5 text-[11px] border rounded-md hover:border-indigo-300 hover:bg-indigo-50 transition-colors text-left ${v.borderClass} ${v.bgClass}`}>
                        <span>{v.icon}</span>
                        <span className="truncate">{v.label}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="p-5 overflow-x-auto">
            {steps.length === 0 ? (
              <div className="py-8 text-center text-sm text-gray-400">
                <div className="text-3xl mb-2">📋</div>
                <p>ステップ未定義</p>
                <p className="text-xs mt-1">{editing ? "上のボタンからステップを追加" : "「✏️ 編集」からステップを定義"}</p>
              </div>
            ) : (
              <div className="space-y-3">
                {/* ===== メイン成功パス (横並びフロー) ===== */}
                <div className="flex items-start gap-0 overflow-x-auto pb-2">
                  {/* Start ノード */}
                  <FlowNode type="terminal" color="green" label="Start" sub="" />
                  <FlowArrow color="green" label="" />

                  {/* ステップノード (成功パス順) */}
                  {successPath.map((idx, pi) => {
                    const s = steps[idx];
                    const info = STEP_TYPES[s.step_type] || STEP_TYPES.task;
                    const isSelected = selectedStep === idx;
                    const failRoute = s.on_failure || ROUTE_END_FAILURE;
                    const failLabel = failRoute === ROUTE_END_FAILURE ? "End(失敗)" : routeLabel(failRoute, steps);

                    return (
                      <div key={idx} className="flex items-start">
                        <div className="flex flex-col items-center">
                          {/* メインノード */}
                          <div
                            className={`relative border-2 rounded-lg px-3 py-2 min-w-[140px] max-w-[200px] cursor-pointer transition-all
                              ${isSelected ? `${info.borderClass} ${info.bgClass} shadow-md ring-2 ring-offset-1 ring-${info.color}-300` : `${info.borderClass} ${info.bgClass} hover:shadow-md`}`}
                            onClick={() => setSelectedStep(isSelected ? null : idx)}
                          >
                            <div className="text-[10px] text-gray-400 mb-0.5">Step {idx + 1}</div>
                            <div className="flex items-center gap-1.5">
                              <span className="text-base">{info.icon}</span>
                              <span className="text-xs font-semibold text-gray-800 truncate">
                                {s.step_type === "task" ? (s.task_name || info.label) : info.label}
                              </span>
                            </div>
                            {/* 目的（最重要表示） */}
                            {s.purpose && (
                              <div className="text-[10px] text-gray-500 mt-0.5 truncate">{s.purpose}</div>
                            )}
                            {!s.purpose && s.step_type === "command" && s.script_path && (
                              <div className="text-[10px] font-mono text-gray-400 mt-0.5 truncate">{s.script_path}</div>
                            )}
                            {!s.purpose && s.step_type === "decision" && s.condition && (
                              <div className="text-[10px] font-mono text-amber-600 mt-0.5 truncate">if: {s.condition}</div>
                            )}
                            {!s.purpose && s.step_type === "assignment" && s.assignments && s.assignments.length > 0 && (
                              <div className="text-[10px] font-mono text-teal-600 mt-0.5 truncate">{s.assignments[0].variable} = ...</div>
                            )}
                            {!s.purpose && s.step_type === "fork" && (
                              <div className="text-[10px] text-indigo-500 mt-0.5 truncate">{(s.fork_paths || []).length} branches</div>
                            )}
                            {!s.purpose && s.step_type === "join" && (
                              <div className="text-[10px] text-indigo-500 mt-0.5 truncate">{s.join_type === "any" ? "Any" : "All"}</div>
                            )}
                            {!s.purpose && s.step_type === "loop" && (
                              <div className="text-[10px] font-mono text-cyan-600 mt-0.5 truncate">{s.loop_type || "count"}</div>
                            )}
                            {!s.purpose && s.step_type === "rest_api" && s.rest_url && (
                              <div className="text-[10px] font-mono text-emerald-600 mt-0.5 truncate">{s.rest_method || "GET"} {s.rest_url}</div>
                            )}
                            {!s.purpose && s.step_type === "wait" && s.wait_duration != null && (
                              <div className="text-[10px] text-orange-500 mt-0.5 truncate">{s.wait_duration} {s.wait_unit || "seconds"}</div>
                            )}
                          </div>
                          {/* 失敗パス (下向き) */}
                          <div className="flex flex-col items-center mt-0">
                            <div className="w-px h-3 border-l-2 border-dashed border-red-300" />
                            <div className="text-[9px] text-red-400 bg-red-50 border border-red-200 border-dashed rounded px-1.5 py-0.5 whitespace-nowrap">
                              ✕ {failLabel}
                            </div>
                          </div>
                        </div>
                        {/* 成功矢印 → 次へ */}
                        {pi < successPath.length - 1 && <FlowArrow color="green" label="成功" />}
                      </div>
                    );
                  })}

                  {/* 成功矢印 → End(成功) */}
                  <FlowArrow color="green" label="成功" />
                  <FlowNode type="terminal" color="green" label="End" sub="✅ 正常完了" />
                </div>

                {/* ===== 失敗終端レーン ===== */}
                <div className="ml-12 flex items-center gap-2 bg-red-50/50 border border-dashed border-red-200 rounded-lg px-3 py-2">
                  <span className="text-red-500 text-sm">❌</span>
                  <span className="text-xs font-medium text-red-600">End（失敗）</span>
                  <span className="text-[10px] text-red-400 mx-1">—</span>
                  <span className="text-[10px] text-red-500">各ステップの失敗ルーティング先（リトライ超過時に遷移）</span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* ─── ステップ詳細パネル ─── */}
        {selectedStep !== null && steps[selectedStep] && (
          <StepDetailPanel
            step={steps[selectedStep]}
            index={selectedStep}
            steps={steps}
            tasks={tasks}
            editing={editing}
            routeOptions={routeOptions}
            onUpdate={(updates) => updateStep(selectedStep, updates)}
            onRemove={() => removeStep(selectedStep)}
            onClose={() => setSelectedStep(null)}
          />
        )}
      </div>
    </div>
  );
}

/* ─────────── サブコンポーネント ─────────── */

function FlowNode({ type, color, label, sub }: { type: "terminal"; color: string; label: string; sub?: string }) {
  const isGreen = color === "green";
  return (
    <div className="flex flex-col items-center shrink-0">
      <div className={`w-16 h-16 rounded-full flex flex-col items-center justify-center text-white text-sm font-bold shadow-sm shrink-0
        ${isGreen ? "bg-green-500" : "bg-red-500"}`}>
        {label === "Start" ? "▶" : "⏹"}
        <span className="text-[10px] font-normal mt-0.5">{label}</span>
      </div>
      {sub && <span className={`text-[9px] mt-1 ${isGreen ? "text-green-600" : "text-red-600"}`}>{sub}</span>}
    </div>
  );
}

function FlowArrow({ color, label }: { color: string; label: string }) {
  const isGreen = color === "green";
  return (
    <div className="flex flex-col items-center justify-center mx-1 shrink-0 self-center" style={{ minWidth: 40 }}>
      {label && <span className={`text-[9px] mb-0.5 ${isGreen ? "text-green-500" : "text-red-400"}`}>{label}</span>}
      <div className="flex items-center">
        <div className={`h-0.5 w-6 ${isGreen ? "bg-green-400" : "bg-red-300"}`} />
        <div className={`w-0 h-0 border-t-[4px] border-b-[4px] border-l-[6px] border-transparent ${isGreen ? "border-l-green-400" : "border-l-red-300"}`} />
      </div>
    </div>
  );
}

function StepDetailPanel({ step, index, steps, tasks, editing, routeOptions, onUpdate, onRemove, onClose }: {
  step: TaskflowStep; index: number; steps: TaskflowStep[]; tasks: TaskDesign[];
  editing: boolean; routeOptions: { value: string; label: string }[];
  onUpdate: (updates: Partial<TaskflowStep>) => void; onRemove: () => void; onClose: () => void;
}) {
  const info = STEP_TYPES[step.step_type] || STEP_TYPES.task;
  const filteredRoutes = routeOptions.filter((o) => o.value !== stepId(index));

  return (
    <div className={`border-2 rounded-lg overflow-hidden ${info.borderClass}`}>
      {/* ヘッダー */}
      <div className={`px-4 py-2 ${info.bgClass} border-b ${info.borderClass} flex items-center justify-between`}>
        <div className="flex items-center gap-2">
          <span className="text-base">{info.icon}</span>
          <span className="text-sm font-semibold text-gray-800">Step {index + 1}: {info.label}</span>
          {step.task_name && <span className="text-xs font-mono text-gray-500">({step.task_name})</span>}
        </div>
        <div className="flex items-center gap-2">
          {editing && <button onClick={onRemove} className="text-xs text-red-400 hover:text-red-600 px-2 py-1 rounded hover:bg-red-50">🗑 削除</button>}
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 text-lg leading-none">×</button>
        </div>
      </div>

      <div className="p-4 space-y-4">
        {/* ═══ 1行目: 目的・前提・成果物 ═══ */}
        <div className="grid grid-cols-3 gap-3">
          <FieldBlock label="🎯 目的" editing={editing}
            value={step.purpose} placeholder="例: ターゲットテーブルのTruncate"
            onChange={(v) => onUpdate({ purpose: v })} type="text" />
          <FieldBlock label="📋 前提条件" editing={editing}
            value={step.prerequisites} placeholder="例: DB接続が有効であること"
            onChange={(v) => onUpdate({ prerequisites: v })} type="text" />
          <FieldBlock label="📦 成果物・出力" editing={editing}
            value={step.outputs} placeholder="例: truncate完了ログ、処理件数"
            onChange={(v) => onUpdate({ outputs: v })} type="text" />
        </div>

        {/* ═══ 2行目: ステップ種別ごとの実装詳細 ═══ */}
        <div className="border rounded-lg overflow-hidden">
          <div className="px-3 py-1.5 bg-gray-50 border-b text-xs font-semibold text-gray-600">
            {info.icon} {info.label}設定
          </div>
          <div className="p-3">
            {/* ─── Command Task ─── */}
            {step.step_type === "command" && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <FieldBlock label="スクリプトパス" editing={editing} value={step.script_path}
                    placeholder="/opt/iics/scripts/pre_IF-001.sh"
                    onChange={(v) => onUpdate({ script_path: v })} type="mono" />
                  <FieldBlock label="作業ディレクトリ" editing={editing} value={step.working_directory}
                    placeholder="/opt/iics/work"
                    onChange={(v) => onUpdate({ working_directory: v })} type="mono" />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <FieldBlock label="引数" editing={editing} value={step.script_args}
                    placeholder="$$TargetSchema $$TargetTable --mode=truncate"
                    onChange={(v) => onUpdate({ script_args: v })} type="mono" />
                  <FieldBlock label="環境変数" editing={editing} value={step.env_vars}
                    placeholder="DB_HOST=localhost&#10;DB_PORT=5432"
                    onChange={(v) => onUpdate({ env_vars: v })} type="textarea-mono" />
                </div>
                <FieldBlock label="実行コマンド全体（プレビュー）" editing={false}
                  value={step.script_path
                    ? `${step.working_directory ? `cd ${step.working_directory} && ` : ""}${step.script_path}${step.script_args ? ` ${step.script_args}` : ""}`
                    : step.command_text || "未設定"}
                  placeholder="" onChange={() => {}} type="mono-preview" />
                {editing && (
                  <FieldBlock label="コマンド直接入力（スクリプトを使わない場合）" editing={editing} value={step.command_text}
                    placeholder="sqlplus user/pass@db @truncate.sql"
                    onChange={(v) => onUpdate({ command_text: v })} type="textarea-mono" />
                )}
                <FieldBlock label="詳細説明" editing={editing} value={step.description_detail}
                  placeholder="前処理としてターゲットテーブルをTruncateする。&#10;洗替方式のため全件削除後にInsertする。"
                  onChange={(v) => onUpdate({ description_detail: v })} type="textarea" />
              </div>
            )}

            {/* ─── Mapping Task ─── */}
            {step.step_type === "task" && (
              <div className="space-y-3">
                <div>
                  <label className="block text-[10px] text-gray-400 mb-1">実行タスク</label>
                  {editing ? (
                    <select value={step.task_design_id || ""} onChange={(e) => {
                      const t = tasks.find((t) => t.id === e.target.value);
                      onUpdate({ task_design_id: e.target.value, task_name: t?.task_name || "" });
                    }} className="w-full border rounded px-2 py-1.5 text-sm">
                      <option value="">選択...</option>
                      {tasks.map((t) => <option key={t.id} value={t.id}>{TASK_TYPE_ICONS[t.task_type as IICSTaskType]} {t.task_name}</option>)}
                    </select>
                  ) : (
                    <div className="text-sm font-mono font-medium">{step.task_name || "未選択"}</div>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <FieldBlock label="入力パラメータ" editing={editing} value={step.input_parameters}
                    placeholder="$$SourceFilter=LastModifiedDate > '2024-01-01'&#10;$$BatchSize=10000"
                    onChange={(v) => onUpdate({ input_parameters: v })} type="textarea-mono" />
                  <FieldBlock label="出力パラメータ" editing={editing} value={step.output_parameters}
                    placeholder="$$SuccessCount&#10;$$ErrorCount"
                    onChange={(v) => onUpdate({ output_parameters: v })} type="textarea-mono" />
                </div>
                <FieldBlock label="セッションプロパティ" editing={editing} value={step.session_properties}
                  placeholder="DTM::FlatFileReadOptions.Delimiter=,&#10;CommitInterval=10000"
                  onChange={(v) => onUpdate({ session_properties: v })} type="textarea-mono" />
                <FieldBlock label="詳細説明" editing={editing} value={step.description_detail}
                  placeholder="SalesforceからAccountオブジェクトを抽出し、DBのaccountテーブルへ洗替で同期する。&#10;フィルタ条件: IsDeleted=false"
                  onChange={(v) => onUpdate({ description_detail: v })} type="textarea" />
              </div>
            )}

            {/* ─── Decision ─── */}
            {step.step_type === "decision" && (
              <div className="space-y-3">
                <FieldBlock label="条件式" editing={editing} value={step.condition}
                  placeholder="$prevTaskStatus = 'Success' AND $SuccessCount > 0"
                  onChange={(v) => onUpdate({ condition: v })} type="mono" />
                <FieldBlock label="詳細説明" editing={editing} value={step.description_detail}
                  placeholder="前ステップのMappingタスクが正常終了し、処理件数が0件より多い場合にTrue。&#10;0件の場合は後処理をスキップしてEnd。"
                  onChange={(v) => onUpdate({ description_detail: v })} type="textarea" />
              </div>
            )}

            {/* ─── Notification ─── */}
            {step.step_type === "notification" && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <FieldBlock label="通知先" editing={editing} value={step.notification_email}
                    placeholder="admin@example.com, ops@example.com"
                    onChange={(v) => onUpdate({ notification_email: v })} type="text" />
                  <FieldBlock label="件名/メッセージ" editing={editing} value={step.notification_message}
                    placeholder="[IICS] IF-001 処理完了通知"
                    onChange={(v) => onUpdate({ notification_message: v })} type="text" />
                </div>
                <FieldBlock label="詳細説明" editing={editing} value={step.description_detail}
                  placeholder="処理完了時に管理者へメール通知を送信。&#10;件数・ステータスを本文に含める。"
                  onChange={(v) => onUpdate({ description_detail: v })} type="textarea" />
              </div>
            )}

            {/* ─── Assignment（変数代入）─── */}
            {step.step_type === "assignment" && (
              <div className="space-y-3">
                <div>
                  <label className="block text-[10px] text-gray-400 mb-1">代入定義</label>
                  {(step.assignments || []).map((a, ai) => (
                    <div key={ai} className="flex items-center gap-2 mb-1">
                      {editing ? (
                        <>
                          <input value={a.variable} onChange={(e) => {
                            const newa = [...(step.assignments || [])];
                            newa[ai] = { ...newa[ai], variable: e.target.value };
                            onUpdate({ assignments: newa });
                          }} className="flex-1 border rounded px-2 py-1 text-xs font-mono" placeholder="変数名" />
                          <span className="text-xs text-gray-400">=</span>
                          <input value={a.expression} onChange={(e) => {
                            const newa = [...(step.assignments || [])];
                            newa[ai] = { ...newa[ai], expression: e.target.value };
                            onUpdate({ assignments: newa });
                          }} className="flex-[2] border rounded px-2 py-1 text-xs font-mono" placeholder="式 / 値" />
                          <button onClick={() => {
                            const newa = (step.assignments || []).filter((_, j) => j !== ai);
                            onUpdate({ assignments: newa });
                          }} className="text-red-300 hover:text-red-500 text-xs">✕</button>
                        </>
                      ) : (
                        <div className="text-xs font-mono text-gray-700">{a.variable} = {a.expression}</div>
                      )}
                    </div>
                  ))}
                  {editing && (
                    <button onClick={() => onUpdate({ assignments: [...(step.assignments || []), { variable: "", expression: "" }] })}
                      className="text-[10px] text-teal-500 hover:text-teal-700">+ 代入を追加</button>
                  )}
                  {!editing && (!step.assignments || step.assignments.length === 0) && (
                    <div className="text-xs text-gray-300 italic">代入なし</div>
                  )}
                </div>
                <FieldBlock label="詳細説明" editing={editing} value={step.description_detail}
                  placeholder="変数代入の目的や計算ロジックを記述..."
                  onChange={(v) => onUpdate({ description_detail: v })} type="textarea" />
              </div>
            )}

            {/* ─── Fork（並列分岐）─── */}
            {step.step_type === "fork" && (
              <div className="space-y-3">
                <div>
                  <label className="block text-[10px] text-gray-400 mb-1">並列ブランチ</label>
                  {(step.fork_paths || []).map((branch, bi) => (
                    <div key={bi} className="flex items-center gap-2 mb-1">
                      <span className="text-xs text-indigo-500 font-semibold shrink-0">Branch {bi + 1}:</span>
                      {editing ? (
                        <>
                          <input value={branch.join(", ")} onChange={(e) => {
                            const newPaths = [...(step.fork_paths || [])];
                            newPaths[bi] = e.target.value.split(",").map((s) => s.trim()).filter(Boolean);
                            onUpdate({ fork_paths: newPaths });
                          }} className="flex-1 border rounded px-2 py-1 text-xs font-mono" placeholder="step_1, step_2, ..." />
                          <button onClick={() => {
                            const newPaths = (step.fork_paths || []).filter((_, j) => j !== bi);
                            onUpdate({ fork_paths: newPaths });
                          }} className="text-red-300 hover:text-red-500 text-xs">✕</button>
                        </>
                      ) : (
                        <div className="text-xs font-mono text-gray-700">{branch.join(" -> ")}</div>
                      )}
                    </div>
                  ))}
                  {editing && (
                    <button onClick={() => onUpdate({ fork_paths: [...(step.fork_paths || []), []] })}
                      className="text-[10px] text-indigo-500 hover:text-indigo-700">+ ブランチ追加</button>
                  )}
                  {!editing && (!step.fork_paths || step.fork_paths.length === 0) && (
                    <div className="text-xs text-gray-300 italic">ブランチ未定義</div>
                  )}
                </div>
                <FieldBlock label="詳細説明" editing={editing} value={step.description_detail}
                  placeholder="並列実行の目的やブランチ構成を記述..."
                  onChange={(v) => onUpdate({ description_detail: v })} type="textarea" />
              </div>
            )}

            {/* ─── Join（合流）─── */}
            {step.step_type === "join" && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] text-gray-400 mb-1">合流タイプ</label>
                    {editing ? (
                      <select value={step.join_type || "all"} onChange={(e) => onUpdate({ join_type: e.target.value as "all" | "any" })}
                        className="w-full border rounded px-2 py-1.5 text-xs">
                        <option value="all">All（全分岐待ち）</option>
                        <option value="any">Any（いずれか完了で続行）</option>
                      </select>
                    ) : (
                      <div className="text-xs text-gray-700">{step.join_type === "any" ? "Any（いずれか完了で続行）" : "All（全分岐待ち）"}</div>
                    )}
                  </div>
                  <FieldBlock label="対応Forkステップ" editing={editing} value={step.join_step_id}
                    placeholder="step_N"
                    onChange={(v) => onUpdate({ join_step_id: v })} type="mono" />
                </div>
                <FieldBlock label="詳細説明" editing={editing} value={step.description_detail}
                  placeholder="合流条件や待機ロジックを記述..."
                  onChange={(v) => onUpdate({ description_detail: v })} type="textarea" />
              </div>
            )}

            {/* ─── Loop（ループ）─── */}
            {step.step_type === "loop" && (
              <div className="space-y-3">
                <div>
                  <label className="block text-[10px] text-gray-400 mb-1">ループタイプ</label>
                  {editing ? (
                    <select value={step.loop_type || "count"} onChange={(e) => onUpdate({ loop_type: e.target.value as "count" | "collection" | "while" })}
                      className="w-full border rounded px-2 py-1.5 text-xs">
                      <option value="count">Count（回数指定）</option>
                      <option value="collection">Collection（コレクション反復）</option>
                      <option value="while">While（条件継続）</option>
                    </select>
                  ) : (
                    <div className="text-xs text-gray-700">
                      {step.loop_type === "collection" ? "Collection（コレクション反復）" : step.loop_type === "while" ? "While（条件継続）" : "Count（回数指定）"}
                    </div>
                  )}
                </div>
                {/* Countタイプ */}
                {(step.loop_type === "count" || !step.loop_type) && (
                  <FieldBlock label="ループ回数（式）" editing={editing} value={step.loop_count_expression}
                    placeholder="10 or $$ItemCount"
                    onChange={(v) => onUpdate({ loop_count_expression: v })} type="mono" />
                )}
                {/* Collectionタイプ */}
                {step.loop_type === "collection" && (
                  <div className="grid grid-cols-2 gap-3">
                    <FieldBlock label="コレクション変数" editing={editing} value={step.loop_collection_variable}
                      placeholder="$$ItemList"
                      onChange={(v) => onUpdate({ loop_collection_variable: v })} type="mono" />
                    <FieldBlock label="イテレータ変数" editing={editing} value={step.loop_iterator_variable}
                      placeholder="$$CurrentItem"
                      onChange={(v) => onUpdate({ loop_iterator_variable: v })} type="mono" />
                  </div>
                )}
                {/* Whileタイプ */}
                {step.loop_type === "while" && (
                  <FieldBlock label="継続条件" editing={editing} value={step.loop_condition}
                    placeholder="$$RetryFlag = 'true' AND $$Counter < 5"
                    onChange={(v) => onUpdate({ loop_condition: v })} type="mono" />
                )}
                <div>
                  <label className="block text-[10px] text-gray-400 mb-1">ループ内ステップ</label>
                  {editing ? (
                    <input value={(step.loop_body_steps || []).join(", ")} onChange={(e) => {
                      onUpdate({ loop_body_steps: e.target.value.split(",").map((s) => s.trim()).filter(Boolean) });
                    }} className="w-full border rounded px-2 py-1 text-xs font-mono" placeholder="step_2, step_3, ..." />
                  ) : (
                    <div className="text-xs font-mono text-gray-700">{(step.loop_body_steps || []).join(" -> ") || "未設定"}</div>
                  )}
                </div>
                <FieldBlock label="詳細説明" editing={editing} value={step.description_detail}
                  placeholder="ループ処理の目的やイテレーション条件を記述..."
                  onChange={(v) => onUpdate({ description_detail: v })} type="textarea" />
              </div>
            )}

            {/* ─── REST API ─── */}
            {step.step_type === "rest_api" && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <FieldBlock label="URL" editing={editing} value={step.rest_url}
                    placeholder="https://api.example.com/v1/resource"
                    onChange={(v) => onUpdate({ rest_url: v })} type="mono" />
                  <div>
                    <label className="block text-[10px] text-gray-400 mb-1">HTTPメソッド</label>
                    {editing ? (
                      <select value={step.rest_method || "GET"} onChange={(e) => onUpdate({ rest_method: e.target.value as "GET" | "POST" | "PUT" | "DELETE" })}
                        className="w-full border rounded px-2 py-1.5 text-xs">
                        <option value="GET">GET</option>
                        <option value="POST">POST</option>
                        <option value="PUT">PUT</option>
                        <option value="DELETE">DELETE</option>
                      </select>
                    ) : (
                      <div className="text-xs font-mono font-semibold text-gray-700">{step.rest_method || "GET"}</div>
                    )}
                  </div>
                </div>
                <FieldBlock label="ヘッダー" editing={editing} value={step.rest_headers}
                  placeholder="Content-Type: application/json&#10;Authorization: Bearer $$Token"
                  onChange={(v) => onUpdate({ rest_headers: v })} type="textarea-mono" />
                <FieldBlock label="リクエストボディ" editing={editing} value={step.rest_body}
                  placeholder='{"key": "value"}'
                  onChange={(v) => onUpdate({ rest_body: v })} type="textarea-mono" />
                <div>
                  <label className="block text-[10px] text-gray-400 mb-1">認証タイプ</label>
                  {editing ? (
                    <select value={step.rest_auth_type || "none"} onChange={(e) => onUpdate({ rest_auth_type: e.target.value as "none" | "basic" | "oauth2" | "api_key" })}
                      className="w-full border rounded px-2 py-1.5 text-xs">
                      <option value="none">なし</option>
                      <option value="basic">Basic認証</option>
                      <option value="oauth2">OAuth 2.0</option>
                      <option value="api_key">APIキー</option>
                    </select>
                  ) : (
                    <div className="text-xs text-gray-700">{step.rest_auth_type === "basic" ? "Basic認証" : step.rest_auth_type === "oauth2" ? "OAuth 2.0" : step.rest_auth_type === "api_key" ? "APIキー" : "なし"}</div>
                  )}
                </div>
                <FieldBlock label="詳細説明" editing={editing} value={step.description_detail}
                  placeholder="REST API呼出の目的やレスポンス処理を記述..."
                  onChange={(v) => onUpdate({ description_detail: v })} type="textarea" />
              </div>
            )}

            {/* ─── Wait（待機 - 拡張）─── */}
            {step.step_type === "wait" && (
              <div className="space-y-3">
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[10px] text-gray-400 mb-1">待機時間</label>
                    {editing ? (
                      <input type="number" value={step.wait_duration ?? ""} onChange={(e) => onUpdate({ wait_duration: e.target.value ? Number(e.target.value) : undefined })}
                        className="w-full border rounded px-2 py-1.5 text-xs" placeholder="30" />
                    ) : (
                      <div className="text-xs text-gray-700">{step.wait_duration ?? "未設定"}</div>
                    )}
                  </div>
                  <div>
                    <label className="block text-[10px] text-gray-400 mb-1">単位</label>
                    {editing ? (
                      <select value={step.wait_unit || "seconds"} onChange={(e) => onUpdate({ wait_unit: e.target.value as "seconds" | "minutes" | "hours" })}
                        className="w-full border rounded px-2 py-1.5 text-xs">
                        <option value="seconds">秒 (seconds)</option>
                        <option value="minutes">分 (minutes)</option>
                        <option value="hours">時間 (hours)</option>
                      </select>
                    ) : (
                      <div className="text-xs text-gray-700">{step.wait_unit === "minutes" ? "分" : step.wait_unit === "hours" ? "時間" : "秒"}</div>
                    )}
                  </div>
                  <FieldBlock label="待機条件（任意）" editing={editing} value={step.wait_condition}
                    placeholder="$$FileReady = 'true'"
                    onChange={(v) => onUpdate({ wait_condition: v })} type="mono" />
                </div>
                <FieldBlock label="詳細説明" editing={editing} value={step.description_detail}
                  placeholder="待機理由や条件の詳細を記述..."
                  onChange={(v) => onUpdate({ description_detail: v })} type="textarea" />
              </div>
            )}

            {/* ─── Sub-taskflow ─── */}
            {step.step_type === "sub_taskflow" && (
              <FieldBlock label="詳細説明" editing={editing} value={step.description_detail}
                placeholder="サブTaskflowの処理内容を記述..."
                onChange={(v) => onUpdate({ description_detail: v })} type="textarea" />
            )}
          </div>
        </div>

        {/* ═══ 3行目: ルーティング＋実行オプション ═══ */}
        <div className="grid grid-cols-3 gap-3">
          {/* 成功時遷移 */}
          <div className="border rounded-lg p-3 bg-green-50/50 border-green-200">
            <div className="flex items-center gap-1.5 mb-1.5">
              <span className="w-4 h-4 rounded-full bg-green-500 text-white text-[10px] flex items-center justify-center font-bold">✓</span>
              <span className="text-xs font-semibold text-green-700">成功時</span>
            </div>
            {editing ? (
              <select value={step.on_success || ROUTE_END_SUCCESS} onChange={(e) => onUpdate({ on_success: e.target.value })}
                className="w-full border border-green-200 rounded px-2 py-1.5 text-xs bg-white">
                {filteredRoutes.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            ) : (
              <div className="text-xs font-medium text-green-800">→ {routeLabel(step.on_success, steps)}</div>
            )}
          </div>

          {/* 失敗時遷移 */}
          <div className="border rounded-lg p-3 bg-red-50/50 border-red-200">
            <div className="flex items-center gap-1.5 mb-1.5">
              <span className="w-4 h-4 rounded-full bg-red-500 text-white text-[10px] flex items-center justify-center font-bold">✕</span>
              <span className="text-xs font-semibold text-red-700">失敗時</span>
            </div>
            {editing ? (
              <select value={step.on_failure || ROUTE_END_FAILURE} onChange={(e) => onUpdate({ on_failure: e.target.value })}
                className="w-full border border-red-200 rounded px-2 py-1.5 text-xs bg-white">
                {filteredRoutes.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            ) : (
              <div className="text-xs font-medium text-red-800">→ {routeLabel(step.on_failure, steps)}</div>
            )}
          </div>

          {/* 実行オプション */}
          <div className="border rounded-lg p-3 bg-gray-50 border-gray-200">
            <div className="text-xs font-semibold text-gray-600 mb-1.5">⚡ 実行オプション</div>
            {editing ? (
              <div className="space-y-1">
                <div className="flex gap-1.5">
                  <div className="flex-1"><label className="block text-[10px] text-gray-400">リトライ</label><input type="number" value={step.retry_count ?? 3} onChange={(e) => onUpdate({ retry_count: Number(e.target.value) })} className="w-full border rounded px-2 py-1 text-xs" /></div>
                  <div className="flex-1"><label className="block text-[10px] text-gray-400">間隔(秒)</label><input type="number" value={step.retry_interval ?? 300} onChange={(e) => onUpdate({ retry_interval: Number(e.target.value) })} className="w-full border rounded px-2 py-1 text-xs" /></div>
                </div>
                <div><label className="block text-[10px] text-gray-400">タイムアウト(秒)</label><input type="number" value={step.timeout_seconds ?? 3600} onChange={(e) => onUpdate({ timeout_seconds: Number(e.target.value) })} className="w-full border rounded px-2 py-1 text-xs" /></div>
              </div>
            ) : (
              <div className="text-xs text-gray-500 space-y-0.5">
                <div>🔁 {step.retry_count ?? 3}回 / {step.retry_interval ?? 300}秒間隔</div>
                <div>⏱️ タイムアウト {step.timeout_seconds ?? 3600}秒</div>
              </div>
            )}
          </div>
        </div>

        {/* 条件分岐の追加ルーティング */}
        {step.step_type === "decision" && (
          <div className="grid grid-cols-2 gap-3">
            <div className="border rounded-lg p-3 bg-amber-50/50 border-amber-200">
              <div className="text-xs font-semibold text-amber-700 mb-1.5">🔀 True パス</div>
              {editing ? (
                <select value={step.true_path || ROUTE_END_SUCCESS} onChange={(e) => onUpdate({ true_path: e.target.value })}
                  className="w-full border border-amber-200 rounded px-2 py-1.5 text-xs bg-white">
                  {filteredRoutes.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              ) : (
                <div className="text-xs text-amber-800">→ {routeLabel(step.true_path, steps)}</div>
              )}
            </div>
            <div className="border rounded-lg p-3 bg-gray-50 border-gray-200">
              <div className="text-xs font-semibold text-gray-700 mb-1.5">🔀 False パス</div>
              {editing ? (
                <select value={step.false_path || ROUTE_END_FAILURE} onChange={(e) => onUpdate({ false_path: e.target.value })}
                  className="w-full border border-gray-200 rounded px-2 py-1.5 text-xs bg-white">
                  {filteredRoutes.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              ) : (
                <div className="text-xs text-gray-700">→ {routeLabel(step.false_path, steps)}</div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/* ─── 汎用フィールドブロック ─── */
function FieldBlock({ label, editing, value, placeholder, onChange, type }: {
  label: string; editing: boolean; value?: string; placeholder: string;
  onChange: (v: string) => void; type: "text" | "mono" | "textarea" | "textarea-mono" | "mono-preview";
}) {
  const isMono = type === "mono" || type === "textarea-mono" || type === "mono-preview";
  const isTextarea = type === "textarea" || type === "textarea-mono";
  const isPreview = type === "mono-preview";

  return (
    <div>
      <label className="block text-[10px] text-gray-400 mb-0.5">{label}</label>
      {editing && !isPreview ? (
        isTextarea ? (
          <textarea value={value || ""} onChange={(e) => onChange(e.target.value)} rows={2}
            className={`w-full border rounded px-2 py-1 text-xs ${isMono ? "font-mono" : ""}`} placeholder={placeholder} />
        ) : (
          <input value={value || ""} onChange={(e) => onChange(e.target.value)}
            className={`w-full border rounded px-2 py-1.5 text-xs ${isMono ? "font-mono" : ""}`} placeholder={placeholder} />
        )
      ) : (
        value ? (
          <div className={`text-xs px-2 py-1 rounded whitespace-pre-wrap ${isMono ? "font-mono bg-gray-100 text-gray-700" : "text-gray-700"} ${isPreview ? "bg-slate-800 text-green-400 font-mono px-3 py-2 rounded-md" : ""}`}>
            {value}
          </div>
        ) : (
          <div className="text-xs text-gray-300 italic px-2 py-1">{isPreview ? "—" : "未設定"}</div>
        )
      )}
    </div>
  );
}
