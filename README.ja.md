<p align="center">
  <img src="docs/hero.svg" width="100%" alt="FigurineFlow">
</p>

<h1 align="center">FigurineFlow</h1>
<p align="center">参考画像からパーツ分割、FDM 3D プリンターでの出力、組み立てまで。</p>
<p align="center">
  <a href="README.md">简体中文</a> · <a href="README.en.md">English</a> · <b>日本語</b> · <a href="README.ko.md">한국어</a><br>
  <a href="https://github.com/leytonliu/FigurineFlow/releases/latest">ダウンロード</a> ·
  <a href="docs/quickstart.md">図解ガイド</a> ·
  <a href="https://github.com/leytonliu/FigurineFlow/issues">不具合の報告</a> ·
  <a href="LICENSE">ライセンス</a>
</p>
<p align="center">
  <img alt="最新リリース" src="https://img.shields.io/github/v/release/leytonliu/FigurineFlow?color=8259ef">
  <img alt="Python 3.11 以上" src="https://img.shields.io/badge/Python-3.11%2B-3979bd">
  <img alt="Codex と Claude Code" src="https://img.shields.io/badge/agent-Codex%20%7C%20Claude%20Code-ed8248">
  <img alt="MIT ライセンス" src="https://img.shields.io/badge/license-MIT-64748b">
</p>

<table>
  <tr>
    <td width="50%" align="center"><a href="examples/mario/README.md"><img src="docs/turntable.gif" width="100%" alt="マリオの完成形を回転して確認"></a><br><b>マリオ</b> · 全高 180 mm、31 パーツの制作例</td>
    <td width="50%" align="center"><a href="examples/bud/README.md"><img src="docs/explode.gif" width="100%" alt="小灯菇の傘、本体、左右の目を分解表示"></a><br><b>小灯菇</b> · 4 パーツの STL で分割を体験</td>
  </tr>
</table>

## FigurineFlow とは

色ごとにパーツを分けて印刷し、最後に組み立てるフィギュアのための制作ツールです。ブラウザーで使うローカルアプリと、Codex や Claude Code が工程ごとに参照する [12 個のスキル](.agents/skills)が入っています。

たとえば、正面からはきれいに見える目でも、斜めから見るとくぼみの側壁が見えてしまうことがあります。[マリオの制作記録](examples/mario/README.md)では、その修正から、実際に印刷して分かった色の境目の隙間まで、写真と比較画像で追えます。

<table>
  <tr>
    <td width="50%" valign="top"><b>🖊️ 直したい箇所を画像で指定</b><br><br>気になるところに印を付けて、残したい形や変更点を記入。印の位置も含めてエージェントに渡せます。</td>
    <td width="50%" valign="top"><b>🧩 組んだ状態と分解した状態を見比べる</b><br><br>パーツを隠したり、1 個だけ表示したりして接合面を確認。切断位置をプレビューしてから Blender で平面分割できます。</td>
  </tr>
  <tr>
    <td valign="top"><b>🖨️ プレートごとに確認</b><br><br>色別の配置を試し、Bambu Studio の 3MF からパーツとプレートの対応を確認。再スライス後の警告も追えます。</td>
    <td valign="top"><b>↩️ 必要なパーツだけやり直す</b><br><br>差し替えるファイルを選び、同じ工程のほかのファイルはそのまま残します。元の版は履歴から開けます。</td>
  </tr>
</table>

## 制作の流れ

画面は簡体字中国語です。手元にモデルや配置済みの 3MF があれば、該当する工程から始められます。

| プレビュー | 工程 | 作業内容 |
| :---: | --- | --- |
| <img src="examples/mario/hero.webp" width="150" alt="複数の参考画像"> | **1. 参考** | 基準にする画像と全高を決め、変えたくない特徴を記録します。 |
| <img src="examples/mario/views.webp" width="150" alt="複数の参考画像"> | **02 多視図** | 正面、左、右、背面の整合性を確認してから Tripo で生成します。 |
| <img src="examples/mario/stitch.webp" width="150" alt="縫い目の比較"> | **03 造形確認** | Tripo で分割と面の補完を終えた元の GLB を登録します。開放辺と出所を確認してハッシュを固定します。 |
| <img src="examples/mario/split.webp" width="150" alt="分割したパーツ"> | **04 分割と仮組み** | Blender で全体を指定の高さに合わせ、複製上で細部を整え、色分けと仮組みを行います。 |
| <img src="examples/mario/socket.webp" width="150" alt="目のくぼみの修正"> | **05 配置とスライス** | 色ごとに配置し、各プレートを再スライスしてサポートと Z シームを確認します。 |
| <img src="examples/mario/print.webp" width="100" alt="出力した実物"> | **6. 实打** | 接着前に仮組みし、隙間や自立の様子を写真とともに記録します。 |
| <img src="docs/guide.png" width="150" alt="組み立て説明書"> | **7. 发布** | パーツ一覧と組み立て図を編集し、印刷画面から PDF に保存します。 |

## はじめ方

**まず試すだけなら** Python 3.11 以上とブラウザーがあれば起動できます。平面分割には Blender、プレートごとの再スライスには対応する Bambu Studio が必要です。

### エージェントに準備を頼む

Codex または Claude Code に次の文を送ってください。

> https://github.com/leytonliu/FigurineFlow をクローンし、AGENTS.md を読んで、Python とローカルツールの状態を確認してからアプリを起動してください。まずは「小灯菇」のコピーで試します。

### 自分で起動する

```sh
git clone https://github.com/leytonliu/FigurineFlow.git
cd FigurineFlow
python -X utf8 flow.py
```

Windows では `start-windows.cmd` をダブルクリック、macOS と Linux では `sh start-mac.command` でも起動できます。ブラウザーが開かなければ [ローカルアプリ](http://127.0.0.1:8767/) にアクセスしてください。終了はターミナルで Ctrl+C です。

1. **制作例を見る**　「马里奥」→「查看制作过程」で、完成品を回転させたり各工程の画像を見たりできます。
2. **自分で分割する**　「小灯菇」→「打开示例副本」でコピーを開きます。`02-orange.stl` を選び、Z 軸の 46 mm に切断面を合わせてみてください。
3. **自分の作品を作る**　「新建项目」で開始工程を選び、画像、モデル、または 3MF を追加します。

## 修正を依頼するには

リポジトリをエージェントで開き、アプリの右上で使うエージェントを選びます。変更点を記入し、「交给 Codex」などのボタンで依頼文をコピーして、エージェントの会話に貼り付けます。

> 帽子のマークだけを直してください。表から見た形と出っ張りの高さはそのままで、裏面と受け側の底を平らにしてください。正面と斜めからの比較画像をお願いします。配置済みの 3MF は変更しないでください。

結果を確認し、修正が必要なら「返工」で対象ファイルを指定します。内容に問題がなければ、チェック項目を確認して次の工程へ進んでください。

## 画面例

<table>
  <tr>
    <td width="50%" valign="top"><img src="docs/studio.png" width="100%" alt="プロジェクト一覧"><br><b>プロジェクト一覧</b> · 完成したマリオを 36 方向から確認。</td>
    <td width="50%" valign="top"><img src="docs/bud.png" width="100%" alt="小灯菇の分解表示"><br><b>分解表示</b> · スライダーでパーツ同士の距離を調整。</td>
  </tr>
  <tr>
    <td width="50%" valign="top"><img src="docs/cut.png" width="100%" alt="切断面のプレビュー"><br><b>切断位置</b> · モデルを回して切断面の交線を確認。</td>
    <td width="50%" valign="top"><img src="docs/review.png" width="100%" alt="修正前後の目のくぼみ"><br><b>仕上がり</b> · 同じ角度から目の縁を比較。</td>
  </tr>
  <tr>
    <td valign="top"><img src="docs/plates.png" width="100%" alt="プレートとパーツ一覧"><br><b>プレート一覧</b> · パーツ番号から印刷するプレートを検索。</td>
    <td valign="top"><img src="docs/guide.png" width="100%" alt="組み立て説明書の編集画面"><br><b>組み立て説明書</b> · 図と手順を並べ、A4 での仕上がりを確認。</td>
  </tr>
</table>

## データとライセンス

- プロジェクトは既定でホームディレクトリの `.figurineflow` に保存されます。エージェントへの依頼文にはローカルのファイルパスが含まれます。送信前に内容を確認してください。
- 配置案の CSV はパーツの外形寸法に基づく見積もりです。接地面やサポート、印刷禁止領域はスライサーで確認してください。印刷の開始と作品の公開は利用者が行います。
- コード、スキル、テンプレート、オリジナル作例「小灯菇」には [MIT ライセンス](LICENSE) が適用されます。マリオのキャラクター、商標、作例画像は対象外です。マリオの元モデルと印刷用プロジェクトは含まれていません。

[図解ガイド](docs/quickstart.md) · [標準フローと注意点（中国語）](docs/golden-path.md) · [コマンド一覧](docs/cli.md) · [設計と参考プロジェクト](docs/design.md) · [開発への参加](CONTRIBUTING.md)
