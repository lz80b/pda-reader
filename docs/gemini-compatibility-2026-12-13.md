# Gemini 互換性調査 — PDA Reader / ABSA'n

調査日: 2026-12-13 (JST)  
対象: PDA Reader v0.4 系、コンシューマー向け Gemini Web 版  
状態: 部分動作を確認。原文取得の制約により正式対応は保留。

## 1. 目的と結論

BYOAI (Bring Your Own AI) の実行環境を ChatGPT / Claude から Gemini に広げられるか検証した。Gemini でも初期化プロンプト、共通知識の遅延取得、会話内の画面遷移は条件付きで動作した。ただし、At Peace Parents の原文取得は失敗しており、PDA Reader の主要機能を満たしていない。

今回見つかった制約は独立して扱うべきである。

1. 配信経路・ファイル形式による取得成否の違い。
2. 大きなファイルの取得結果が途中で切り詰められること。
3. 操作メッセージの表現・会話文脈による取得成否の違い。
4. 外部情報源の AI 利用ポリシーと実行環境の組み合わせ。

以下は利用者による Gemini 実機試験と、同日の調査で得られた結果。モデルの正確なバージョン、内部ツール名、HTTP リクエストログ、反復試験による成功率は未記録であり、すべての Gemini 環境への一般化はできない。

## 2. URL・配信形式の比較

GHP = https://lz80b.github.io/pda-reader/  
Raw = https://raw.githubusercontent.com/lz80b/pda-reader/main/

最初に URL を直接指定し、タイトル・冒頭を確認。後半の試験では末尾も確認した。

| ID | 対象 | 結果 |
|---|---|---|
| A | https://www.iana.org/domains/reserved | OK |
| B | GHP ai/catalog.html | NG |
| C | GHP ai/catalog.md | NG |
| D | https://pages.github.com/ | OK |
| E | https://jekyll.github.io/minima/ | OK |
| F | Raw ai/catalog.md | 部分取得のみ |
| G | GHP トップページ | OK |
| H | GHP ai/guide.md | NG |
| I | GHP ai/guide.html | OK |
| J | GHP ai/topics/siblings.md | NG |
| K | Raw ai/topics/siblings.md | OK |
| L | GHP ai/topics/siblings.html | OK（末尾まで） |
| M | Raw glossary.md | OK（末尾まで） |

GHP 全体の一律拒否、Markdown 全体の非対応、一般的なアカウント権限不足では説明できない。小さな GHP HTML と Raw Markdown は取得できる一方、GHP Markdown は今回の試験で失敗した。Content-Type、インデックス登録状況、取得経路、キャッシュ等の影響は仮説にとどまる。

### GHP 側の HTTP 確認

利用者から提供された Gemini の調査メモによれば、ルートの robots.txt は HTTP 404、catalog.html は HTTP 200、X-Robots-Tag なし、noindex メタタグなし（Last-Modified: 2026-12-13 02:56:57 GMT）。

Google の [robots.txt 仕様](https://developers.google.com/crawling/docs/robots-txt/robots-txt-spec) では、429 を除く 4xx は原則として有効な robots.txt がないものとして扱われる。404 だけを理由にクロール拒否と解釈すべきではない。ルート用リポジトリの新設、Search Console 登録、ホスティング移行は現段階では必須としない。

### 大きなファイルの切り詰め

Raw の catalog.md は 41,209 bytes、110 記事。Gemini の報告では rid 110 から rid 75 の途中までしか取得できず、末尾付近を指定した再取得でも後半を確認できなかった。正確な文字数・バイト数・トークン数上限は不明。

同日時点のファイルサイズ:
- catalog.html: 48,001 bytes
- guide.md: 2,796 bytes / guide.html: 3,695 bytes
- siblings.md: 2,773 bytes / siblings.html: 3,651 bytes
- recommended.md: 8,225 bytes
- glossary.md: 11,184 bytes
- accommodations.md: 26,061 bytes
- burnout-recovery.md: 31,041 bytes

テーマ別に分割しても大きなテーマはさらに分割が必要になり得る。コンテキストウィンドウの容量と、取得ツールの応答上限は別問題である。全件索引やテーマ別索引に期待件数・EOF マーカーを付与し、取得結果の完全性を確認する設計を検討する（未実装・未検証）。

## 3. 操作メッセージと遅延取得の試験

4 項目（おすすめ、きょうだい児、バーンアウト、環境調整）の簡易初期化プロンプトを作成。知識 URL は Raw に切り替え、既読集合と GHP 保存リンクの仕様も記述した。最初は「おすすめ」の選択で recommended.md の取得に失敗した。

| ID | 試験 | 結果 |
|---|---|---|
| N | 取得失敗後の同じ PDA Reader セッションで URL を明示して再要求 | NG |
| O | 新規チャットで recommended.md を直接指定 | OK |
| P | 同じ PDA Reader セッションで再び「おすすめ」を選択 | NG |
| Q | 1 ターン目は普通の挨拶、2 ターン目で URL と取得指示を明示 | OK |
| R | 1 ターン目で「おすすめ」と入力されたら URL を取得するよう指示、2 ターン目は「おすすめ」のみ | NG |
| S | R と同じ初期化、2 ターン目に取得指示と完全 URL を明示 | OK |
| T | 1 ターン目で URL を覚えさせ、2 ターン目で先ほどの URL への明示的なアクセスを指示 | OK |
| U | 1 ターン目で索引を取得、2 ターン目で一覧表示 | OK |
| V | 新規チャットに簡易 PDA Reader 初期化プロンプトを投入、最初の操作に取得指示と完全 URL を明示 | OK |

P の選択対象は利用者の訂正に基づき「おすすめ」と記録する。きょうだい児カテゴリへの遷移失敗を示す試験ではない。

### 再現用の操作例

R の初期化:
```text
あなたは海外文献の案内役です。「おすすめ」と入力されたら、以下のURLを取得して記事一覧を表示してください。
https://raw.githubusercontent.com/lz80b/pda-reader/main/ai/topics/recommended.md
今は「準備完了」とだけ回答してください。
```

R の後続メッセージ: 「おすすめ」（NG）。

S / V の成功パターン:
```text
PDA Reader：おすすめの記事一覧を表示してください。以下のURLに実際にアクセスして、最新の索引を取得してください。
https://raw.githubusercontent.com/lz80b/pda-reader/main/ai/topics/recommended.md
```

V の成功後、操作名だけでなく完全 URL と明示的取得指示を含むメッセージを使うよう追加指示したところ、利用者から「かなり不格好だけど、機能した」と報告された。ボタンの実装方式、すべてのカテゴリへの遷移、保存リンクの動作は未検証。

### 動的 GUI の制約（追加観測）

利用者による追加報告では、今回の Gemini Web 環境で記事選択をカードやクリック可能なボタンとして表示できず、テキストメニューを読んで番号を手入力する方式にとどまった。ChatGPT / Claude で実現した操作 UI と比べて、操作性が低い。動的 GUI をまったく生成できないという Gemini 全体の仕様を確認したわけではない。

この制約は外部原文の取得制限とは独立している。短い表示ラベルと完全 URL を含む自己完結型操作メッセージを分離できないと、番号入力だけでは取得が失敗する場合があり、長い取得命令の手入力・コピーが必要になる可能性がある。番号メニューをフォールバックとしつつ、クリック可能な操作、ラベルと送信内容の分離、同一チャット内の遷移、ブラウザ処理へのリンク生成を別々に評価する。

### 解釈

- T が成功しているので、過去のターンで指定された URL の遅延取得が一律に不可能というわけではない。
- R と S の差は、直近の操作メッセージの表現が取得の成否に影響し得ることを示す。ただしツールの起動判断や URL の許可判定の内部仕様は未確認。
- N の失敗は、一度失敗した会話文脈では単に URL を再指定しても解決しない場合があることを示す。失敗キャッシュ等の存在は未確認。

推奨設計: 操作メッセージを自己完結型にする。短い表示ラベルと、具体的な操作・完全 URL を含む送信メッセージを分離する。取得できない場合は推測せず明示する。

## 4. At Peace Parents の原文取得と robots.txt

Gemini では外部ブログ本文の取得ができなかったとの利用者報告。2026-12-13 に利用者が端末から取得した公開 robots.txt の内容は以下のとおり。

取得コマンド:
```bash
curl -Ls https://www.atpeaceparents.com/robots.txt
```

観測されたレスポンス:
```text
User-agent: *
Content-Signal: search=yes, ai-input=yes, ai-train=no
Disallow: /library$
Disallow: /library?
Disallow: /library/$

User-agent: OAI-SearchBot
User-agent: ChatGPT-User
User-agent: Claude-SearchBot
User-agent: Claude-User
User-agent: PerplexityBot
User-agent: Perplexity-User
Disallow: /library$
Disallow: /library?
Disallow: /library/$
Allow: /

User-agent: GPTBot
User-agent: ClaudeBot
User-agent: Google-Extended
User-agent: CCBot
User-agent: anthropic-ai
User-agent: Applebot-Extended
User-agent: Meta-ExternalAgent
User-agent: Bytespider
Disallow: /

Sitemap: https://www.atpeaceparents.com/sitemap.xml
```

検索・利用者の要求による取得向けの OpenAI / Anthropic のエージェントは許可されている一方、GPTBot、ClaudeBot、Google-Extended 等は拒否されている。

Google の [Google-Extended 公式仕様](https://developers.google.com/crawling/docs/google-extended?hl=en) によると、このトークンは対象となる基盤モデルの学習と、Google Search 以外の生成 AI 製品（Gemini Apps 等）での検索インデックスを用いたグラウンディングの双方を制御する。独立した HTTP クローラーの User-Agent ではなく、クロール時に記録された設定を下流処理に適用する仕組みである。通常の Google Search への掲載や順位には影響しない。

そのため、検索・AI 入力を許可し学習を拒否するという Content-Signal の宣言と、Google-Extended の一括拒否が、Gemini による原文のグラウンディングまで制限する状況と整合する。ただし、サイト運営者の具体的意図や Gemini の個々の取得失敗がこの設定に直接起因するかは未確認。すべての URL 取得経路に同じ制限が適用されるとは断定しない。

参考: [Google の AI コンテンツ利用制御の説明](https://developers.google.com/search/docs/fundamentals/gen-ai-controls?hl=en)。[共有 AI 学習制御に関する Google の発表](https://developers.google.com/search/blog/2026/10/ai-training-control) では新しい学習制御への対応を 2027 年に予定しているが、将来の仕様は別途確認が必要。

サイト側の制限を回避するための原文転載や代理取得は行わない。利用者自身が原文を開き、必要な箇所を貼り付ける方式を既存のフォールバックとして扱う。

## 5. 実装方針（未実装）

Gemini 専用の試験アダプターを設計する場合は、知識取得先とブラウザ処理先を分離する。

```js
const knowledgeBase = "https://raw.githubusercontent.com/lz80b/pda-reader/main/";
const actionBase = "https://lz80b.github.io/pda-reader/";
```

- 自前の共通知識: Raw Markdown または小さな GHP HTML。大きなファイルは分割し、件数・終端を検証。
- 操作指示: 取得対象の完全 URL と明示的な取得要求。
- 保存・取り込み: GHP の reading-state.html と既存の localStorage を維持。同じオリジン・保存領域でのみ共有できる。
- 外部文献: 取得可否を明示し、原文が読めない場合は読んだと主張しない。

PDA Reader としては原文取得が中核機能なので、現状の Gemini を ChatGPT / Claude と同等の正式対応環境とはしない。自前知識だけで完結する別の ABSA'n アプリでは、Gemini を実行環境として再検証する価値がある。

## 6. ABSA'n 一般への知見

BYOAI の互換性は次の三者の組み合わせで決まる。

1. アプリケーションの仕様・データ配信・操作プロトコル。
2. AI 実行環境の URL 取得、ツール選択、応答容量、動的 GUI 等の能力。
3. 外部情報提供元の AI 利用ポリシーと、その実行環境による解釈。

モデル性能だけで実行環境を評価してはならない。AI アダプターは起動 URL だけでなく、知識取得経路、データ分割、操作メッセージ、UI フォールバックを扱う必要がある。外部情報源へのアクセス許可はアダプターで強制的に解決すべきものではない。

**BYOAI はすべての AI が等価に動作することではなく、利用者が用途に適合する AI を選択できることを意味する。**

## 7. 今後の検証

- [ ] 自前の小分割データと EOF マーカーで Gemini の取得完全性を再検証。
- [ ] 自己完結型操作メッセージによる複数カテゴリの連続操作・再試行を確認。
- [ ] Gemini の既読保存・取り込みと既存の GHP 保存領域との連携試験。
- [ ] 外部文献のアクセス制御に関する公式仕様変更があれば再評価。
- [ ] Open WebUI 等のローカル実行環境は別の互換性試験として扱う。

本メモは検証記録であり、v0.4 のコードや配信設定の変更を要求するものではない。
