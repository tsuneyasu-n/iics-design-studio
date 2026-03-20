"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { apiClient } from "@/lib/api";
import { InterfaceData } from "@/types/interface";
import { HearingForm, HearingQuestion } from "@/types/hearing";

const CATEGORY_LABELS: Record<string, string> = {
  source_connection: "ソース接続情報",
  source_object: "ソースオブジェクト情報",
  source_field: "ソースフィールド情報",
  source_processing: "処理方式（ソース側）",
  source_error_handling: "エラー処理（ソース側）",
  target_connection: "ターゲット接続情報",
  target_object: "ターゲットオブジェクト情報",
  target_field: "ターゲットフィールド情報",
  target_processing: "処理方式（ターゲット側）",
  target_error_handling: "エラー処理（ターゲット側）",
};

export default function HearingPage() {
  const params = useParams();
  const id = params.id as string;
  const [iface, setIface] = useState<InterfaceData | null>(null);
  const [form, setForm] = useState<HearingForm | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    Promise.all([
      apiClient<InterfaceData>(`/api/interfaces/${id}`),
      apiClient<HearingForm>(`/api/hearing/by-interface/${id}`).catch(() => null),
    ])
      .then(([ifaceData, formData]) => {
        setIface(ifaceData);
        if (formData) {
          setForm(formData);
          const ans: Record<string, string> = {};
          formData.questions.forEach((q) => {
            if (q.answer) ans[q.id] = q.answer;
          });
          setAnswers(ans);
        }
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [id]);

  async function handleGenerate() {
    if (!iface) return;
    setGenerating(true);
    setMessage("");
    try {
      const newForm = await apiClient<HearingForm>("/api/hearing/generate", {
        method: "POST",
        body: JSON.stringify({
          interface_id: iface.id,
          source_system_type: iface.source_system_type,
          target_system_type: iface.target_system_type,
        }),
      });
      setForm(newForm);
      setAnswers({});
      setMessage("ヒアリングフォームを生成しました");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "エラーが発生しました");
    } finally {
      setGenerating(false);
    }
  }

  async function handleSubmit() {
    if (!form) return;
    setSaving(true);
    setMessage("");
    try {
      const answerList = Object.entries(answers).map(([question_id, answer]) => ({
        question_id,
        answer,
      }));
      await apiClient("/api/hearing/submit", {
        method: "POST",
        body: JSON.stringify({
          hearing_form_id: form.id,
          answers: answerList,
        }),
      });
      setMessage("回答を保存しました");
      // フォームを再取得してステータス更新
      const updated = await apiClient<HearingForm>(`/api/hearing/${form.id}`);
      setForm(updated);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "エラーが発生しました");
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <div className="p-8 text-gray-500">読み込み中...</div>;
  if (!iface) return <div className="p-8 text-red-500">インターフェースが見つかりません</div>;

  // カテゴリでグループ化
  const groupedQuestions: Record<string, HearingQuestion[]> = {};
  if (form) {
    for (const q of form.questions) {
      if (!groupedQuestions[q.category]) groupedQuestions[q.category] = [];
      groupedQuestions[q.category].push(q);
    }
  }

  return (
    <div>
      <div className="flex items-center gap-3 mb-6">
        <Link href={`/interfaces/${id}`} className="text-gray-500 hover:text-gray-700">
          ← 戻る
        </Link>
        <h1 className="text-2xl font-bold text-gray-900">ヒアリング</h1>
      </div>

      {message && (
        <div className="mb-4 px-4 py-3 rounded-lg bg-blue-50 text-blue-700 text-sm">{message}</div>
      )}

      {!form ? (
        <div className="bg-white rounded-lg shadow p-8 text-center">
          <p className="text-gray-600 mb-4">
            ソース（{iface.source_system_type}）とターゲット（{iface.target_system_type}）の情報を
            ヒアリングするフォームを自動生成します。
          </p>
          <button
            onClick={handleGenerate}
            disabled={generating}
            className="bg-blue-600 text-white px-6 py-3 rounded-lg hover:bg-blue-700 disabled:opacity-50"
          >
            {generating ? "生成中..." : "ヒアリングフォームを生成"}
          </button>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="bg-white rounded-lg shadow p-4 flex items-center justify-between">
            <div className="text-sm text-gray-600">
              ステータス: <span className="font-medium">{form.status === "unanswered" ? "未回答" : form.status === "answered" ? "回答済" : form.status}</span>
              　|　質問数: {form.questions.length}件
            </div>
            <div className="flex gap-3">
              <button
                onClick={handleSubmit}
                disabled={saving}
                className="bg-green-600 text-white px-4 py-2 rounded-lg text-sm hover:bg-green-700 disabled:opacity-50"
              >
                {saving ? "保存中..." : "回答を保存"}
              </button>
              <Link
                href={`/interfaces/${id}/design`}
                className="bg-purple-600 text-white px-4 py-2 rounded-lg text-sm hover:bg-purple-700"
              >
                設計書生成へ
              </Link>
            </div>
          </div>

          {Object.entries(groupedQuestions).map(([category, questions]) => (
            <div key={category} className="bg-white rounded-lg shadow">
              <div className="px-5 py-3 bg-gray-50 border-b rounded-t-lg">
                <h3 className="font-semibold text-gray-800">
                  {CATEGORY_LABELS[category] || category}
                </h3>
              </div>
              <div className="p-5 space-y-4">
                {questions.map((q) => (
                  <div key={q.id}>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      {q.question_text.replace(/^【(ソース|ターゲット)】/, "")}
                      {q.is_required ? <span className="text-red-500 ml-1">*</span> : null}
                    </label>
                    {q.help_text && (
                      <p className="text-xs text-gray-500 mb-1">{q.help_text}</p>
                    )}
                    {q.question_type === "textarea" ? (
                      <textarea
                        rows={4}
                        value={answers[q.id] || ""}
                        onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })}
                        className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 font-mono"
                      />
                    ) : q.question_type === "select" ? (
                      <select
                        value={answers[q.id] || ""}
                        onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })}
                        className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                      >
                        <option value="">選択してください</option>
                        {q.options && JSON.parse(q.options).map((opt: string) => (
                          <option key={opt} value={opt}>{opt}</option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type="text"
                        value={answers[q.id] || ""}
                        onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })}
                        className="w-full border rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                      />
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))}

          <div className="flex justify-end gap-3">
            <button
              onClick={handleSubmit}
              disabled={saving}
              className="bg-green-600 text-white px-6 py-3 rounded-lg hover:bg-green-700 disabled:opacity-50"
            >
              {saving ? "保存中..." : "回答を保存"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
