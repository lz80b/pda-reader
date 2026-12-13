# PDA日本語リーダー（非公式）

At Peace Parents（Casey Ehrlich氏）のブログ記事を、PDA専用の用語集と翻訳方針を使って日本語で読むための非公式の静的サイトです。
At Peace Parentsの公式日本語版ではありません。記事本文は転載しません。医学的助言ではありません。

APIキー・サーバー・ビルド工程は不要です。HTML / CSS / JavaScript のみで動きます。

## 構成

| ファイル | 役割 |
|---|---|
| `index.html` | 画面 |
| `app.js` | 記事一覧の検索・絞り込み・並び替え、AI用プロンプト生成 |
| `glossary.md` | 完全版の用語集 |
| `translation.md` | 翻訳ガイドライン |
| `data/articles.json` | サイトが読む記事索引（110件） |
| `data/articles_raw.json` | 収集スクリプトの出力（タイトル・URL・日付・タグのみ） |
| `scripts/collect-articles.py` | ブログ一覧からメタデータを収集（サイトとは独立） |
| `scripts/merge-articles.py` | 収集結果と手作業の日本語情報を統合して `articles.json` を生成 |
| `scripts/validate-articles.py` | `articles.json` / `articles_raw.json` の整合性チェック |
| `scripts/build-ai.py` | `articles.json` から AI向けファイル（`llms.txt`、`ai/`）を生成 |
| `llms.txt` | AI向けの入口。最初に読む資料へのリンク集 |
| `ai/guide.md` / `ai/guide.html` | AI向けの利用指針（進め方、読解の方針、注意） |
| `ai/catalog.md` / `ai/catalog.html` | 全記事の簡潔な索引（110件、概要なし） |
| `ai/topics/*.md` / `*.html` | テーマ別索引（14テーマ、概要つき） |
| `ai/index.html` | AI向け資料のHTML版の入口（スクリプトなし） |
| `ai/init-prompt-chatgpt.txt` | ChatGPTに渡す初期化プロンプト（冒頭と末尾に送信ボタンの案内。コピーボタンもこれを使う）（生成物。手で直さない） |
| `ai/init-prompt-claude.txt` | Claudeに渡す初期化プロンプト（冒頭と末尾に送信ボタンの案内）（生成物。手で直さない） |
| `templates/chatgpt-init.template.md` | 初期化プロンプトのテンプレート。テーマ名・URLは `build-ai.py` が `THEMES` とBASE_URLから埋める |
| `data/themes.json` | テーマ定義（`THEMES` から生成）。人間向けUIのテーマ絞り込みに使う |
| `data/rids.json` | 記事の既読番号（rid）の台帳（記事ID → rid）。一度割り当てた番号は変更・再利用しない。`merge-articles.py` が更新する |
| `readstate.js` | 既読管理（v0.4）。localStorageの既読集合、ORマージ、ABSA'nリンクの解析（ブラウザとテストで共用） |
| `reading-state.html` / `reading-state.js` | 既読情報の保存・取り込みページ（ABSA'nリンクの受け取り、保存済み状態の表示、既存チャットへの取り込み文） |
| `test/readstate.test.js` | 既読管理の自動テスト。`node --test test/readstate.test.js` で実行 |

## 記事データについて

- `data/articles.json` は110件すべてを含みます。
- `featured: true` の10件が「おすすめ記事」として上部に表示されます。
- 日本語タイトル（`title_ja`）と日本語の概要（`summary_ja`）は全110件に付いています。概要は原文ページの本文を読んで書いた索引用の要約で、本文は転載していません。既存の52件は原文の冒頭・見出しと照合し、文言を2件直しました。本文全体の逐一照合は行っていないため、概要は原文の代わりにはなりません。内容は各記事のリンクで確認してください。
- 記事本文・全文翻訳は含みません。

## AI向けファイル

利用者のChatGPTやClaudeを、PDA専門の文献探索・読解アシスタントとして使うための静的ファイルです。トップページの「ChatGPTでPDA Readerを使う」「ClaudeでPDA Readerを使う」ボタンや「初期化プロンプトをコピーする」から、生成済みの初期化プロンプト（`ai/init-prompt-chatgpt.txt` / `ai/init-prompt-claude.txt`）が渡されます。

- **入口**: `llms.txt`。最初に `ai/guide.md` を読むよう案内しています。
- **利用指針**: `ai/guide.md`。推薦は3〜5件、概要は原文未照合であることを明示、取得できない情報は推測しない、などを定めています。
- **全記事索引**: `ai/catalog.md`。110件の公開日、タイトル、テーマ、状態、原文URLを一覧にしています。概要は含みません。
- **テーマ別索引**: `ai/topics/*.md`。概要つきです。1件の記事が複数のテーマに入ることがあります。
- **HTML版**: `ai/*.html` と `ai/topics/*.html`。AIのWeb取得機能で、Markdownより読み取れる場合に備えた同内容の版です。スクリプトは使いません。

生成元は `data/articles.json` だけです。記事データを二重に管理しないため、AI向けファイルは手で編集せず、次のスクリプトで作り直してください。

```sh
python3 scripts/build-ai.py --base-url https://<owner>.github.io/<repo>/
```

`--base-url` に公開先のURLを渡すと、ファイル内のURLがすべてそのURLから組み立てられます。アカウント名は、スクリプトにもファイルにもハードコードしていません。テーマの分類は `scripts/build-ai.py` 内の `THEMES` にある対応表で決めています。テーマ名・説明・タグはここが唯一の定義で、`ai/topics/`、`llms.txt`、初期化プロンプト、`data/themes.json` はすべてここから生成されます。タグの追加や変更があったら、この表も見直してください。

## ローカルで動かす

```sh
cd pda-reader
python3 -m http.server 8000
```

ブラウザで http://localhost:8000/ を開きます。`glossary.md` / `translation.md` の取得や完全版コピーは、`file://` では動きません。HTTP経由で開いてください。

## データを更新する

```sh
python3 scripts/collect-articles.py     # 一覧ページからメタデータを取得 → data/articles_raw.json
python3 scripts/merge-articles.py      # 既存の日本語情報と統合 → data/articles.json
python3 scripts/validate-articles.py   # 検証
python3 scripts/build-ai.py --base-url https://<owner>.github.io/<repo>/   # AI向けファイルを再生成
```

`articles.json` を変えたら、`build-ai.py` を実行して `llms.txt` と `ai/` も更新してください。

`collect-articles.py` は公開ブログの一覧ページ（`/blog?page=1〜5`）にアクセスします。頻繁に実行せず、必要なときだけ使ってください。
`merge-articles.py` は既存の `articles.json` の日本語フィールドを上書きしません。新規記事を追加するときは、原文を確認してから `summary_ja` を手で書いてください。

## GitHub Pages で公開する

公開前に次を確認してください。

1. 公開先のGitHubアカウントとリポジトリ名を決める。
2. 公開するファイル一覧を確認する（`.gitignore` で除外されていることも確認）。
3. リポジトリを作成し、`main` に push する。
4. Settings → Pages → Deploy from a branch → `main` / `(root)` を選ぶ。

公開URLは `https://<owner>.github.io/<repo>/` です。サブディレクトリでも動くよう、すべてのパスを相対パスにしています。

## AIへの渡し方

- **実機での確認状況（作者の手元での結果）**
  - ChatGPT・Claude: 公開URL（GitHub Pages）上の `glossary.md` / `translation.md` を取得できた。
  - Gemini: 公開URLの取得はできなかった。指示文は手動で貼り付けてください。
  - 記事URLを渡したときの本文取得、ボタンから指示付きで開く動作（`?q=` パラメータ）、ask-ai-widget の動作は、まだ確認していません。
- **Gemini** では、指示をコピーして貼り付けてください。
- **ChatGPT / Claude** では、記事ごとのボタンから指示付きで新しいチャットを開けます（`?q=` パラメータ）。この動作は未確認です。
- **任意の記事URL**は、記事欄に入力してから AI を選びます。URLを AI が取得できない場合は、原文を貼り付けてもらう流れになります。
- 指示文には、短縮用語集・翻訳方針・完全版へのリンク（取得可能な場合）が含まれます。
- 外部AIのログイン状態、無料枠、URL取得の可否は保証されません。
- 外部AIへ送られるのは、選んだ記事のURL・タイトル・指示文です。このサイトは入力内容を保存しません。

## 外部ライブラリ

- ask-ai-widget 0.1.0（MIT、https://github.com/agilek/ask-ai-widget）を jsDelivr CDN から読み込みます。
- CDN が読めない場合は、ボタンとコピー操作によるフォールバックで動きます。
