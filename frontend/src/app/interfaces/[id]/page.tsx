"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { apiClient } from "@/lib/api";
import { InterfaceData, STATUS_LABELS, SYSTEM_TYPES } from "@/types/interface";

function getSystemLabel(value: string): string {
  return SYSTEM_TYPES.find((st) => st.value === value)?.label || value;
}

export default function InterfaceDetailPage() {
  const params = useParams();
  const id = params.id as string;
  const [iface, setIface] = useState<InterfaceData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiClient<InterfaceData>(`/api/interfaces/${id}`)
      .then(setIface)
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) return <div className="p-8 text-gray-500">読み込み中...</div>;
  if (!iface) return <div className="p-8 text-red-500">インターフェースが見つかりません</div>;

  return (
    <div>
      <div className="flex items-center gap-3 mb-6">
        <Link href="/interfaces" className="text-gray-500 hover:text-gray-700">
          ← 一覧に戻る
        </Link>
      </div>

      <div className="bg-white rounded-lg shadow p-6 mb-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">{iface.name}</h1>
            <p className="text-sm text-gray-500 font-mono mt-1">{iface.interface_id}</p>
          </div>
          <span className="px-3 py-1 rounded-full text-sm bg-gray-100 text-gray-700">
            {STATUS_LABELS[iface.status] || iface.status}
          </span>
        </div>

        {iface.description && (
          <p className="text-gray-600 mb-4">{iface.description}</p>
        )}

        <div className="grid grid-cols-2 gap-4 text-sm">
          <div>
            <span className="text-gray-500">ソースシステム:</span>
            <span className="ml-2 font-medium">{getSystemLabel(iface.source_system_type)}</span>
          </div>
          <div>
            <span className="text-gray-500">ターゲットシステム:</span>
            <span className="ml-2 font-medium">{getSystemLabel(iface.target_system_type)}</span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Link
          href={`/interfaces/${id}/hearing`}
          className="bg-white rounded-lg shadow p-6 hover:shadow-md transition-shadow border-l-4 border-yellow-500"
        >
          <h3 className="font-semibold text-lg mb-2">ヒアリング</h3>
          <p className="text-sm text-gray-600">
            ソース・ターゲットの接続情報、フィールド定義、処理方式をヒアリングします
          </p>
          <span className="inline-block mt-3 text-blue-600 text-sm">開始する →</span>
        </Link>

        <Link
          href={`/interfaces/${id}/design`}
          className="bg-white rounded-lg shadow p-6 hover:shadow-md transition-shadow border-l-4 border-purple-500"
        >
          <h3 className="font-semibold text-lg mb-2">設計書</h3>
          <p className="text-sm text-gray-600">
            ヒアリング結果からマッピング設計書を自動生成し、Excelで出力します
          </p>
          <span className="inline-block mt-3 text-blue-600 text-sm">確認する →</span>
        </Link>

        <div className="bg-white rounded-lg shadow p-6 border-l-4 border-gray-300 opacity-60">
          <h3 className="font-semibold text-lg mb-2">テスト</h3>
          <p className="text-sm text-gray-600">
            テストデータの自動生成とテスト結果の記録（Phase 2で実装予定）
          </p>
          <span className="inline-block mt-3 text-gray-400 text-sm">Coming Soon</span>
        </div>
      </div>
    </div>
  );
}
