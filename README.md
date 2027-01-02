# マイブラウザ

好きなサイト、アプリの窓、メモや時計を、一画面に自由に並べられるブラウザです。並べた形は保存され、次に開いたときもそのまま出ます。Mac、Windows、Linuxで使えます。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/dark.png">
  <img src="docs/light.png" alt="2つのサイトと、時計、メモ、天気を並べた画面">
</picture>

- **サイト:** いくつでも並べて、同時に見られます。
- **アプリ:** よく使うアプリを登録して開けます。アプリの窓を、ブラウザ内に表示することもできます(見るだけで、操作は元の窓で行います)。
- **部品:** 秒針つきの時計、世界時計、メモ、天気予報を置けます。
- **配置:** マウスでつかんで、好きな位置と大きさにできます。
- **ダークモード:** パソコンの設定とは別に、このブラウザの中だけを暗くできます。

## ダウンロード

| パソコン | ファイル |
| --- | --- |
| Mac(Appleシリコン。M1以降) | [MyBrowser-Mac-AppleSilicon.zip](https://github.com/AkahaneNoriaki/my-browser/releases/latest/download/MyBrowser-Mac-AppleSilicon.zip) |
| Mac(Intel) | [MyBrowser-Mac-Intel.zip](https://github.com/AkahaneNoriaki/my-browser/releases/latest/download/MyBrowser-Mac-Intel.zip) |
| Windows(64ビット) | [MyBrowser-Windows.zip](https://github.com/AkahaneNoriaki/my-browser/releases/latest/download/MyBrowser-Windows.zip) |
| Linux(64ビット、x86_64) | [MyBrowser-Linux.zip](https://github.com/AkahaneNoriaki/my-browser/releases/latest/download/MyBrowser-Linux.zip) |

macOS 13以降、Windows 10以降が必要です。Macの種類は、画面左上のアップルメニューの「このMacについて」で分かります。

ZIPを展開すると「MyBrowser」フォルダができます。有料の開発者証明による署名は付けていないため、初めて開くときに警告が出ます。このページからダウンロードしたものだけを開いてください。

### Macで開く

1. 「マイブラウザ」を「アプリケーション」フォルダに入れて、一度開きます。警告が出たら「完了」を押します。
2. 「システム設定」の「プライバシーとセキュリティ」を開き、下のほうにある「このまま開く」を押します。このボタンは、手順1から約1時間だけ出ます。
3. 確認に答えると開きます。次からは、ふつうに開けます。

詳しくは[Appleの説明](https://support.apple.com/ja-jp/102445)を見てください。

### Windowsで開く

1. ZIPを右クリックして「すべて展開」を選びます。
2. 「MyBrowser」フォルダの中の `MyBrowser.exe` を開きます。
3. 「WindowsによってPCが保護されました」と出たら、「詳細情報」を押し、「実行」を押します。

「スマート アプリ コントロール」が有効なパソコンでは、開けないことがあります。[このアプリだけを許可する方法はない](https://support.microsoft.com/ja-jp/windows/security/threat-malware-protection/smart-app-control-frequently-asked-questions)ため、その場合は使えません。

### Linuxで開く

展開した場所で、次を実行します。

```sh
cd MyBrowser
./my-browser
```

Ubuntu 24.04以降などで、`sandbox` と書かれたエラーが出て開かないときは、次を一度だけ実行してから開き直してください。サイトをパソコンから隔離する仕組みを使えるようにするものです。

```sh
sudo chown root:root chrome-sandbox
sudo chmod 4755 chrome-sandbox
```

## 使い方

- **サイトを足す:** 上の欄にURLか検索する言葉を入れて「追加」を押します。枠のURLを書き換えてEnterを押すと、その枠のサイトが入れ替わります。⌂ で登録したページに戻ります。
- **動かす:** 枠の左上の ⠿ をつかみます。端や角を引くと大きさが変わります。ほかの枠に重なる所へ動かすと、その枠が縮むか、空いた場所へ移ります。途中でやめるときは Esc を押します。
- **そろえる:** 「並べ直す」の1列〜4列で、全部の枠をそろえます。「配置を戻す」で、ひとつ前の配置に戻ります。
- **アプリ:** 「＋ アプリを登録」でアプリを選ぶと、起動ボタンが付きます。「ブラウザ内に表示」を押して窓を選ぶと、その窓が枠に出ます。録画や保存はしません。表示する窓は、起動するたびに選び直します。
- **時計:** 「設定」で、針か数字かと、表示する世界の都市を選べます。
- **メモ:** 書くたびに自動で保存されます。「保存先」で、メモごとに、好きな場所のテキストファイルにも保存できます。
- **天気:** 地域を選ぶと、今日と明日の予報が出ます。
- **明るさ:** 右上の「暗くする」で切り替えます。ダーク表示に対応したサイトも一緒に暗くなります。メニューの「表示」で、パソコンの設定に合わせる形に戻せます。

配置、メモ、登録したアプリは、自分のパソコンの中だけに保存されます。新しい版に入れ替えても引き継がれます。

## 開発したい人へ

コードは自由に見て、変更して使ってください。直したところや新しい機能をこのリポジトリに入れたいときは、プルリクエストを送ってください。気づいた点や要望は[Issues](https://github.com/AkahaneNoriaki/my-browser/issues)へどうぞ。

[Node.js](https://nodejs.org/) 22以降を入れてから、次を実行すると開きます。

```sh
git clone https://github.com/AkahaneNoriaki/my-browser.git
cd my-browser
npm install
npm start
```

| コマンド | 内容 |
| --- | --- |
| `npm test` | 自動テスト |
| `npm run e2e` | アプリを実際に開いて、ひととおり操作する確認。画面に窓が開きます |
| `npm run app` | 今使っているパソコン用のアプリを `dist` に作る |
| `npm run zip` | 配布用のZIPを `dist` に作る |

[Electron](https://www.electronjs.org/)で作っています。

- `src/main/` アプリ本体。`store.js` が設定の保存、`web-tile.js` がサイトの枠、`apps.js` がアプリの登録と起動、`capture.js` がアプリの窓の表示、`memo-files.js` がメモのファイルへの保存、`weather.js` が天気予報の読み取り
- `src/ui/` 画面。`widgets.js` が時計やメモなどの部品、`clock.js` が都市の一覧と時差の計算、`arrange.js` が枠の位置と大きさの計算
- `test/`、`e2e/` 自動テストと、実際に操作する確認
- `build/` アプリとアイコンを作る道具

新しい部品は、`src/ui/widgets.js` に1つ書き足すと、追加ボタンも一緒に出ます。

`main` への変更とプルリクエストは、GitHubがMac、Windows、Linuxで確かめます。新しい版の公開のしかたは、`.github/workflows/check.yml` の先頭に書いてあります。

## ライセンス

[MITライセンス](LICENSE)です。作者名とライセンス文を残せば、誰でも自由に使い、変更し、配れます。

配布しているZIPには、ElectronとChromiumが含まれます。それぞれのライセンスは、ZIPの中の `LICENSE.electron.txt` と `LICENSES.chromium.html` にあります。

### 天気予報の出典

[気象庁ホームページ](https://www.jma.go.jp/bosai/forecast/)の予報を加工して表示しています。利用条件は[気象庁の利用規約](https://www.jma.go.jp/jma/kishou/info/coment.html)を見てください。予報のデータは正式な外部向けAPIではないため、予告なく形式が変わり、表示できなくなることがあります。
