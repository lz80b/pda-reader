#!/usr/bin/env python3
"""Generate AI-facing static files from data/articles.json.

Usage:
  python3 scripts/build-ai.py --base-url https://<owner>.github.io/<repo>/

Outputs (under the repository root):
  llms.txt
  ai/index.html
  ai/guide.md, ai/guide.html
  ai/catalog.md, ai/catalog.html
  ai/topics/<theme>.md, ai/topics/<theme>.html
  ai/init-prompt-chatgpt.txt  (ChatGPT: user note at top; copy button uses this)
  ai/init-prompt-claude.txt   (Claude: user note at end)
  (both from templates/chatgpt-init.template.md)
  data/themes.json            (theme definitions for the human UI)

Single source of truth: data/articles.json. THEMES below only maps existing
tags to themes; it holds no article data. Every URL in the output is built
from --base-url, so no account name is hard-coded.
"""

from __future__ import annotations

import argparse
import html
import json
import sys
from dataclasses import dataclass
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent

# (slug, theme title, description, tags mapped to this theme)
THEMES = [
    ("recommended", "おすすめ",
     "最初に読むとよい記事。運営者が選定したもの。",
     []),
    ("basics", "PDAの基本理解",
     "PDAという理解の枠組み、用語、概念の入口。",
     ["PDAの理解", "パラダイムシフト"]),
    ("nervous-system", "神経系と脅威反応",
     "脅威反応、神経系の状態、共同調整。",
     ["神経系とPDA", "神経系の安全", "神経系の仕組み", "神経系の反応", "耐性の窓", "共同調整"]),
    ("autonomy-safety", "安心感と自律性",
     "主観的な安心感、自律性、小さな選択。",
     ["主観的な安心感と自律性", "自律性と試行", "境界線"]),
    ("accommodations", "要求の低減と環境調整",
     "要求を減らす、環境を整える。",
     ["環境調整", "要求を下げる", "実践としてのストリューイング"]),
    ("practical", "実践的対応とコミュニケーション",
     "日常場面での具体的な対応。",
     ["実践ツール", "緊張を和らげる", "コミュニケーション", "治療的な遊び", "遊び", "聖なる一時停止", "ABA", "イコライズ", "本の紹介"]),
    ("meltdown-masking", "メルトダウンとマスキング",
     "急性の反応、マスキング、危機的な興奮への対応。",
     ["マスキング"]),
    ("burnout-recovery", "バーンアウトと回復",
     "親自身のバーンアウト、回復の過程。",
     ["バーンアウト", "バーンアウトと回復", "バーンアウトと生き延び方", "負けること"]),
    ("acceptance-family", "受容と家族生活",
     "受容、家族生活の維持、期待の手放し。",
     ["根本的受容", "不安", "アイデンティティと言葉"]),
    ("siblings", "きょうだい児と家族の安全",
     "きょうだい児、生活分離、家族の安全。",
     ["きょうだい"]),
    ("school-services", "学校・医療・支援者への働きかけ",
     "学校や医療との関係、アドボカシー、支援の求め方。",
     ["学校", "アドボカシー", "アドボカシーと制度の変革", "専門家に理解されにくい"]),
    ("daily-life", "食事・睡眠・季節行事",
     "生活上の困難と行事への対応。",
     ["食事の困難", "睡眠", "基本的欲求とPDA", "祝日", "休暇", "画面時間"]),
    ("research-diagnosis", "研究・診断・医学的知見",
     "研究、診断、スクリーニング。",
     ["研究", "根拠となる研究", "診断", "診断と呼び名"]),
    ("long-term", "長期的視点と親の支え",
     "長期的な子育て、意味づけ、親の不安。",
     ["長期的な子育て", "意味を見つける", "直感を信じる", "スピリチュアル", "マインドフルネス", "脱条件づけ"]),
    ("real-stories", "経験談・実例",
     "著者や家族の経験に基づく記事。",
     ["実話", "PDA子育ての歩み", "子育ての考え方"]),
]

# Themes chosen by an article flag instead of by tags: slug -> flag name.
THEME_FLAG = {"recommended": "featured"}

STATUS_WITH_SUMMARY = "日本語概要あり（原文未照合）"
STATUS_INDEX_ONLY = "索引のみ（概要なし・原文未確認）"


@dataclass
class L:
    """A link. url is absolute (built from --base-url)."""
    text: str
    url: str


def inline_md(x) -> str:
    if isinstance(x, L):
        return f"[{x.text}]({x.url})"
    return str(x)


def inline_html(x) -> str:
    if isinstance(x, L):
        return f'<a href="{html.escape(x.url, quote=True)}">{html.escape(x.text)}</a>'
    return html.escape(str(x))


# Block types: ("h1", s) ("h2", s) ("p", s|L) ("ul", [s|L]) ("table", headers, rows)
def render_md(blocks) -> str:
    out: list[str] = []
    for b in blocks:
        k = b[0]
        if k == "h1":
            out.append(f"# {b[1]}")
        elif k == "h2":
            out.append(f"## {b[1]}")
        elif k == "p":
            out.append(inline_md(b[1]))
        elif k == "ul":
            out += [f"- {inline_md(i)}" for i in b[1]]
        elif k == "table":
            hdr, rows = b[1], b[2]
            out.append("| " + " | ".join(hdr) + " |")
            out.append("|" + "---|" * len(hdr))
            for r in rows:
                out.append("| " + " | ".join(inline_md(c).replace("|", "\\|") for c in r) + " |")
        out.append("")
    return "\n".join(out).rstrip() + "\n"


def render_html(blocks, title: str) -> str:
    parts: list[str] = []
    for b in blocks:
        k = b[0]
        if k == "h1":
            parts.append(f"<h1>{html.escape(b[1])}</h1>")
        elif k == "h2":
            parts.append(f"<h2>{html.escape(b[1])}</h2>")
        elif k == "p":
            parts.append(f"<p>{inline_html(b[1])}</p>")
        elif k == "ul":
            items = "".join(f"<li>{inline_html(i)}</li>" for i in b[1])
            parts.append(f"<ul>{items}</ul>")
        elif k == "table":
            hdr, rows = b[1], b[2]
            th = "".join(f"<th>{html.escape(h)}</th>" for h in hdr)
            body = "".join(
                "<tr>" + "".join(f"<td>{inline_html(c)}</td>" for c in r) + "</tr>" for r in rows
            )
            parts.append(
                f'<div class="tw"><table><thead><tr>{th}</tr></thead><tbody>{body}</tbody></table></div>'
            )
    return f"""<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{html.escape(title)}</title>
<style>
body{{font:16px/1.75 system-ui,-apple-system,sans-serif;margin:0;color:#24332d;background:#fff}}
main{{max-width:860px;margin:auto;padding:24px 16px}}
h1{{font-size:24px;line-height:1.35}}h2{{font-size:19px;margin-top:28px}}
.tw{{overflow-x:auto}}table{{border-collapse:collapse;font-size:14px;width:100%}}
td,th{{border:1px solid #ccc;padding:5px 7px;vertical-align:top;text-align:left}}
</style>
</head>
<body><main>
{chr(10).join(parts)}
</main></body>
</html>
"""


def load_articles() -> list[dict]:
    with open(REPO / "data" / "articles.json", encoding="utf-8") as f:
        return json.load(f)


def theme_slugs_for(article: dict) -> list[str]:
    tags = {t.casefold() for t in article["tags"]}
    out = []
    for slug, _t, _d, mapped in THEMES:
        flag = THEME_FLAG.get(slug)
        if flag:
            if article.get(flag):
                out.append(slug)
        elif tags & {m.casefold() for m in mapped}:
            out.append(slug)
    return out


def theme_title(slug: str) -> str:
    return next(t for s, t, _d, _m in THEMES if s == slug)


def display_title(a: dict) -> str:
    return a["title_ja"] or a["title_en"]


def status(a: dict) -> str:
    return STATUS_WITH_SUMMARY if a["summary_ja"] else STATUS_INDEX_ONLY


def sorted_newest_first(articles: list[dict]) -> list[dict]:
    return sorted(articles, key=lambda a: a["published_at"], reverse=True)


def guide_blocks(base: str) -> list:
    llms = L("llms.txt", base + "llms.txt")
    return [
        ("h1", "PDA日本語リーダー：AI向け利用指針"),
        ("p", "このファイルは、AIアシスタントがPDA関連の文献を探し、読解を支援するための指針です。"
              "非公式の資料で、At Peace Parentsの公式版ではありません。医学的な助言ではありません。"),
        ("p", L("AIの入口（llms.txt）", llms.url)),
        ("h2", "参照できる資料"),
        ("ul", [
            L("全記事索引（簡潔・110件）", base + "ai/catalog.md"),
            L("テーマ別索引（概要つき）", base + "ai/index.html"),
            L("用語集（完全版）", base + "glossary.md"),
            L("翻訳ガイドライン", base + "translation.md"),
        ]),
        ("h2", "進め方"),
        ("ul", [
            "利用者の質問や関心のあるテーマを確認する。",
            "関連するテーマ別索引を取得する。複数のテーマに関係する場合は、複数取得する。",
            "必要に応じて全記事索引を参照する。",
            "関連性の高い記事を3〜5件推薦する。各記事について、日本語タイトル（ない場合は英語タイトル）、公開日、概要、推薦理由、原文URLを示す。",
            "概要は索引用の要約であり、原文を確認したものとは限らない。状態欄の違い（原文未照合・索引のみ）を明示する。",
            "利用者が記事を選んだら、原文URLから直接取得を試みる。",
            "取得できた場合は、用語集と翻訳ガイドラインに従って日本語で読解を支援する。",
            "取得できない場合は、その旨を伝え、利用者に原文の貼り付けを依頼する。",
            "同じ会話の中で、追加質問や関連記事の検索に対応する。",
        ]),
        ("h2", "読解の方針"),
        ("ul", [
            "短い要約だけでなく、著者の論理展開、具体的な経験談、実践例を理解できる解説を重視する。",
            "利用者が原文本文を貼り付けた場合は、省略せず全文を日本語に翻訳する。全文翻訳ができない場合は、その旨を明示する。",
            "URLのみの場合は、取得できた範囲で、著作権上許容される範囲の解説をする。",
            "著者の経験談、仮説、独自の説明概念と、医学的に確立された事実を区別する。",
            "AI自身の補足や考察は、記事の内容と分けて示す。",
            "取得できなかった情報を、タイトルや索引から推測して補わない。",
            "索引だけを確認した状態と、原文を確認した状態を区別して伝える。",
        ]),
        ("h2", "注意"),
        ("ul", [
            "外部AIのWeb取得機能の有無や精度は、利用環境によって異なる。",
            "翻訳や解説には誤りが含まれる可能性がある。重要な判断の前に原文を参照すること。",
            "個別の診断・治療を断定しない。",
        ]),
    ]


def catalog_blocks(articles: list[dict], base: str) -> list:
    rows = []
    for a in sorted_newest_first(articles):
        themes = theme_slugs_for(a)
        theme_names = "、".join(theme_title(s) for s in themes) if themes else "その他"
        title = display_title(a)
        if a["title_en"] and a["title_en"] != title:
            title = f"{title}（{a['title_en']}）"
        rows.append([a["published_at"], title, str(a["rid"]), theme_names, status(a), L("原文", a["url"])])
    return [
        ("h1", "PDA日本語リーダー：全記事索引"),
        ("p", f"{len(articles)}件。概要は含みません。詳細はテーマ別索引を参照してください。"),
        ("p", "状態欄の「日本語概要あり（原文未照合）」は、索引用の要約があるが原文を確認していないことを示します。"),
        ("table", ["公開日", "タイトル", "rid", "テーマ", "状態", "原文"], rows),
        ("p", L("AIの入口（llms.txt）", base + "llms.txt")),
    ]


def theme_order(slug: str, articles: list[dict]) -> list[dict]:
    """Flag-based themes keep their curated order; others are newest first."""
    if THEME_FLAG.get(slug) == "featured":
        return sorted(articles, key=lambda a: a["featured_order"])
    return sorted_newest_first(articles)


def topic_blocks(slug: str, title: str, desc: str, articles: list[dict], total: int, base: str) -> list:
    items = theme_order(slug, articles)
    ordered = THEME_FLAG.get(slug) == "featured"
    blocks: list = [
        ("h1", f"テーマ別索引：{title}"),
        ("p", desc),
        *([("p", "この索引は、記載されている順序（おすすめの順）のまま紹介してください。日付順に並べ替えないでください。")] if ordered else []),
        ("p", f"{len(items)}件（全{total}件中）。各記事の状態欄を確認してください。"
              "「原文未照合」は、索引用の要約で原文を確認していないことを示します。"),
        ("p", L("全記事索引", base + "ai/catalog.md")),
    ]
    for a in items:
        blocks.append(("h2", display_title(a)))
        meta = [f"rid：{a['rid']}", f"公開日：{a['published_at']}"]
        if a["title_en"] != display_title(a):
            meta.append(f"英語タイトル：{a['title_en']}")
        meta.append(f"状態：{status(a)}")
        meta.append(f"タグ：{'、'.join(a['tags']) or 'なし'}")
        meta.append(L("原文を開く", a["url"]))
        blocks.append(("ul", meta))
        if a["summary_ja"]:
            blocks.append(("p", f"概要（索引用・原文未照合）：{a['summary_ja']}"))
        else:
            blocks.append(("p", "概要：未作成。原文を確認してから判断してください。"))
    return blocks


INIT_TEMPLATE = REPO / "templates" / "chatgpt-init.template.md"


# Notes for the human user, not for the AI. They tell the user to press send,
# because opening ?q= only fills the input box. The AI is told to skip them.
# The same user-facing note is placed at the top and at the end of both prompts:
# ChatGPT's mobile app shows only the end, and ChatGPT's web view shows the top.
USER_NOTE = (
    "【利用者への案内（AIへの指示ではありません）】\n"
    "この文章は、入力欄に入っているだけでは始まりません。内容を確認して、"
    "入力欄の右にある送信ボタン（↑のマーク）を押してください。\n"
    "（AIは、この案内の部分を読み飛ばしてください。）\n"
    "【案内ここまで】"
)


def init_prompt_chatgpt(base: str) -> str:
    return USER_NOTE + "\n\n" + init_prompt_text(base) + "\n\n" + USER_NOTE + "\n"


def init_prompt_claude(base: str) -> str:
    return USER_NOTE + "\n\n" + init_prompt_text(base) + "\n\n" + USER_NOTE + "\n"


def init_prompt_text(base: str) -> str:
    """Fill the ChatGPT/Claude init prompt template from THEMES and base URL.

    The template holds no theme names or theme URLs; they come from THEMES here.
    """
    template = INIT_TEMPLATE.read_text(encoding="utf-8")
    # Flag-based themes (おすすめ) get their own top-screen item, not a category.
    recommended = [slug for slug, _t, _d, _m in THEMES if THEME_FLAG.get(slug)]
    categories = [(slug, title) for slug, title, _d, _m in THEMES if not THEME_FLAG.get(slug)]
    assert len(recommended) == 1, recommended
    theme_lines = "\n".join(f"- {title}：{base}ai/topics/{slug}.md" for slug, title in categories)
    text = (template
            .replace("{{THEME_INDEX_LIST}}", theme_lines)
            .replace("{{THEME_COUNT}}", str(len(categories)))
            .replace("{{RECOMMENDED_INDEX_URL}}", f"{base}ai/topics/{recommended[0]}.md")
            .replace("{{BASE_URL}}", base))
    # The read-state placeholder is filled in the browser at launch time.
    if text.count("<<READ_STATE>>") != 1:
        sys.exit("init prompt template must contain <<READ_STATE>> exactly once")
    leftover = [p for p in ("{{", "}}") if p in text]
    if leftover:
        sys.exit(f"init prompt template has unfilled placeholders: {leftover}")
    return text


def themes_json() -> str:
    """Theme definitions for the human-facing UI (same THEMES as above)."""
    data = [{"slug": s, "title": t, "description": d, "tags": m, "flag": THEME_FLAG.get(s)}
            for s, t, d, m in THEMES]
    return json.dumps(data, ensure_ascii=False, indent=2) + "\n"


def write(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        f.write(text)


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--base-url", required=True, help="公開先のURL（例: https://<owner>.github.io/<repo>/）")
    args = ap.parse_args()

    base = args.base_url.strip()
    if not base.startswith("https://"):
        sys.exit("--base-url は https:// で始めてください")
    if not base.endswith("/"):
        base += "/"

    articles = load_articles()
    total = len(articles)

    # llms.txt
    llms = [
        ("h1", "PDA日本語リーダー（非公式）"),
        ("p", "At Peace Parents のブログ記事の日本語索引と、PDA専用の用語集・翻訳ガイドラインです。"
              "公式の日本語版ではありません。医学的な助言ではありません。"),
        ("h2", "AI向け資料"),
        ("ul", [
            L("利用指針（最初に読む）", base + "ai/guide.md"),
            L("全記事索引（簡潔）", base + "ai/catalog.md"),
            L("テーマ別索引（HTML版の入口）", base + "ai/index.html"),
        ]),
        ("h2", "テーマ別索引（Markdown）"),
        ("ul", [L(theme_title(s), base + f"ai/topics/{s}.md") for s, _t, _d, _m in THEMES]),
        ("h2", "参照資料"),
        ("ul", [
            L("用語集（完全版）", base + "glossary.md"),
            L("翻訳ガイドライン", base + "translation.md"),
        ]),
        ("h2", "注意"),
        ("p", "概要は索引用で、原文を確認していない場合があります。取得できなかった情報を推測しないでください。"),
    ]
    write(REPO / "llms.txt", render_md(llms))

    # guide
    g = guide_blocks(base)
    write(REPO / "ai" / "guide.md", render_md(g))
    write(REPO / "ai" / "guide.html", render_html(g, "PDA日本語リーダー：AI向け利用指針"))

    # catalog
    c = catalog_blocks(articles, base)
    write(REPO / "ai" / "catalog.md", render_md(c))
    write(REPO / "ai" / "catalog.html", render_html(c, "PDA日本語リーダー：全記事索引"))

    # topics
    counts = {}
    for slug, title, desc, _mapped in THEMES:
        members = [a for a in articles if slug in theme_slugs_for(a)]
        counts[slug] = len(members)
        tb = topic_blocks(slug, title, desc, members, total, base)
        write(REPO / "ai" / "topics" / f"{slug}.md", render_md(tb))
        write(REPO / "ai" / "topics" / f"{slug}.html", render_html(tb, f"テーマ別索引：{title}"))

    # HTML landing page (no JavaScript)
    idx = [
        ("h1", "PDA日本語リーダー：AI向け資料"),
        ("p", "AIアシスタントが参照するための、非公式の静的資料です。"),
        ("h2", "まず読む"),
        ("ul", [L("利用指針", base + "ai/guide.html"), L("全記事索引（簡潔）", base + "ai/catalog.html")]),
        ("h2", "テーマ別索引"),
        ("ul", [L(f"{t}（{counts[s]}件）", base + f"ai/topics/{s}.html") for s, t, _d, _m in THEMES]),
        ("h2", "参照資料"),
        ("ul", [L("用語集（完全版）", base + "glossary.md"), L("翻訳ガイドライン", base + "translation.md")]),
        ("h2", "Markdown版"),
        ("p", L("llms.txt", base + "llms.txt")),
    ]
    write(REPO / "ai" / "index.html", render_html(idx, "PDA日本語リーダー：AI向け資料"))

    # ChatGPT/Claude init prompt (generated; do not edit the output by hand)
    write(REPO / "ai" / "init-prompt-chatgpt.txt", init_prompt_chatgpt(base))
    write(REPO / "ai" / "init-prompt-claude.txt", init_prompt_claude(base))

    # theme definitions for the human UI
    write(REPO / "data" / "themes.json", themes_json())

    uncategorized = [a for a in articles if not theme_slugs_for(a)]
    print(f"articles: {total}")
    print(f"catalog rows: {total}")
    for s, t, _d, _m in THEMES:
        print(f"  {s}: {counts[s]}")
    print(f"uncategorized (catalog only): {len(uncategorized)}")
    print(f"base-url: {base}")


if __name__ == "__main__":
    main()
