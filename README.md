# LeakMap World / データ流出マップ

世界の個人情報流出事件を地図上に可視化し、流出件数と情報レベル、悪用リスクを直感的に学べるセキュリティ教育用Webアプリです。

## 主な機能

- MapLibre GL JSによるダークテーマの世界地図
- 件数に応じた円の大きさと、情報レベルに応じた色・パーティクル
- 企業名、国、公表年、件数、Lv1〜Lv5で絞り込める事件一覧
- 件数順・公表年順の並び替え
- ピンまたは一覧項目から開く事件詳細カード
- 情報レベル凡例と「このサイトについて」モーダル
- スマートフォンでは一覧パネルを開閉式に表示

## 必要環境

- Node.js 20以上
- npm

## ローカル開発

```bash
npm install
npm run dev
```

ブラウザで `http://localhost:5173/` を開きます。

## ビルドと確認

```bash
npm run build
npm run preview
```

`npm run build` はTypeScriptの型チェックとViteの本番ビルドを実行し、公開ファイルを `dist/` に生成します。

## Cloudflare Pagesへのデプロイ

### ダッシュボードからデプロイ

1. GitHubにリポジトリを作成してpushします。
2. Cloudflare Dashboardで **Workers & Pages > Create application > Pages > Import an existing Git repository** を開きます。
3. このリポジトリを選択します。
4. ビルド設定を次のように入力します。
   - Framework preset: `Vite`
   - Build command: `npm run build`
   - Build output directory: `dist`
5. **Save and Deploy** を実行します。
6. ビルド完了後、表示された `*.pages.dev` URLで公開を確認します。

以降はGitHubのデフォルトブランチへpushすると自動デプロイされます。

### Wrangler CLIからデプロイ

```bash
npx wrangler login
npx wrangler pages deploy dist --project-name leakmap-world
```

初回実行前にビルドします。

```bash
npm run build
```

プロジェクト名がCloudflare Pages上で未作成の場合は、ダッシュボードで同じ名前のPagesプロジェクトを作成してからCLIを実行してください。カスタムドメインはCloudflare Pagesの **Custom domains** から設定できます。

## 公開前の確認

- PCとスマートフォンで地図とピンが表示される
- 一覧の件数順・年順とLvフィルターが動作する
- 一覧項目とピンから詳細カードが開く
- モーダルの出典リンクが新しいタブで開く
- デプロイ後のOGP画像が `/og-image.png` で取得できる

## データ出典と帰属

`data/incidents.json` の各イベントには個別の `sourceUrl` を設定し、詳細カードから確認できる構成です。

- 地図タイル: [OpenFreeMap](https://openfreemap.org/)
- 地図データ: [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors
- イベント情報: 各企業の公表資料、規制当局資料、報道機関の公表情報を使用

Have I Been PwnedのカタログAPIは将来的な補完候補として計画書に記載しており、現行データには使用していません。将来HIBPデータを利用する場合は、リンク付きのCC BY 4.0帰属表示をUIに追加します。

## データ利用上のルール

- 公表された情報のみを使用し、実際の漏洩データや個人を特定できる情報は扱わない
- 件数はアカウント数・人数・レコード数・可能性を混同せず表示する
- 漏洩履歴を根拠にした営業・勧誘導線を作らない
- マイナンバーは単体で即悪用できるものとしてではなく、他情報との組み合わせでリスクを持つものとして説明する
