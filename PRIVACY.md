# Privacy Policy

_Last updated: December 28, 2026_

Katip is a browser extension that organizes your tabs into Spaces in the side panel. This policy explains what data Katip handles and where it goes. In short: Katip has no server, collects nothing, and sends nothing to its developer or to anyone else.

## What Katip stores, and where

Everything Katip keeps stays in your browser:

- **Pinned tabs and folders** are saved as bookmarks in a "Katip" folder of your browser's bookmarks.
- **Spaces, their colors, folder icons, live folder settings, the archive of closed tabs, and which tab belongs to which Space** are saved in the extension's local storage (`chrome.storage.local` and `chrome.storage.session`).
- **The speaker chosen for each site**, by the speaker's name, is saved in the extension's local storage.
- **Settings** are saved in `chrome.storage.sync`.
- **Screenshots you keep in Media** are saved in the extension's IndexedDB, with what was read from the page as it was taken (its address, title and description, the text and links on the screen, the text you had selected, and where the page came from), the images you upload as backgrounds, and how each screenshot is edited. You can stop keeping the page's text and links with "Keep the page’s text" in Katip's settings. None of it is sent anywhere.
- **Background photos**, once loaded, are kept in the extension's cache (Cache Storage).

If you have turned on sync in your browser (for example Chrome Sync), your browser may sync your bookmarks and `chrome.storage.sync` to your other devices through your browser vendor's account. That is your browser's feature, governed by its own privacy policy; Katip itself sends nothing.

## Network requests

Katip makes network requests only to check for updates, for live folders, and to load the photos offered as backgrounds for screenshots.

**Update checks**: Katip installed from a release on GitHub asks `api.github.com` which release of Katip is the latest, the first time the side panel opens after your browser starts and whenever you press "Check for Updates" in Katip's settings. The request carries no data from Katip and no cookies; like any request, it lets GitHub see your IP address and your browser. You can turn the automatic check off in Katip's settings. Katip installed from the Chrome Web Store makes no such request, as the store updates it.

**Background photos**: when you open the Image tab of a screenshot's background in Media, Katip loads the photos offered there from `katip.qaynam.dev`, Katip's website, and loads a photo in full when you choose it. The requests carry no data from Katip and no cookies; like any request, they let Cloudflare, which serves the website, see your IP address and your browser. A photo is kept in your browser once loaded, so it is loaded only once.

**Live folders** make requests only after you create one and allow access to that site:

- **Gmail live folders** read the feed of your unread mail, in the inbox or a label, from `mail.google.com`, using the session you are already signed in with in your browser, along with the feed of the mail Gmail marks important. The icon shown for a sender is the one your browser already saved for the sender's site; no request is made for it.
- **GitHub live folders** read search results and your unread notifications from `github.com`, using the session you are already signed in with. If you enter a personal access token, search results are read from `api.github.com` instead. The avatar of each item's repository owner is loaded from `github.com`.
- If you choose to enter a **GitHub personal access token** for a live folder, it is stored in the extension's local storage on your device and is sent only to `api.github.com`, to read search results.

These requests go directly from your browser to Gmail or GitHub. What they return (for example email subjects and senders, or pull request titles) is shown in your side panel and kept in local storage so the folder can be displayed; it is never sent anywhere else.

## Optional permissions

- **History**: if you turn on history search in the Command Palette, Katip asks for permission to read your browsing history and searches it locally, on your device, when you type in the Command Palette.
- **Gmail and GitHub access**: asked for only when you create a live folder for that site.
- **Notifications**: if you turn on notifications about new items in live folders, Katip asks for permission to show notifications, and shows them through your system from what the live folders have already fetched. Showing them makes no network request.
- **Downloads**: the first time you click the Downloads button at the bottom of the sidebar, Katip asks for permission to read and open your downloads. It lists the recent ones in the sidebar and opens a file or shows it in its folder only when you click it. Your downloads are read and shown only on your device; this makes no network request.
- **Access to a site whose sound you send to another speaker**: asked for only when you choose a speaker for that site. Katip then runs a small script in the site's pages that points their audio and video at that speaker. The script reads nothing of the page and sends nothing anywhere.
- **Access to all sites**: asked for only when you turn on notices for tabs opened in the background. When a link opens a tab behind the page you're on, Katip shows a notice on that page, and clicking it switches to the tab. The notice reads nothing of the page and sends nothing outside Katip.
- **The microphone, for that site**: Chrome tells a site the names of your speakers only once the site may use the microphone, so Katip asks Chrome to ask you on the site's page. This permission belongs to the site, not to Katip. Katip uses it only to read the speakers' names and lets go of the microphone at once, without recording. The site may use the microphone too while the permission lasts; you can turn it off in the site's settings in your browser.

You can revoke these at any time from Katip's settings or from your browser's extension settings.

## Other features

- **Copying** a URL or Markdown link writes to your clipboard only when you ask for it.
- **Searching the web** from the Command Palette hands your query to your browser's default search engine, exactly as if you had typed it into the address bar.
- **Exporting** creates a file on your device. **Importing** (including from Arc) reads a file you choose, inside your browser; the file is never uploaded.

## What Katip does not do

- No analytics, tracking, telemetry or advertising.
- No account. Katip's website only serves the background photos; Katip sends it no data.
- No sale or transfer of any user data to anyone.
- No remotely hosted code: everything Katip runs is included in the extension package.

## Changes and contact

If this policy changes, the new version will be published at this address with a new date. Questions are welcome as an issue at [github.com/qaynam/Katip](https://github.com/qaynam/Katip/issues).

---

# プライバシーポリシー（日本語）

_最終更新: 2026 年 12 月 28 日_

Katip は、サイドパネルでタブを Space ごとに整理するブラウザの拡張機能です。Katip はサーバーを持たず、データを集めず、開発者を含む誰にも何も送りません。

## 保存するもの

Katip が保存するものは、すべてお使いのブラウザの中にあります。

- **ピンとフォルダ**: ブラウザのブックマークの「Katip」フォルダに保存します。
- **Space とその色、フォルダのアイコン、ライブフォルダの設定、閉じたタブのアーカイブ、タブと Space の対応**: 拡張機能のローカルストレージ（`chrome.storage.local`、`chrome.storage.session`）に保存します。
- **サイトごとに選んだスピーカー**: スピーカーの名前を、拡張機能のローカルストレージに保存します。
- **設定**: `chrome.storage.sync` に保存します。
- **メディアに残したスクリーンショット**: 撮ったときにページから読んだもの（アドレス、タイトル、説明、画面に見えていた文字とリンク、選んでいた文字、ページの出どころ）、背景にアップロードした画像、スクリーンショットごとの編集と一緒に、拡張機能の IndexedDB に保存します。ページの文字とリンクは、Katip の設定の「ページの文字も残す」で残さないようにできます。どれもほかへは送りません。
- **背景の写真**: 一度読み込んだ写真を、拡張機能のキャッシュ（Cache Storage）に保存します。

ブラウザの同期（Chrome Sync など）を有効にしている場合、ブラウザがブックマークと `chrome.storage.sync` をほかの端末へ同期することがあります。これはブラウザの機能で、ブラウザ提供元のプライバシーポリシーに従います。Katip 自身は何も送りません。

## 通信

Katip が通信するのは、アップデートの確認とライブフォルダ、スクリーンショットの背景の写真を読み込むときだけです。

**アップデートの確認**: GitHub のリリースから入れた Katip は、ブラウザを起動して初めてサイドパネルを開いたときと、Katip の設定で「アップデートを確認」を押したときに、Katip の最新のリリースを `api.github.com` に問い合わせます。この通信は Katip のデータも Cookie も含みません。ほかの通信と同じく、IP アドレスとブラウザの種類は GitHub に伝わります。自動の確認は Katip の設定で止められます。Chrome ウェブストアから入れた Katip はストアが更新するので、この問い合わせをしません。

**背景の写真**: メディアでスクリーンショットの背景の「画像」タブを開くと、そこに並べる写真を Katip のサイト `katip.qaynam.dev` から読み込みます。写真を選んだときは、その写真を大きいサイズでも読み込みます。この通信は Katip のデータも Cookie も含みません。ほかの通信と同じく、IP アドレスとブラウザの種類は、サイトを配信している Cloudflare に伝わります。読み込んだ写真はブラウザの中に残すので、同じ写真を読み込むのは一度だけです。

**ライブフォルダ** は、ライブフォルダを作り、そのサイトへのアクセスを許可した後に限り通信します。

- **Gmail のライブフォルダ**: ブラウザでログイン済みのセッションを使い、`mail.google.com` から受信トレイやラベルの未読メールのフィードと、Gmail が重要マークを付けたメールのフィードを読みます。差出人のアイコンには、ブラウザがそのサイトについてすでに保存しているものを使い、そのための通信はしません。
- **GitHub のライブフォルダ**: ログイン済みのセッションを使って、`github.com` から検索結果と未読の通知を読みます。アクセストークンを入力した場合、検索結果は代わりに `api.github.com` から読みます。各項目のリポジトリの持ち主のアバターは `github.com` から読み込みます。
- **GitHub のアクセストークン**: ライブフォルダに入力した場合は、端末の拡張機能のローカルストレージに保存し、検索結果を読むために `api.github.com` にだけ送ります。

通信はお使いのブラウザから Gmail や GitHub へ直接行います。取得した内容（メールの件名や差出人、プルリクエストのタイトルなど）は、サイドパネルに表示するために端末の中に保存するだけで、ほかへは送りません。

## 任意の権限

- **閲覧履歴**: コマンドパレットの履歴検索を有効にしたときにだけ許可を求め、入力した語で端末の中で検索します。
- **Gmail と GitHub へのアクセス**: そのサイトのライブフォルダを作るときにだけ許可を求めます。
- **通知**: ライブフォルダの新着の通知を有効にしたときにだけ許可を求め、ライブフォルダが取得済みの内容をシステムの通知で表示します。通知の表示のための通信はしません。
- **ダウンロード**: サイドバー下部のダウンロードのボタンを初めて押したときに、ダウンロードを読み取って開く許可を求めます。最近のダウンロードをサイドバーに一覧し、ファイルを開いたりフォルダで表示したりするのはクリックしたときだけです。ダウンロードの情報は端末の中で読んで表示するだけで、そのための通信はしません。
- **音を別のスピーカーで鳴らすサイトへのアクセス**: そのサイトのスピーカーを選ぶときにだけ許可を求めます。許可すると、Katip はそのサイトのページで小さなスクリプトを動かし、ページの音声や動画をそのスピーカーに向けます。このスクリプトはページの内容を読まず、どこにも何も送りません。
- **すべてのサイトへのアクセス**: 裏で開いたタブを知らせる設定をオンにしたときにだけ許可を求めます。リンクから今のページの裏にタブが開いたとき、Katip はそのページに知らせを出し、知らせをクリックするとそのタブに切り替えます。知らせはページの内容を読まず、Katip の外には何も送りません。
- **そのサイトのマイク**: Chrome は、マイクの使用を許可したサイトにだけスピーカーの名前を教えます。そのため Katip は、サイトのページで Chrome から許可を尋ねてもらいます。この許可は Katip ではなくサイトに与えられます。Katip はスピーカーの名前を読むためだけに使い、録音せずにすぐマイクを手放します。許可が続く間はサイトもマイクを使えるので、不要になったらブラウザのサイトの設定でオフにできます。

これらの許可は、Katip の設定画面やブラウザの拡張機能の設定から、いつでも取り消せます。

## その他の機能

- **URL や Markdown のリンクのコピー**: 操作したときにだけクリップボードに書き込みます。
- **コマンドパレットからの Web 検索**: アドレスバーに入力したときと同じく、ブラウザの既定の検索エンジンに検索語を渡します。
- **書き出し**: 端末にファイルを作ります。**読み込み**（Arc からの移行を含む）は、選んだファイルをブラウザの中で読み、アップロードはしません。

## しないこと

- 分析、トラッキング、テレメトリ、広告はありません。
- アカウントはありません。Katip のサイトは背景の写真を配るだけで、Katip はそこにデータを送りません。
- 利用者のデータを販売や譲渡しません。
- 外部からコードを読み込みません。Katip が実行するものは、すべて拡張機能のパッケージに含まれています。

## 変更とお問い合わせ

このポリシーを変更した場合は、このページに日付を更新して掲載します。ご質問は [github.com/qaynam/Katip](https://github.com/qaynam/Katip/issues) の Issue でお寄せください。
