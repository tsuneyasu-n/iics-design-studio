"use client";

import { useState, useRef, useEffect } from "react";

interface SelectWithCustomProps {
  value: string;
  onChange: (value: string) => void;
  options: string[];
  label?: string;
  placeholder?: string;
  help?: string;
}

/**
 * 選択肢から選べる＋カスタム値を自由入力できるドロップダウン
 * optionsの先頭が "未設定" の場合は空文字として扱う
 */
export default function SelectWithCustom({
  value,
  onChange,
  options,
  label,
  placeholder,
  help,
}: SelectWithCustomProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);

  // 現在の値の表示テキスト
  const displayText = value || placeholder || "未設定";

  // フィルタリング（「未設定」は除外して検索）
  const filtered = options.filter(
    (o) =>
      o !== "未設定" &&
      o.toLowerCase().includes(search.toLowerCase())
  );

  // 外側クリックで閉じる
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setSearch("");
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const handleSelect = (val: string) => {
    onChange(val === "未設定" ? "" : val);
    setOpen(false);
    setSearch("");
  };

  const handleCustomSubmit = () => {
    if (search.trim()) {
      onChange(search.trim());
      setOpen(false);
      setSearch("");
    }
  };

  return (
    <div ref={containerRef} className="relative">
      {label && <label className="block text-xs text-slate-500 mb-1">{label}</label>}

      <button
        type="button"
        onClick={() => { setOpen(!open); setSearch(""); }}
        className="w-full border border-slate-300 rounded px-3 py-2 text-sm text-left bg-white hover:border-blue-400 flex items-center justify-between"
      >
        <span className={value ? "" : "text-slate-400"}>
          {displayText}
        </span>
        <svg className="w-4 h-4 text-slate-400 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {open && (
        <div className="absolute z-50 w-full mt-1 bg-white border border-slate-200 rounded-lg shadow-lg max-h-64 overflow-hidden">
          {/* 検索・カスタム入力 */}
          <div className="p-2 border-b border-slate-100">
            <input
              autoFocus
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  if (filtered.length > 0 && !search) {
                    handleSelect(filtered[0]);
                  } else if (search.trim()) {
                    // 完全一致があればそれを選択、なければカスタム
                    const exact = filtered.find((o) => o === search.trim());
                    if (exact) {
                      handleSelect(exact);
                    } else {
                      handleCustomSubmit();
                    }
                  }
                }
                if (e.key === "Escape") { setOpen(false); setSearch(""); }
              }}
              placeholder="検索 or カスタム入力..."
              className="w-full border border-slate-200 rounded px-2 py-1.5 text-sm focus:outline-none focus:border-blue-400"
            />
          </div>

          <div className="max-h-48 overflow-y-auto">
            {/* 未設定オプション */}
            <button
              type="button"
              onClick={() => handleSelect("")}
              className={`w-full text-left px-3 py-2 text-sm hover:bg-slate-50 ${
                !value ? "bg-blue-50 text-blue-700 font-medium" : "text-slate-400"
              }`}
            >
              未設定
              {!value && <span className="ml-auto float-right text-blue-500">✓</span>}
            </button>

            {/* 既存選択肢 */}
            {filtered.map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => handleSelect(opt)}
                className={`w-full text-left px-3 py-2 text-sm hover:bg-blue-50 ${
                  value === opt ? "bg-blue-50 text-blue-700 font-medium" : ""
                }`}
              >
                {opt}
                {value === opt && <span className="ml-auto float-right text-blue-500">✓</span>}
              </button>
            ))}

            {/* カスタム入力オプション */}
            {search && !options.includes(search.trim()) && (
              <button
                type="button"
                onClick={handleCustomSubmit}
                className="w-full text-left px-3 py-2 text-sm hover:bg-green-50 text-green-700 border-t border-slate-100 flex items-center gap-2"
              >
                <span>➕</span>
                <span>&quot;{search}&quot; をカスタム値として追加</span>
              </button>
            )}
          </div>
        </div>
      )}

      {help && <p className="text-xs text-slate-400 mt-0.5">{help}</p>}
    </div>
  );
}
