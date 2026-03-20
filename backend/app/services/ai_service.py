"""Claude API統合 - AIマッピング提案機能"""

import json
import anthropic

from app.config import settings


def is_ai_available() -> bool:
    return bool(settings.CLAUDE_API_KEY)


def suggest_field_mappings(
    source_fields: list[dict],
    target_fields: list[dict],
    source_object: str = "",
    target_object: str = "",
) -> list[dict]:
    """Claude APIでソース→ターゲットのフィールドマッピングを提案する"""

    if not is_ai_available():
        raise RuntimeError("CLAUDE_API_KEYが設定されていません")

    client = anthropic.Anthropic(api_key=settings.CLAUDE_API_KEY)

    source_list = "\n".join(
        f"  - {f['name']} (型: {f.get('type', 'unknown')})" for f in source_fields
    )
    target_list = "\n".join(
        f"  - {f['name']} (型: {f.get('type', 'unknown')})" for f in target_fields
    )

    prompt = f"""あなたはデータ連携の専門家です。ソースシステムとターゲットシステムのフィールド一覧を見て、最適なマッピングを提案してください。

## ソース: {source_object}
{source_list}

## ターゲット: {target_object}
{target_list}

## ルール
- フィールド名の意味的な類似性に基づいてマッピングしてください
- 完全一致だけでなく、略語や命名規約の違い（camelCase vs snake_case等）も考慮
- 例: Name → account_name, Email → email_address, AnnualRevenue → revenue
- マッピングできないフィールドは null にしてください
- 型変換が必要な場合は transformation_logic に変換ロジックを記載
- confidence は 0.0〜1.0 で確信度を示してください

## 出力形式（JSON配列）
各要素:
{{
  "source_field": "ソースフィールド名",
  "target_field": "ターゲットフィールド名 or null",
  "confidence": 0.95,
  "transformation_logic": "そのまま連携 or 変換ロジック",
  "reason": "マッピング理由の短い説明"
}}

JSON配列のみを出力してください。"""

    message = client.messages.create(
        model="claude-sonnet-4-20250514",
        max_tokens=2000,
        messages=[{"role": "user", "content": prompt}],
    )

    response_text = message.content[0].text.strip()

    # JSON部分を抽出
    if "```" in response_text:
        json_start = response_text.find("[")
        json_end = response_text.rfind("]") + 1
        response_text = response_text[json_start:json_end]

    return json.loads(response_text)
