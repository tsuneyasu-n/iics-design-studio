# IICS Design Studio

**Informatica Intelligent Cloud Services (IICS) データ連携設計の自動化ツール**

ヒアリング → マッピング設計書 → Excel出力 の一連フローを自動化し、IICS開発の設計工数を大幅に削減します。

---

## 主な機能

| 機能 | 説明 |
|------|------|
| **ヒアリングフォーム自動生成** | ソース/ターゲットのシステム種別（Salesforce, DB, CSV, REST API）に応じた質問項目を自動生成 |
| **マッピング設計書生成** | ヒアリング回答からフィールドマッピング・型変換・処理パターンを自動推定 |
| **タスク設計** | IICSマッピングタスクの全設定（19種の変換、Session Properties、Error Handling、Parameters、Performance Tuning、Mapplets） |
| **Taskflow設計** | 11種のステップタイプ、高度なスケジューリング（Cron/カレンダー/ファイルトリガー）、監視/SLA設定 |
| **テスト仕様書自動生成** | 8カテゴリのテストシナリオ（接続/正常系/フィールド/変換/エラー/キー制約/Taskflow/性能）を自動生成 |
| **テストデータ生成** | 文字コード・区切り文字・ヘッダー有無を考慮したCSVテストデータをZIPでダウンロード |
| **Excel出力** | 4シート構成の設計書Excel（概要/マッピング定義/ソースフィールド/ターゲットフィールド） |
| **AI提案** | Claude APIによるフィールドマッピングの自動提案（オプション） |
| **共有URL** | ソース/ターゲット担当者にフィールド情報入力用URLを発行 |

## 技術スタック

- **Frontend**: Next.js 15, React 19, TypeScript, TailwindCSS 4, Mermaid.js
- **Backend**: Python 3.12+, FastAPI, SQLAlchemy, SQLite, openpyxl
- **AI** (オプション): Anthropic Claude API

---

## クイックスタート

### Docker Compose（推奨）

```bash
git clone https://github.com/your-username/iics-design-studio.git
cd iics-design-studio

# (オプション) Claude APIキーを設定
# docker-compose.yml の CLAUDE_API_KEY を編集

docker compose up --build
```

- フロントエンド: http://localhost:3000
- バックエンドAPI: http://localhost:8001
- Swagger UI: http://localhost:8001/docs

### 手動セットアップ

#### バックエンド

```bash
cd backend
python -m venv .venv
source .venv/bin/activate  # Windows: .venv\Scripts\activate
pip install -r requirements.txt

# 環境変数の設定
cp .env.example .env
# .env を編集（CLAUDE_API_KEY等）

# 起動
uvicorn app.main:app --reload --port 8001
```

#### フロントエンド

```bash
cd frontend
npm install

# 環境変数の設定
cp .env.local.example .env.local

# 起動
npm run dev
```

http://localhost:3000 にアクセスしてください。

---

## 環境変数

### バックエンド (`backend/.env`)

| 変数名 | 必須 | デフォルト | 説明 |
|--------|------|-----------|------|
| `CLAUDE_API_KEY` | No | (空) | Anthropic Claude APIキー。AIマッピング提案機能に必要 |
| `DATABASE_URL` | No | `sqlite:///iics_studio.db` | データベース接続URL |
| `CORS_ORIGINS` | No | `http://localhost:3000,http://localhost:3001` | CORS許可オリジン（カンマ区切り） |

### フロントエンド (`frontend/.env.local`)

| 変数名 | 必須 | デフォルト | 説明 |
|--------|------|-----------|------|
| `NEXT_PUBLIC_API_URL` | No | `http://localhost:8000` | バックエンドAPIのURL |

---

## プロジェクト構成

```
iics-design-studio/
├── backend/
│   ├── app/
│   │   ├── main.py              # FastAPIアプリケーション
│   │   ├── config.py            # 環境変数設定
│   │   ├── database.py          # SQLAlchemy DB設定
│   │   ├── models/              # SQLAlchemyモデル
│   │   ├── schemas/             # Pydanticスキーマ
│   │   ├── routers/             # APIエンドポイント
│   │   │   ├── interfaces.py    #   インターフェース管理
│   │   │   ├── hearing.py       #   ヒアリングフォーム
│   │   │   ├── design.py        #   設計書・Excel・テスト仕様
│   │   │   ├── patterns.py      #   連携パターン
│   │   │   ├── task_design.py   #   タスク/Taskflow設計
│   │   │   └── share.py         #   共有URL
│   │   ├── services/            # ビジネスロジック
│   │   │   └── ai_service.py    #   Claude API統合
│   │   ├── templates/           # システム種別テンプレート
│   │   └── utils/               # ユーティリティ
│   ├── requirements.txt
│   ├── Dockerfile
│   └── .env.example
├── frontend/
│   ├── src/
│   │   ├── app/                 # Next.js App Router
│   │   │   ├── page.tsx         #   ダッシュボード
│   │   │   ├── interfaces/      #   インターフェース管理
│   │   │   └── patterns/        #   連携パターン
│   │   ├── components/
│   │   │   └── design/          # 設計書コンポーネント
│   │   │       ├── TaskDesignTab.tsx     # タスク設計
│   │   │       └── TaskflowDesignTab.tsx # Taskflow設計
│   │   ├── types/               # TypeScript型定義
│   │   └── lib/                 # APIクライアント等
│   ├── package.json
│   ├── Dockerfile
│   └── .env.local.example
├── docker-compose.yml
├── LICENSE
└── README.md
```

---

## 使い方

1. **インターフェース作成**: ソース/ターゲットのシステム種別を選択
2. **ヒアリング回答**: 自動生成された質問フォームに回答（接続情報・オブジェクト・フィールド・処理方式）
3. **設計書生成**: 回答からマッピング設計書を自動生成
4. **タスク設計**: マッピングタスクの詳細設定（変換ロジック、Session Properties等）
5. **Taskflow設計**: タスクの実行順序・条件分岐・スケジュールを設計
6. **テスト仕様書生成**: テストシナリオ・テストデータを自動生成
7. **Excel出力**: 設計書をExcelファイルとしてダウンロード

---

## IICSサポート範囲

### タスク種別

マッピングタスク / 同期タスク / 一括取込タスク / レプリケーションタスク / データ転送タスク / アプリケーション統合 (CAI) / データ品質タスク / CDI-E (Elastic) タスク / コマンドタスク

### 変換タイプ（19種）

Expression / Filter / Joiner / Lookup / Router / Aggregator / Sorter / Union / Normalizer / Sequence Generator / Rank / Update Strategy / Data Masking / Cleanse / Standardizer / Deduplicate / Hierarchy Builder / Address Validator / Web Service

### Taskflowステップ（11種）

Mapping / Command / Timer / Assignment / Decision / Notification / End / Sub-Taskflow / Human Task / Data Quality / REST API

---

## ライセンス

MIT License - 詳細は [LICENSE](./LICENSE) を参照してください。
