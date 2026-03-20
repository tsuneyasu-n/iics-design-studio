"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { apiClient } from "@/lib/api";
import { InterfaceData, STATUS_LABELS } from "@/types/interface";

export default function InterfaceListPage() {
  const [interfaces, setInterfaces] = useState<InterfaceData[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiClient<InterfaceData[]>("/api/interfaces")
      .then(setInterfaces)
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-gray-900">インターフェース管理</h1>
        <Link
          href="/interfaces/new"
          className="bg-blue-600 text-white px-4 py-2 rounded-lg text-sm hover:bg-blue-700"
        >
          新規作成
        </Link>
      </div>

      <div className="bg-white rounded-lg shadow">
        {loading ? (
          <div className="p-8 text-center text-gray-500">読み込み中...</div>
        ) : interfaces.length === 0 ? (
          <div className="p-8 text-center text-gray-500">
            インターフェースがまだありません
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
                <th className="px-5 py-3 text-left text-xs font-medium text-gray-500 uppercase">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {interfaces.map((iface) => (
                <tr key={iface.id} className="hover:bg-gray-50">
                  <td className="px-5 py-3 font-mono text-sm">{iface.interface_id}</td>
                  <td className="px-5 py-3 text-sm">{iface.name}</td>
                  <td className="px-5 py-3 text-sm text-gray-600">{iface.source_system_type}</td>
                  <td className="px-5 py-3 text-sm text-gray-600">{iface.target_system_type}</td>
                  <td className="px-5 py-3">
                    <span className="px-2 py-1 rounded-full text-xs bg-gray-100 text-gray-700">
                      {STATUS_LABELS[iface.status] || iface.status}
                    </span>
                  </td>
                  <td className="px-5 py-3">
                    <Link href={`/interfaces/${iface.id}`} className="text-blue-600 hover:underline text-sm">
                      詳細
                    </Link>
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
