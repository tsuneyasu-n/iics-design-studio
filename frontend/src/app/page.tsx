"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { apiClient } from "@/lib/api";
import { InterfaceData, STATUS_LABELS } from "@/types/interface";

export default function Dashboard() {
  const [interfaces, setInterfaces] = useState<InterfaceData[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiClient<InterfaceData[]>("/api/interfaces")
      .then(setInterfaces)
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  const statusCounts = interfaces.reduce<Record<string, number>>((acc, iface) => {
    acc[iface.status] = (acc[iface.status] || 0) + 1;
    return acc;
  }, {});

  return (
    <div>
      <h1 className="text-2xl font-bold text-gray-900 mb-6">ダッシュボード</h1>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-8">
        <div className="bg-white rounded-lg shadow p-5">
          <p className="text-sm text-gray-500">総インターフェース数</p>
          <p className="text-3xl font-bold text-blue-600 mt-1">{interfaces.length}</p>
        </div>
        <div className="bg-white rounded-lg shadow p-5">
          <p className="text-sm text-gray-500">ヒアリング中</p>
          <p className="text-3xl font-bold text-yellow-600 mt-1">{statusCounts["hearing"] || 0}</p>
        </div>
        <div className="bg-white rounded-lg shadow p-5">
          <p className="text-sm text-gray-500">設計中</p>
          <p className="text-3xl font-bold text-purple-600 mt-1">{statusCounts["designing"] || 0}</p>
        </div>
        <div className="bg-white rounded-lg shadow p-5">
          <p className="text-sm text-gray-500">完了</p>
          <p className="text-3xl font-bold text-green-600 mt-1">{statusCounts["completed"] || 0}</p>
        </div>
      </div>

      <div className="bg-white rounded-lg shadow">
        <div className="flex items-center justify-between p-5 border-b">
          <h2 className="text-lg font-semibold">最近のインターフェース</h2>
          <Link
            href="/interfaces/new"
            className="bg-blue-600 text-white px-4 py-2 rounded-lg text-sm hover:bg-blue-700 transition-colors"
          >
            新規作成
          </Link>
        </div>
        {loading ? (
          <div className="p-8 text-center text-gray-500">読み込み中...</div>
        ) : interfaces.length === 0 ? (
          <div className="p-8 text-center text-gray-500">
            <p>インターフェースがまだありません</p>
            <Link href="/interfaces/new" className="text-blue-600 hover:underline mt-2 inline-block">
              最初のインターフェースを作成する
            </Link>
          </div>
        ) : (
          <table className="w-full">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-5 py-3 text-left text-xs font-medium text-gray-500 uppercase">IF-ID</th>
                <th className="px-5 py-3 text-left text-xs font-medium text-gray-500 uppercase">名称</th>
                <th className="px-5 py-3 text-left text-xs font-medium text-gray-500 uppercase">ソース</th>
                <th className="px-5 py-3 text-left text-xs font-medium text-gray-500 uppercase">ターゲット</th>
                <th className="px-5 py-3 text-left text-xs font-medium text-gray-500 uppercase">ステータス</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {interfaces.slice(0, 10).map((iface) => (
                <tr key={iface.id} className="hover:bg-gray-50">
                  <td className="px-5 py-3">
                    <Link href={`/interfaces/${iface.id}`} className="text-blue-600 hover:underline font-mono text-sm">
                      {iface.interface_id}
                    </Link>
                  </td>
                  <td className="px-5 py-3 text-sm">{iface.name}</td>
                  <td className="px-5 py-3 text-sm text-gray-600">{iface.source_system_type}</td>
                  <td className="px-5 py-3 text-sm text-gray-600">{iface.target_system_type}</td>
                  <td className="px-5 py-3">
                    <span className="px-2 py-1 rounded-full text-xs bg-gray-100 text-gray-700">
                      {STATUS_LABELS[iface.status] || iface.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
