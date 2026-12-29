# Changelog

What changed for people using Katip, version by version. Each version's section becomes the notes of its release on GitHub. Changes go under Unreleased as they land; a release renames it to the version and its date.

Each language opens with one sentence on what the version brings, then sorts the changes under New, Improved and Fixed, each under a short heading of its own.

Katip のアップデート内容をバージョンごとにまとめています。各バージョンの内容は、そのまま GitHub のリリースノートとして公開されます。開発中の変更は Unreleased に記載し、リリース時にバージョン番号と日付を確定します。

各言語の冒頭にそのバージョンの要約を 1 文で記載し、その下に変更内容を「新機能」「改善」「修正」に分類して、変更ごとに短い見出しを付けて説明します。

## 1.19.0 — 2026-12-29

## English

The Command Palette now takes screenshots that are kept and edited on the new Media page, runs most of the tab and Space commands from the sidebar's menus and many of the browser's, and lets you choose what opens on the right of a split view.

### 🚀 New

#### Screenshots from the Command Palette

Take Screenshot captures what's on the screen, copies it to the clipboard and shows a small version of it at the top of the page with a button to edit it on the new Media page, and Take Full-Page Screenshot scrolls down the whole page and saves all of it at once. In the Command Palette settings, copying to the clipboard and keeping the page's text can be turned off, and each screenshot can be set to open for editing right away. When opened from the sidebar rather than with its keyboard shortcut, the Command Palette takes screenshots only once Picture Every Page has been chosen in the tab switcher.

![Taking a screenshot of a page from the Command Palette](https://i.gyazo.com/141304728e754274269a7c56a9b05bdf.gif)

![The screenshot settings under Command Palette in Katip's settings](https://i.gyazo.com/3a3c852eefc467720bff60b7ceb222a8.png)

#### Keeping and editing screenshots on the Media page

Screenshots stay on the Media page until they're deleted, shown as large images in a grid with each site's icon and domain. The search field finds them by the text, the selected text and the links that were on the screen, forgiving a typo or two in longer words. A screenshot chosen in the grid can be placed on a gradient, a color, a photo or a picture of your own, put in a frame that looks like a Mac app or Safari, and given padding, rounded corners and a shadow before you copy or download it. The Media button at the bottom of the sidebar opens the page and shows how many screenshots haven't been seen yet.

![Screenshots on the Media page, with the search field](https://i.gyazo.com/fe44da044d1950631fd75449b3678861.png)

![Editing a screenshot on the Media page, then copying and downloading it](https://i.gyazo.com/f1be91dd629e84b8d255122ba2e4465a.gif)

#### Photos for screenshot backgrounds

The Image tab for a screenshot's background offers ten photos of mountains, forests, clouds seen from orbit and abstract shapes, next to the pictures you upload. They're loaded from Katip's website only when the tab is opened, and each one is kept in the browser after it's first loaded.

![A screenshot laid on one of the photos, in a frame like a Mac app](https://i.gyazo.com/4f49ec79f3deedaef01855238bcfe97f.png)

#### A link back to where a screenshot was taken

Open Where It Was Taken, at the top of the Media page, opens the page scrolled to where you were reading when the screenshot was taken. If the text there is no longer on the page, the page opens at the top.

![Open Where It Was Taken above a screenshot on the Media page](https://i.gyazo.com/bb25bbe6b46f0c276471b6b3a40d17f4.png)

#### The sidebar's tab and Space commands in the Command Palette

Adding a tab to Favorites, renaming or archiving it, closing the other tabs or those below it, going back to a pinned tab's URL or replacing it, and creating, renaming or editing the theme of a Space could only be done from the sidebar's menus. They are now also commands in the Command Palette, which asks for a name in its own field when one is needed.

![Tab and Space commands in the Command Palette](https://i.gyazo.com/599f3f2a6f463439ff9e8889a8b9957e.png)

#### Reloading, zooming and other browser commands in the Command Palette

The Command Palette now also reloads the tab, with or without the cache, zooms the page in and out a step at a time as the browser's own buttons do, moves the tab to a new window, shows the page's source, and unloads the window's other tabs from memory.

![Zoom In, Zoom Out and Reset Zoom in the Command Palette](https://i.gyazo.com/a74c4add0184dafed847e948a0887864.png)

#### Swapping the sides of a split view from the Command Palette

Reverse Split Tabs, which swaps the two tabs of a split view, was only in the sidebar's menu for the split view. It is now also in the Command Palette while a split view is shown.

![Reverse Split Tabs in the Command Palette over a split view](https://i.gyazo.com/7cafda97f555edc9f985cbc9dd53d6e9.png)

### ✨ Improved

#### Choosing what opens on the right of a split view in the Command Palette

Split with New Tab opened a new tab page on the right, which put the focus in the browser's address bar, so the page to open had to be typed there. The command is now Open in Split View: the Command Palette stays open, and the address, web search, open tab, bookmark or page from the history you choose in it opens on the right of the current tab.

![Choosing the page to open on the right with Open in Split View](https://i.gyazo.com/2437cc379df55aa893876900dee0a520.png)

#### Wider matching of commands in the Command Palette

Commands were found only by the words in their names, so typing "unsplit" found nothing to separate a split view. The commands for split views, screenshots, zooming and more are now also found by the words people often use for them, such as "unsplit", "swap", "split screen" and "screen capture".

![Take Screenshot found by typing screen capture in the Command Palette](https://i.gyazo.com/bf2cca773b3744a3bd6ed3f63599a797.png)

#### Guidance for allowing file access in the Command Palette

Until "Allow access to file URLs", which is off at first, was turned on for Katip in the extension settings, choosing a file in the Command Palette only showed "Couldn't open it". Typing a file's path or URL in it now shows a suggestion that opens Katip's page in the extension settings, where that setting can be turned on, and choosing a file from the bookmarks or history shows that this access is needed.

### 🐛 Fixed

#### Files typed as paths in the Command Palette

A path such as /Users/me/notes.html and a file URL with spaces in its folder or file names were searched on the web instead of being opened. Both now open as files.

#### Time counted for archiving inactive tabs automatically

Restarting the browser or updating Katip started every tab's unused time over, so tabs were never archived when that happened more often than the chosen time, and a tab used for a long while was archived soon after it was left. The time is now counted from when each tab was last left, and kept through restarts and updates.

## 日本語

### 🚀 新機能

#### 画面キャプチャーする機能

新たに**スクリーンショットを撮る**が追加されました。

- 画面に見えている範囲をキャプチャーして、クリップボードにコピーします。
- キャプチャーした画像をそのまま新しいメディアの画面にて編集することができます。
- **ページ全体のスクリーンショットを撮る** はページを下まで自動でスクロールしながら撮影します、そして、そのまま保存します。
- 設定画面の**コマンドパレット**から、クリップボードの自動書き込みや、撮影した後に編集画面を自動で開く設定を変更することができます。

![コマンドパレットからページのスクリーンショットを撮るところ](https://i.gyazo.com/141304728e754274269a7c56a9b05bdf.gif)

![設定の「コマンドパレット」にあるスクリーンショットの設定](https://i.gyazo.com/3a3c852eefc467720bff60b7ceb222a8.png)

#### メディア画面が追加されました。

- 撮影したスクリーンショットは直接メディア画面に保存されます。
- メディア画面に保存されたキャプチャー画像はブラウザの中に残ります、外部に保存されることはありません。
- メディア画面からキャプチャー画像の編集や詳細の確認ができます。
- キャプチャーした画像にはメタ情報が含まれています、メディア画面の検索から、キーワード検索でキャプチャーした画像や画像内の情報を探すことができます。

![メディア画面に並んだスクリーンショットと検索欄](https://i.gyazo.com/fe44da044d1950631fd75449b3678861.png)

#### スクリーンショットの編集

- 撮影したスクリーンショット画像を編集することができます、背景をグラデーションや色、写真や自分のアップロードした画像に変更することができます。
- ソーシャルメディアの投稿やブランディング画像に使ってください。

![メディア画面でスクリーンショットを編集して、コピーとダウンロードをするところ](https://i.gyazo.com/f1be91dd629e84b8d255122ba2e4465a.gif)

![背景に写真を敷き、Mac のアプリのような枠を付けたスクリーンショット](https://i.gyazo.com/4f49ec79f3deedaef01855238bcfe97f.png)

#### コマンドパレットからほとんどの操作ができるようになりました。

- 今までは一部の機能しかコマンドパレットからできませんでしたが、これからはほとんどのブラウザ操作がコマンドパレットから行えるようになりました。
- Favorites への追加、タブの名前の変更やアーカイブ、他のタブや下のタブを閉じる操作、ピンした URL に戻す操作や置き換える操作、Space の作成・名前の変更・テーマの編集などなど(...etc)

![コマンドパレットのタブと Space のコマンド](https://i.gyazo.com/599f3f2a6f463439ff9e8889a8b9957e.png)

![コマンドパレットの拡大・縮小のコマンド](https://i.gyazo.com/a74c4add0184dafed847e948a0887864.png)

### ✨ 改善

#### コマンドパレットでの分割ビューの右側のページの選択

- 今までは「新しいタブと分割」は右側に新しいタブのページを開くため、ブラウザーのアドレスバーにフォーカスが移り、開くページをアドレスバーに入力する必要がありました。
- コマンドを「分割して開く」に変え、コマンドパレットを開いたまま、そこで選んだ URL・Web 検索・開いているタブ・ブックマーク・履歴を今のタブの右側に開けるようにしました。

![「分割して開く」で右側に開くページを選ぶところ](https://i.gyazo.com/2437cc379df55aa893876900dee0a520.png)

#### コマンドパレットでのコマンドの見つかりやすさの改善

- 今まではコマンドは名前に含まれる言葉でしか見つからず、「分割解消」や「unsplit」と入力しても「分割を解除」が見つかりませんでした。
- 分割ビューやスクリーンショット、拡大縮小などのコマンドが、「分割解消」「左右反転」「画面分割」「スクショ」など、よく使われる言い方でも見つかるようにしました。

![コマンドパレットに「screen capture」と入力して「スクリーンショットを撮る」が出たところ](https://i.gyazo.com/bf2cca773b3744a3bd6ed3f63599a797.png)

#### コマンドパレットでのファイルを開く許可の案内

- 今までは拡張機能の設定の「ファイルの URL へのアクセスを許可する」がオフになっていると、オンにするまではコマンドパレットでファイルを選んでも「開けませんでした」としか出ませんでした。ファイルのパスや URL を入力したときは、この設定をオンにできる Katip の拡張機能のページを開く候補を出し、ブックマークや履歴のファイルを選んだときは、この許可が必要なことを表示するようにしました。

### 🐛 修正

#### コマンドパレットに入力したファイルのパスの扱い

/Users/me/notes.html のようなパスや、フォルダ名・ファイル名に空白を含むファイルの URL を入力すると、ファイルとして開かれず、Web で検索されていました。どちらもファイルとして開くようにしました。

#### 使っていないタブを自動でアーカイブするまでの時間の数え方

ブラウザーの再起動や Katip の更新のたびにすべてのタブの使っていない時間が数え直しになり、設定した時間より短い間隔で再起動や更新をするとタブがアーカイブされなかったほか、長く使っていたタブは離れてすぐにアーカイブされていました。タブから最後に離れたときから数え、再起動や更新のあとも続けて数えるようにしました。

## 1.18.2 — 2026-12-11

## English

The tab switcher now shows the two tabs of a split view as one card, initially selects a tab outside the current split view, and no longer lists picture-in-picture windows as blank tabs.

### ✨ Improved

#### Split views shown as one card in the tab switcher

The tab switcher showed the two tabs of a split view as separate cards, with nothing to show they were split. They now appear side by side as one card, arranged left and right as in the window, and either side can still be selected and switched to on its own.

![The tab switcher over a split view, before and after](https://i.gyazo.com/d27374a2de67a3b38afff2340323548b.png)

### 🐛 Fixed

#### Initial selection when opening the tab switcher from a split view

When opened from a split view, the tab switcher initially selected the other tab of the same split view, so pressing Enter right away left the same pages on screen. It now initially selects the most recently used tab outside that split view, as it does when opened from any other tab.

#### Picture-in-picture windows excluded from the tab switcher and Command Palette

When a page such as a video call opened a picture-in-picture window, the tab switcher and the Command Palette listed that window as a blank `about:blank` tab. It is no longer listed.

## 日本語

タブスイッチャーで分割ビューの 2 つのタブを 1 枚のカードにまとめて表示し、最初に選ばれるタブを分割ビュー外のタブにしたほか、ピクチャー・イン・ピクチャーの小窓が空のタブとして一覧に出ないようにしました。

### ✨ 改善

#### タブスイッチャーでの分割ビューのまとめ表示

分割ビューの 2 つのタブが別々のカードとして表示され、分割されていることが分かりませんでしたが、ウィンドウと同じ左右の並びで 1 枚のカードにまとめて表示するようにしました。左右どちらのタブも、これまでどおり個別に選んで切り替えられます。

![タブスイッチャーで分割ビューを表示したときの変更前と変更後](https://i.gyazo.com/d27374a2de67a3b38afff2340323548b.png)

### 🐛 修正

#### 分割ビューから開いたタブスイッチャーで最初に選ばれるタブ

分割ビューを表示した状態でタブスイッチャーを開くと、同じ分割ビューのもう一方のタブが最初に選ばれていたため、そのまま Enter を押しても画面が変わりませんでした。ほかのタブから開いたときと同じように、分割ビューの外で最後に使ったタブが最初に選ばれるようにしました。

#### タブスイッチャーとコマンドパレットからのピクチャー・イン・ピクチャーの小窓の除外

ビデオ通話などのページがピクチャー・イン・ピクチャーの小窓を開くと、タブスイッチャーとコマンドパレットに、その小窓が `about:blank` という空のタブとして表示されていました。一覧に出ないようにしました。

## 1.18.1 — 2026-12-07

## English

A web search from the Command Palette now opens its new tab sooner, and the Command Palette works more like the browser's address bar, with web search right after the top result, matching text in bold, readable addresses, and completion up to the site name.

### ✨ Improved

#### Faster web search from the Command Palette

A web search in a new tab kept the Command Palette open until the search engine responded. The new tab now opens right away and loads the results; in a test with a search engine that responds in 150 ms, the time from pressing Enter to the tab appearing went from 201 ms to 46 ms (median), a reduction of over 70%.

#### Web search right after the top result

When what you typed matched a tab or page, web search came last in the Command Palette. It now comes right after the top result, as in the browser's address bar.

#### Matching text shown in bold in results

Results did not show where their titles and addresses matched what you typed. Titles now appear in regular weight with the matching parts in bold, and the matching parts of addresses stand out too.

#### Readable addresses with non-Latin characters

Addresses with Japanese or other non-Latin characters were displayed as codes such as `%E3%82%B3`. They now show the actual characters, as the browser's address bar does.

#### Address completion up to the site name

When editing the current tab's address in the Command Palette, typing the start of a site name filled in the whole address of the top result, such as `amazon.co.jp/ref=nav_logo`. It now fills in only the site name, such as `amazon.co.jp`, and Enter opens that site's home page, as in the browser's address bar.

### 🐛 Fixed

#### Label for typed addresses while editing the current tab's address

While editing the current tab's address, a typed address was labeled “Open in a new tab”, even though it opened in the current tab. It is now labeled “Open in this tab”.

## 日本語

コマンドパレットからの Web 検索で新しいタブがすぐに開くようにし、Web 検索の位置、一致した部分の太字表示、日本語などを含むアドレスの表示、アドレス編集時の補完をブラウザのアドレスバーに合わせました。

### ✨ 改善

#### コマンドパレットからの Web 検索の高速化

新しいタブで Web 検索すると、検索サイトが応答するまでコマンドパレットが閉じませんでした。新しいタブがすぐに開いて結果が読み込まれるようになり、検索サイトの応答に 150 ms かかるテストでは、Enter を押してから新しいタブが表示されるまでの時間が 201 ms から 46 ms（中央値）になり、7 割以上短くなりました。

#### Web 検索の表示位置の変更

入力した文字がタブやページに一致すると、Web 検索は一覧のいちばん下に表示されていました。ブラウザのアドレスバーと同じように、いちばん上の結果のすぐ下に表示するようにしました。

#### 結果の中の一致した部分の太字表示

結果のタイトルやアドレスのどこが入力に一致したのか、見ただけでは分かりませんでした。タイトルは通常の太さで表示して一致した部分だけを太字にし、アドレスでも一致した部分が目立つようにしました。

#### 日本語などを含むアドレスの文字表示

日本語などを含むアドレスが、`%E3%82%B3` のような記号の並びで表示されていました。ブラウザのアドレスバーと同じように、文字のまま表示するようにしました。

#### アドレス編集時の補完範囲の変更

コマンドパレットで現在のタブのアドレスを編集するとき、サイト名の途中まで入力すると、`amazon.co.jp/ref=nav_logo` のように一番上の結果のアドレスが最後まで補われていました。ブラウザのアドレスバーと同じように、`amazon.co.jp` のようにサイト名までを補い、Enter でそのサイトのトップページを開くようにしました。

### 🐛 修正

#### アドレス編集時の開き先の表示

現在のタブのアドレスを編集しているとき、入力したアドレスの行に「新しいタブで開く」と表示されていましたが、実際には現在のタブで開いていました。「このタブで開く」と表示するようにしました。

## 1.18.0 — 2026-12-05

## English

Katip's notices can now be swiped away, and pressing Enter right after opening the Command Palette opens the chosen result sooner.

### 🚀 New

#### Swipe to dismiss notices

Notices that Katip shows on a page, like the one after copying a URL, used to stay until they went away on their own a few seconds later. You can now dismiss one right away by dragging it with the mouse toward the edge it came in from.

### ✨ Improved

#### Shorter wait when pressing Enter right after opening the Command Palette

Typing quickly right after opening the Command Palette and pressing Enter could leave you waiting a moment before the chosen result opened. In a test with 10,000 bookmarks and 20,000 history pages, that wait went from about 100 ms to about 50 ms, roughly half.

### 🐛 Fixed

#### Notice layout on right-to-left websites

On websites written right to left, such as Arabic or Hebrew ones, notices like the one shown after copying a URL appeared mirrored, with the check mark and the share button on the wrong sides. They now follow the direction of Katip's language, as on any other website.

## 日本語

Katip の通知をスワイプで消せるようにし、コマンドパレットを開いてすぐに Enter を押したときの待ち時間を短くしました。

### 🚀 新機能

#### 通知をスワイプして消す機能

URL をコピーしたときなどにページに出る Katip の通知は、数秒たって自然に消えるまで待つしかありませんでした。通知を、出てきた画面の端の方へマウスでドラッグすると、すぐに消せるようになりました。

### ✨ 改善

#### コマンドパレットを開いた直後に Enter を押したときの待ち時間の短縮

コマンドパレットを開いた直後に素早く文字を打って Enter を押すと、選んだ結果が開くまでに少し待たされることがありました。ブックマーク 1 万件と履歴 2 万件のテストでは、この待ち時間が約 100 ms から約 50 ms になり、半分ほどに短くなりました。

### 🐛 修正

#### 右から左に書くサイトでの通知の向き

アラビア語やヘブライ語など右から左に書くサイトでは、URL をコピーしたときなどに出る通知が左右逆になり、チェックマークと共有ボタンの位置が入れ替わっていました。ほかのサイトと同じく、Katip の言語の向きで表示されるように直しました。

## 1.17.0 — 2026-12-02

## English

Searching as you type in the Command Palette is much faster, and to make that possible, regular search now looks through only the past week of browsing history.

### 🚀 New

#### Partial matches for history in regular search

Regular Command Palette search now finds pages in your browsing history by any part of their title or address. For example, typing "hub" finds pages on github.com.

### ✨ Improved

#### Much faster Command Palette search

With a long browsing history, search results could stay the same until you stopped typing. In a test with 60,000 history entries, search time per keystroke went from 130–155 ms to 3–10 ms, cutting the wait by more than 90%.

#### Regular search limited to the past week of history

To make search faster, regular Command Palette search now searches only pages you visited in the past week. To search your whole history, switch to Search History.

#### Faster full history search

In a test with 60,000 history entries, search time per keystroke in Search History went from 130–210 ms to 8–13 ms, cutting the wait by 90% or more.

## 日本語

コマンドパレットの検索を大幅に高速化し、それにあわせて通常の検索で探す閲覧履歴を直近 1 週間分にしました。

### 🚀 新機能

#### 通常の検索で閲覧履歴の部分一致に対応

通常の検索でも、閲覧履歴をタイトルやアドレスの一部から探せるようになりました。たとえば「hub」と入力すると、github.com のページが出てきます。

### ✨ 改善

#### コマンドパレットでの検索結果の大幅速度改善

閲覧履歴が多いと、入力し終わるまで検索結果が切り替わらないことがありました。履歴 6 万件で試したところ、1 文字ごとの検索時間が 130〜155 ms から 3〜10 ms になり、待ち時間が 9 割以上短くなりました。

#### 通常の検索で探す閲覧履歴を直近 1 週間分に変更

高速化のため、通常の検索では直近 1 週間に開いたページの履歴だけを探すようにしました。それより前の履歴を探すときは「履歴を検索」に切り替えてください。

#### 全履歴検索の高速化

「履歴を検索」で全履歴を探す場合も、履歴 6 万件で試したところ、1 文字ごとの検索時間が 130〜210 ms から 8〜13 ms になり、待ち時間が 9 割以上短くなりました。

## 1.16.1 — 2026-12-02

## English

The chosen tab in the tab switcher is easier to tell apart, and the note shown when no tab matches now appears in the middle.

### ✨ Improved

#### Clearer marking of the chosen tab in the tab switcher

The chosen tab looked much like the others. It now has a white border and label on a dark theme, and a black border and label on a light theme.

#### No-match note moved to the middle of the tab switcher

When no tab matched what you typed, the note saying so sat in a card at the top left, where it looked like a tab. It now shows as plain text in the middle.

## 日本語

タブスイッチャーで選んでいるタブを見分けやすくし、一致するタブがないときの表示を真ん中に移しました。

### ✨ 改善

#### タブスイッチャーで選んでいるタブの強調表示

選んでいるタブが、ほかのタブとほとんど見分けがつきませんでした。ダークテーマでは白、ライトテーマでは黒の枠とラベルで表示するようにしました。

#### 一致するタブがないときの表示位置の変更

入力した文字に合うタブがないときの案内が左上のカードの中に出ていて、タブと見間違えやすくなっていました。カードをなくし、真ん中に文字だけを出すようにしました。

## 1.16.0 — 2026-12-02

## English

The tab switcher can now be searched by typing, the sidebar tells you what each update brings, and the Command Palette shows the page you're on behind its results.

### 🚀 New

#### Search in the tab switcher

Typing while the tab switcher is open now narrows its tabs to those whose title or address contains what you type.

#### Update notice in the sidebar

After Katip updates, a card at the bottom of the sidebar now shows the new version and how many changes it brings, with a link to the notes.

#### Page shown behind the Command Palette

When opened with its shortcut, the Command Palette now shows the page you opened it over, blurred, behind its results.

### ✨ Improved

#### Same size for every tab in the tab switcher

With only a few tabs open, the tab switcher showed them larger than with many. They're now the same size however many there are.

#### Web search first when only near matches are found

When a tab or command was only a near match for what you typed, Enter opened it. Web search now comes first in that case, so Enter searches for what you typed.

#### Tab switcher added to the welcome tour

The shortcuts step of the welcome tour now lists the tab switcher, so you can give it a key there.

## 日本語

タブスイッチャーを文字で絞り込めるようにし、サイドバーでアップデートの内容を知らせ、コマンドパレットの後ろに元のページを表示するようにしました。

### 🚀 新機能

#### タブスイッチャーの絞り込み検索

タブスイッチャーを開いたまま文字を打つと、タイトルかアドレスにその文字を含むタブだけに絞り込めるようになりました。

#### サイドバーでのアップデートのお知らせ

Katip がアップデートされると、サイドバーの下に新しいバージョンと変更の数を示すカードが出て、そこからリリースノートを開けるようになりました。

#### コマンドパレットの後ろへの元のページの表示

ショートカットでコマンドパレットを開くと、開いたときのページがぼかされて結果の後ろに表示されるようになりました。

### ✨ 改善

#### タブスイッチャーのタブの大きさの統一

開いているタブが少ないと、タブスイッチャーのタブが大きく表示されていました。タブの数にかかわらず、同じ大きさで表示するようにしました。

#### 打ち間違いに近い候補しかないときの Web 検索の優先

入力した文字の打ち間違いに近いタブやコマンドしか見つからないときも、Enter でそれが開いていました。この場合は Web 検索を先頭にし、Enter で入力した文字を検索するようにしました。

#### ようこそツアーへのタブスイッチャーの追加

ようこそツアーのショートカットのステップにタブスイッチャーを加え、そこでキーを割り当てられるようにしました。

## 1.15.0 — 2026-12-01

## English

A new tab switcher lets you switch between recent tabs from previews of their pages, and editing the current tab's address in the Command Palette now fills in the rest of an address.

### 🚀 New

#### Tab switcher for recent tabs

You can now switch between your recent tabs by choosing from previews of their pages. Give it a key under Shortcuts in the settings.

#### Address completion while editing an address

When you edit the current tab's address in the Command Palette, the rest of a matching address is now filled in as you type, as in the browser's address bar.

## 日本語

最近使ったタブをページの画像から選んで切り替えるタブスイッチャーを追加し、コマンドパレットでアドレスを編集するときに続きを補うようにしました。

### 🚀 新機能

#### タブスイッチャーの追加

最近使ったタブを、ページの画像の一覧から選んで切り替えられるようになりました。キーは設定の「ショートカット」で割り当てます。

#### アドレス編集時の補完

「現在のタブのアドレスを編集」で文字を打つと、ブラウザのアドレスバーと同じように、合うアドレスの続きが補われるようになりました。

## 1.14.2 — 2026-11-27

## English

Pressing Space after switching tabs from the Command Palette no longer switches back to the previous tab.

### 🐛 Fixed

#### Space key switching back to the previous tab

After you clicked a tab in the sidebar and then switched to another tab from the Command Palette, pressing Space switched back to the tab you had clicked. Space no longer switches back.

## 日本語

コマンドパレットでタブを切り替えたあとに Space キーを押すと、前のタブに戻ってしまう問題を直しました。

### 🐛 修正

#### Space キーで前のタブに戻る問題の修正

サイドバーでタブをクリックしたあと、コマンドパレットで別のタブに切り替えてから Space キーを押すと、クリックしたタブに戻ってしまっていました。Space キーを押しても戻らないように直しました。

## 1.14.1 — 2026-11-27

## English

Command Palette search is much faster, the sidebar opens faster, and each page loads less code.

### ✨ Improved

#### Much faster Command Palette search

With history search on and a long history, results could take more than a second to appear after you stopped typing. With 5,000 pages of history, the time from the last keystroke to the results went from 1.14 seconds to 0.33 seconds, over 70% less.

#### Less code loaded by each page

The Command Palette, the sidebar, the settings and the welcome tour loaded code they didn't use as they opened. The Command Palette's code, for one, went from 543 KB to 242 KB, less than half.

#### Faster sidebar opening

The more tabs were open, the more work the sidebar did as it opened. With 250 tabs open, that work went from 278 ms to 128 ms, less than half.

## 日本語

コマンドパレットの検索を大幅に高速化し、サイドバーを開く処理を速くして、各画面で読み込むコードを減らしました。

### ✨ 改善

#### コマンドパレットの検索の大幅な高速化

履歴検索をオンにしていて履歴が多いと、入力を止めてから結果が出るまでに 1 秒以上かかることがありました。履歴 5,000 ページのテストでは、最後の文字を打ってから結果が出るまでが 1.14 秒から 0.33 秒になり、7 割以上短くなりました。

#### 各画面で読み込むコード量の削減

コマンドパレット、サイドバー、設定、ようこそツアーは、開くときに使わないコードまで読み込んでいました。たとえばコマンドパレットのコードは 543 KB から 242 KB になり、半分以下に減りました。

#### サイドバーを開く速度の改善

サイドバーは、タブが多いほど開くときの処理に時間がかかっていました。タブ 250 個のテストでは、この処理が 278 ms から 128 ms になり、半分以下に短くなりました。

## 1.14.0 — 2026-11-25

## English

Links can now be dragged from a page into the sidebar to open them there or keep them as pins, and the two sides of a split view can be swapped.

### 🚀 New

#### Dropping links into the sidebar

Drag a link from a page onto the temporary tabs to open it in a new tab where you drop it, or onto the pinned area or a folder to keep it as a pin named after the link's text.

#### Swapping the sides of a split view

Right-click a split view among the temporary tabs and choose “Reverse Tabs” to swap its left and right tabs.

## 日本語

ページのリンクをサイドバーにドラッグして開いたりピン留めしたりできるようにし、分割表示の左右を入れ替えられるようにしました。

### 🚀 新機能

#### サイドバーへのリンクのドラッグ

ページのリンクを一時タブの並びにドラッグすると、落とした位置に新しいタブで開けるようになりました。ピン留めの場所やフォルダに落とすと、開かずに、リンクの文字を名前にしたピンとして残せます。

#### 分割表示の左右の入れ替え

一時タブの中の分割表示を右クリックして「左右を入れ替え」を選ぶと、左右のタブを入れ替えられるようになりました。

## 1.13.0 — 2026-11-25

## English

Katip can now show a notice you can click when a link opens a tab in the background, and the notice after copying a URL can share the page.

### 🚀 New

#### Notices for tabs opened in the background

With “Tell of tabs opened in the background” turned on under Tabs in the settings, a link that opens a tab behind the page, as with ⌘-click, now shows a notice at the top right that switches to the tab when clicked. Turning it on asks for access to all sites, which the notice needs to show on any page.

### ✨ Improved

#### Share button in the copy notice

The notice after copying a tab's URL no longer repeats the URL under its title, and has a button that shares the page through the system's share menu.

## 日本語

リンクから裏でタブが開いたときに、クリックでそのタブに切り替えられる通知を出せるようにし、URL をコピーしたときの通知からページを共有できるようにしました。

### 🚀 新機能

#### 裏で開いたタブの通知

設定の「タブ」で「裏で開いたタブを知らせる」をオンにすると、⌘ クリックなどで今のページの裏にタブが開いたときにページの右上に通知が出て、クリックでそのタブに切り替えられるようになりました。どのページにも通知を出すため、オンにするときにすべてのサイトへのアクセスを求めます。

### ✨ 改善

#### コピーの通知への共有ボタンの追加

タブの URL をコピーしたときの通知にコピーした URL を出さないようにし、代わりにシステムの共有メニューでページを共有するボタンを付けました。

## 1.12.2 — 2026-11-25

## English

Export files now include the commands you added, so they come along when you move Katip.

### 🐛 Fixed

#### Added commands missing from export files

Commands you added in the settings were left out of export files, so moving to the Chrome Web Store version through an export lost them. Export files now include them, and importing one adds them after yours, skipping any you already have or whose keyword is taken.

## 日本語

設定で追加したコマンドが、エクスポートしたファイルに入るようにしました。

### 🐛 修正

#### 追加したコマンドがエクスポートされない問題の修正

設定で追加したコマンドがエクスポートしたファイルに入らず、エクスポートを使って Chrome ウェブストア版に移ると消えていました。ファイルに入るようにし、インポートすると、すでにあるものやキーワードが重なるものを除いて今のコマンドのあとに加わるようにしました。

## 1.12.1 — 2026-11-25

## English

A tab can now be split onto either side of another, and in Brave a web search from the Command Palette leaves the results page focused.

### ✨ Improved

#### Splitting on either side

Dragging a temporary tab over another split the two, with the dragged tab always on the right. It now goes on the side you move it toward, while dragging straight up or down still reorders.

### 🐛 Fixed

#### Address bar keeping focus after a search in Brave

In Brave, a web search from the Command Palette could leave the focus in the address bar, so the next keys went there instead of to the page. The results tab now comes to the front once the results start to show, with the page focused.

## 日本語

タブを左右どちらにも分割できるようにし、Brave でコマンドパレットから Web 検索したあとに結果のページへフォーカスが移るようにしました。

### ✨ 改善

#### 左右どちら側への分割

これまでは、一時タブを別のタブに重ねて分割すると、ドラッグしたタブは必ず右側に入っていました。横に動かした側に入るようにし、真上や真下に動かしたときはこれまでどおり並べ替えになります。

### 🐛 修正

#### Brave で検索後にアドレスバーにフォーカスが残る問題の修正

Brave では、コマンドパレットから Web 検索したあとにアドレスバーにフォーカスが残ることがあり、次に押したキーがページではなくアドレスバーに入っていました。結果が出始めてからタブを前に出し、ページにフォーカスが入るようにしました。

## 1.12.0 — 2026-11-20

## English

Each site can now play on a speaker of its own, other temporary tabs or those below can be closed in one go, and tabs playing sound and muted tabs are easier to tell apart.

### 🚀 New

#### A speaker for each site

Right-click a tab and choose “Sound Settings…” to play its site, or that tab only, on another speaker, such as YouTube on an external speaker while everything else stays on your Mac's. The first time, Chrome asks to let Katip access the site and to let the site use the microphone, which Chrome requires before telling a site your speakers' names; Katip only reads the names and records nothing.

#### Close Other Tabs and Close Tabs Below

Right-click a temporary tab, or a split view among them, to close the Space's other temporary tabs or those below it. A split view's two tabs count as one row.

### ✨ Improved

#### Clearer marking of tabs playing sound and muted tabs

The speaker on a tab playing sound is now larger and in the text color, and a muted tab shows its crossed-out speaker in a red chip, so you can spot muted tabs without telling a slash from sound waves.

## 日本語

サイトごとに鳴らすスピーカーを選べるようにし、ほかの一時タブや下のタブをまとめて閉じられるようにして、音が出ているタブとミュートしたタブを見分けやすくしました。

### 🚀 新機能

#### サイトごとのスピーカーの選択

タブを右クリックして「サウンド設定…」を選ぶと、YouTube だけ外部スピーカーで鳴らすように、そのサイトかそのタブだけを別のスピーカーで鳴らせるようになりました。初回はサイトへのアクセスとサイトでのマイクの使用を許可するよう Chrome が求めますが、これはスピーカーの名前を知るために必要な許可で、Katip は名前を読むだけで録音はしません。

#### 「他のタブを閉じる」と「下のタブを閉じる」の追加

一時タブか、一時タブの中の分割表示を右クリックすると、Space のほかの一時タブや、その下に並ぶ一時タブをまとめて閉じられるようになりました。分割表示の 2 つのタブは 1 行として扱います。

### ✨ 改善

#### 音が出ているタブとミュート中のタブの表示の変更

音が出ているタブのスピーカーを大きくして文字と同じ色にし、ミュートしたタブは斜線入りのスピーカーを赤い枠で囲むようにしました。音の波と斜線を見比べなくても、ミュートしたタブがすぐに分かります。

## 1.11.1 — 2026-11-19

## English

After a web search from the Command Palette, the keys you press now go to the results page.

### 🐛 Fixed

#### Address bar keeping focus after a search

A web search from the Command Palette opened a blank new tab first, where Chrome put the focus in the address bar, and it stayed there once the results came in. The results now open with the page focused, so the next keys you press scroll and act on the page.

## 日本語

コマンドパレットから Web 検索したあと、押したキーが結果のページに届くようにしました。

### 🐛 修正

#### 検索後にアドレスバーにフォーカスが残る問題の修正

コマンドパレットから Web 検索すると、いったん空の新しいタブが開いてアドレスバーにフォーカスが置かれ、結果が出たあともそのままになっていました。結果のページにフォーカスが入った状態で開き、次に押したキーでページをスクロールしたり操作したりできるようにしました。

## 1.11.0 — 2026-11-18

## English

The current tab's address can now be edited in the Command Palette just as in the address bar, live folder items open in a tab stand out, and the Command Palette no longer flashes as it opens.

### 🚀 New

#### Editing the current tab's address in the Command Palette

The new shortcut “Edit the current tab's address” opens the Command Palette with the tab's URL typed and selected, and what you choose opens in that tab, as with the address bar. Chrome doesn't allow extensions to use its default shortcuts, so assign keys such as ⌘L yourself in Chrome's shortcut settings.

### ✨ Improved

#### Clearer open items in live folders

In a live folder, an item without a tab now has a faded icon, as a closed pin does, so the items open in a tab stand out. The dot on an unread item takes on your Space's accent color.

#### No unread marks in GitHub search folders

GitHub search folders, such as review requests and your pull requests, no longer mark items unread, as what they list is there to be done rather than read. Gmail folders and GitHub notifications show what's unread as before.

### 🐛 Fixed

#### Flash as the Command Palette opens

On macOS, the Command Palette could show black for an instant as it opened, which stood out against a light theme. Its window now stays out of sight until its first frame is drawn.

## 日本語

コマンドパレットで今のタブのアドレスを編集できるようにし、ライブフォルダでタブで開いている項目を見分けやすくして、コマンドパレットを開くときのちらつきをなくしました。

### 🚀 新機能

#### コマンドパレットでのアドレスの編集

新しいショートカット「現在のタブのアドレスを編集」で、今のタブの URL が入った状態でコマンドパレットが開き、選んだものをアドレスバーと同じくそのタブで開けるようになりました。ブラウザが標準で使うキーは拡張機能に割り当てられないため、⌘L などは Chrome のショートカット設定で割り当ててください。

### ✨ 改善

#### ライブフォルダで開いている項目の強調

ライブフォルダで、タブを開いていない項目のアイコンを閉じたピンと同じように薄くし、タブで開いている項目が目立つようにしました。未読の項目の点は Space のアクセントカラーになりました。

#### GitHub の検索フォルダの未読表示の廃止

レビュー依頼や自分のプルリクエストなど、GitHub の検索フォルダでは、並ぶ項目が読むものではなく対応するものなので、未読の印を付けないようにしました。Gmail のフォルダと GitHub の通知は、これまでどおり未読を表示します。

### 🐛 修正

#### コマンドパレットを開くときのちらつきの修正

macOS では、コマンドパレットを開く瞬間に一瞬黒く表示されることがあり、ライトテーマでは目立っていました。最初の描画が終わるまで、ウィンドウを表示しないようにしました。

## 1.10.1 — 2026-11-17

## English

The Command Palette no longer flashes white or dark as it opens, and shows your Space's colors from its first frame.

### ✨ Improved

#### Command Palette drawn in your Space's colors from the start

While tabs and pins loaded, the Command Palette showed a brief white or dark screen. It now draws its first frame in your Space's theme, size and language, and shows “Loading” only when results take a while.

## 日本語

コマンドパレットを開いたときの白や黒のちらつきをなくし、最初から Space の色で表示するようにしました。

### ✨ 改善

#### コマンドパレットを開くときの白や黒の画面の解消

タブやピンを読み込む間、コマンドパレットに白や黒の画面が一瞬出ていました。最初から Space のテーマ、サイズ、言語で表示し、「読み込み中」は結果の表示に時間がかかるときだけ出すようにしました。

## 1.10.0 — 2026-11-17

## English

Each Space now has Favorites of its own, your downloads show in the sidebar, and Spotlight is renamed to the Command Palette.

### 🚀 New

#### Button that closes the sidebar

A button to the right of the search field at the top of the sidebar now closes the side panel.

#### Downloads in the sidebar

The button at the bottom left of the sidebar now shows your downloads, newest first, where you can search your last 200 by name or site, narrow them by kind, open a file, and pause, resume or cancel one still downloading. The first click asks for permission to access your downloads, and without it the button opens Chrome's downloads page.

#### Toggle Sidebar command in the Command Palette

The “Toggle Sidebar” command now opens the side panel, or closes it when it's open, and shows its shortcut beside it if one is set.

#### Open Downloads command in the Command Palette

The “Open Downloads” command now opens the side panel if it's closed and shows your downloads there.

### ✨ Improved

#### Favorites for each Space

Each Space now has Favorites of its own, so adding, moving or removing one changes only the Space you're in, and the Favorites you had stay in every existing Space. Exports, imports and imports from Arc keep each Space's Favorites.

#### GitHub notifications without a token

A GitHub notifications folder now reads them using your signed-in github.com session, instead of asking for a personal access token, and opening one marks it as read on GitHub. A folder you already have switches on its next refresh, asking for access to github.com if needed.

#### Unread items only in Gmail and GitHub notification folders

Gmail folders and GitHub notification folders now list only what you haven't read, and an item you open or mark as read disappears once its tab is closed. GitHub search folders keep their read items, as they list work to be done.

#### Feed mark on live folders in place of the red dot

A live folder's red dot looked like unread mail even when nothing was unread. Its icon now carries a small feed mark, and the unread count still shows on the right.

#### Larger folder icons

A folder with an icon now shows the icon itself, full size and in the text color, in place of a folder with a small icon inside, and tips it forward a little while open.

#### Spotlight renamed to Command Palette

Spotlight is now called the Command Palette everywhere in Katip. It works as before, and its settings stay as you set them.

#### Current site shown at the top of the sidebar

The search field at the top of the sidebar now shows the site of the tab you're viewing, such as github.com, in place of “Search”, and still opens the Command Palette when clicked.

#### Archive moved to the Space menu and the Command Palette

The Archive moves from the button at the bottom left, which now shows your downloads, to “Open Archive” in a Space's … menu and in the Command Palette.

#### Choice of how many items a live folder shows

A live folder now shows its first 10 items and ends with a row such as “3 more” that opens the rest on Gmail or GitHub. Right-click the folder to show 5, 10, 20 or all instead.

#### Slide when switching Spaces

Switching Spaces now slides the new Space in from the side its dot sits on in the bottom bar, pushing the old one out, unless your system is set to reduce motion.

#### Swiping that stops at the first and last Space

Swiping sideways no longer wraps from the last Space to the first. Past the first Space it shows your downloads, and past the last it shows a new Space to name.

#### Naming a new Space before it's created

The + at the bottom right now shows a new Space with its name ready to edit, and creates it only when you press Enter or “Create”. Esc or “Cancel” discards it without creating anything.

### 🐛 Fixed

#### Tabs opened from links moving into place

A tab opened from a link showed above the tab it came from and then moved down. It now shows right below it from the start, and a link opened from a pin shows at the top of the temporary tabs.

## 日本語

Favorites を Space ごとに持てるようにし、サイドバーでダウンロードを見られるようにして、Spotlight の名前をコマンドパレットに変えました。

### 🚀 新機能

#### サイドバーを閉じるボタンの追加

サイドバー上部の検索欄の右に、サイドパネルを閉じるボタンを付けました。

#### サイドバーでのダウンロードの表示

サイドバー左下のボタンでダウンロードを新しい順に表示し、直近 200 件を名前やサイトで探したり、種類で絞り込んだり、ファイルを開いたり、ダウンロード中のものを一時停止・再開・キャンセルしたりできるようになりました。最初のクリックでダウンロードへのアクセス許可を求め、許可しない場合は Chrome のダウンロードページを開きます。

#### コマンドパレットの「サイドバーを切り替え」コマンド

「サイドバーを切り替え」で、サイドパネルを開いたり閉じたりできるようになりました。ショートカットキーを割り当てていれば、コマンドの横に表示します。

#### コマンドパレットの「ダウンロードを開く」コマンド

「ダウンロードを開く」で、閉じていればサイドパネルを開いて、ダウンロードの一覧を表示できるようになりました。

### ✨ 改善

#### Space ごとの Favorites

Favorites を Space ごとに持つようにし、追加・並べ替え・削除は表示中の Space だけに反映されるようにしました。それまでの Favorites は今あるすべての Space に残り、エクスポートやインポート、Arc からの移行でも Space ごとの Favorites が保たれます。

#### トークンなしでの GitHub の通知の取得

GitHub の通知フォルダは、Personal access token の代わりに、ログイン中の github.com のセッションで通知を読むようにしました。フォルダから開いた通知は GitHub でも既読になり、作成済みのフォルダは次の更新で切り替わります。

#### Gmail と GitHub の通知フォルダでの未読だけの表示

Gmail のフォルダと GitHub の通知フォルダには未読の項目だけを並べ、開いたり既読にしたりした項目はタブを閉じると消えるようにしました。GitHub の検索フォルダは対応するものの一覧なので、既読の項目も残ります。

#### ライブフォルダの赤い点からフィードの印への変更

ライブフォルダのアイコンの赤い点は、未読がなくても未読があるように見えていました。小さなフィードの印に替え、未読の数はこれまでどおりフォルダの右に表示します。

#### フォルダのアイコンの大きな表示

アイコンを設定したフォルダは、フォルダの中に小さく描く代わりに、アイコンそのものを文字の色で大きく表示し、開いている間は少し傾けるようにしました。

#### Spotlight からコマンドパレットへの名前の変更

Spotlight の名前を、Katip 内のすべての表記でコマンドパレットに変えました。使い方は同じで、サイズや位置などの設定もそのまま残ります。

#### サイドバー上部への表示中のサイトの表示

サイドバー上部の検索欄に、「検索」の代わりに表示中のタブのサイト（github.com など）を出すようにしました。クリックすると、これまでどおりコマンドパレットが開きます。

#### アーカイブを開く場所の変更

左下のボタンがダウンロードの表示になったため、アーカイブは Space の「…」メニューとコマンドパレットの「アーカイブを開く」から開くようにしました。

#### ライブフォルダに表示する件数の選択

ライブフォルダは最初の 10 件を表示し、最後の「ほか 3 件」のような行から残りを Gmail や GitHub で開けるようにしました。フォルダを右クリックすると、5 件、10 件、20 件、すべてから選べます。

#### Space の切り替え時のスライド表示

Space を切り替えると、下のバーの点の位置に合わせて新しい Space が横から入り、前の Space を押し出すようにしました。システムで視差効果を減らす設定にしているときは、すぐに切り替わります。

#### 最初と最後の Space で止まるスワイプ

左右のスワイプで、最後の Space から最初の Space に戻らないようにしました。最初の Space より手前ではダウンロードを、最後の Space より先では名前を付ける新しい Space を表示します。

#### 新しい Space の名前を決めてからの作成

右下の「＋」で名前を入力できる新しい Space を表示し、Enter か「作成」を押したときに初めて作るようにしました。Esc か「キャンセル」で、何も作らずにやめられます。

### 🐛 修正

#### リンクから開いたタブがあとから移動する問題の修正

リンクから開いたタブが、元のタブの上にいったん表示されてから下へ移動していました。最初から元のタブのすぐ下に表示し、ピンから開いたリンクも最初から一時タブの一番上に表示するようにしました。

## 1.9.0 — 2026-11-16

## English

Gmail live folders can now track mail marked as important by Gmail, GitHub notifications can be listed in a live folder, and live folder items show who they're from.

### 🚀 New

#### GitHub notifications in a live folder

A GitHub live folder can now list the unread notifications in your GitHub inbox, read with a personal access token (classic) that it asks for once the folder is made. Exports exclude these folders.

#### Search History command in Spotlight

The “Search History” command now searches only your browsing history, tolerates typos, and lists the pages you visited most recently before you type. It needs history search turned on in the settings.

#### Notifications for new live folder items

With “Notify about new items in live folders” turned on under Tabs in the settings, Katip now shows a system notification when important mail arrives in a Gmail live folder or a new item in a GitHub one. Clicking it opens the item.

### ✨ Improved

#### Important mail as the default for new Gmail live folders

A new Gmail live folder now lists the unread mail Gmail marks important, and can list the Primary tab, the whole inbox or a label instead. Existing folders keep what they list.

#### Marker on important mail

In any Gmail live folder, mail marked as important by Gmail now carries a yellow marker, as in Gmail.

#### More frequent live folder refresh

Live folders now refresh every two minutes instead of five, 2.5 times as often. A Gmail folder also refreshes soon after you open a mail from it, so read mail disappears once you close its tab.

#### Sender icons on live folder items

Live folder items now show the icon of the sender's site, the sender's initial, or the avatar of the repository's owner, in place of the same Gmail or GitHub icon on every row.

#### Live folder items opening in place

Opening a mail or GitHub item from a live folder now turns its row into the tab, as opening a pin does, instead of adding it to the temporary tabs. Clicking the row again goes back to the tab.

### 🐛 Fixed

#### Live folders refreshed from a stale copy

Refreshing a live folder could load from a cached copy the browser had kept. It now always asks Gmail or GitHub again.

#### Delete Live Folder doing nothing

“Delete Live Folder” in a live folder's menu did nothing. It now removes the folder.

#### Single-color site icons fading into the theme

Site icons drawn in one color, such as GitHub's or ChatGPT's, faded into a Space theme of the same lightness. They now turn dark on a light theme and light on a dark one.

## 日本語

Gmail のライブフォルダで重要なメールを追えるようにし、GitHub の通知をライブフォルダに並べられるようにして、各項目に差出人が分かるアイコンを付けました。

### 🚀 新機能

#### ライブフォルダでの GitHub の通知の表示

GitHub のライブフォルダに、受信トレイの未読の通知を並べられるようになりました。読み取りに使う Personal access token (classic) はフォルダを作ったあとに求め、このフォルダはエクスポートには含まれません。

#### Spotlight の「履歴を検索」コマンド

「履歴を検索」で、閲覧履歴だけを打ち間違いも拾って検索でき、何も打たないときは最近開いたページを並べるようになりました。設定で履歴検索をオンにしておく必要があります。

#### ライブフォルダの新着の通知

設定の「タブ」で「ライブフォルダの新着を通知する」をオンにすると、Gmail のライブフォルダに重要なメールが届いたときや、GitHub のライブフォルダに新しい項目が来たときに、システムの通知で知らせるようになりました。通知をクリックすると、その項目を開きます。

### ✨ 改善

#### 新しい Gmail ライブフォルダでの重要なメールの表示

新しく作る Gmail のライブフォルダは、Gmail が重要と判断した未読メールを並べるようにし、メインタブ、受信トレイ全体、ラベルも選べるようにしました。作成済みのフォルダは、これまでの表示のままです。

#### 重要なメールの印の表示

Gmail のライブフォルダでも、Gmail が重要と判断したメールに Gmail と同じ黄色の印を付けるようにしました。

#### ライブフォルダの更新間隔の短縮

ライブフォルダの更新を 5 分ごとから 2 分ごとにし、2.5 倍の頻度にしました。Gmail のフォルダはメールを開いた少しあとにも更新するので、読んだメールはタブを閉じるとすぐに消えます。

#### ライブフォルダの項目への差出人のアイコンの表示

ライブフォルダの項目に、どれも同じ Gmail や GitHub のアイコンではなく、差出人のサイトのアイコンや頭文字、リポジトリの持ち主のアバターを表示するようにしました。

#### ライブフォルダの項目をその場で開く動作

ライブフォルダのメールや GitHub の項目を開くと、一時タブに加えるのではなく、ピンを開いたときと同じようにその行がタブになるようにしました。もう一度クリックすると、そのタブに戻ります。

### 🐛 修正

#### ライブフォルダが古い内容で更新される問題の修正

ライブフォルダを更新しても、ブラウザが保存していた古い内容が使われることがありました。毎回 Gmail や GitHub に問い合わせるようにしました。

#### 「ライブフォルダを削除」が効かない問題の修正

ライブフォルダのメニューで「ライブフォルダを削除」を選んでも、何も起きていませんでした。選ぶとフォルダが削除されるようにしました。

#### 単色のサイトアイコンがテーマに溶け込む問題の修正

GitHub や ChatGPT のように単色で描かれたアイコンが、同じ明るさの Space のテーマに溶け込んで見えなくなっていました。明るいテーマでは暗く、暗いテーマでは明るく表示するようにしました。

## 1.8.0 — 2026-11-12

## English

Spotlight now finds what you meant even with typos, lists commands first among equally good matches, and lets you set its position over the whole page in the settings.

### 🚀 New

#### Typo-tolerant search in Spotlight

Spotlight now finds what you meant even with a mistyped, missing, extra or swapped character in words of four characters or more, such as `chatgtp` for ChatGPT. Such results come after those that match as typed.

### ✨ Improved

#### Commands listed first among equal matches

Among results that match equally well, Spotlight now lists commands first, then open tabs, then pins, bookmarks and history, so a page you just visited no longer jumps ahead of a command with the same name.

#### Setting Spotlight's position over the whole page

“Set Position…” in the settings now dims the whole page and shows a grid, where Spotlight can be dragged or moved with the arrow keys and snaps to the center, the grid lines and the edges. “Done” or Enter saves it, and Esc leaves it as it was.

## 日本語

Spotlight で打ち間違いがあっても探せるようにし、同じくらい合う候補ではコマンドを先に並べ、表示位置を画面全体で設定できるようにしました。

### 🚀 新機能

#### Spotlight での打ち間違いに対応した検索

4 文字以上の単語なら、1 文字の打ち間違い、抜け、余分な文字、入れ替わりがあっても、`chatgtp` で ChatGPT が見つかるように、意図した候補を見つけられるようになりました。こうして見つかった結果は、入力どおりに一致した結果のあとに並びます。

### ✨ 改善

#### 同じくらい合う候補でのコマンドの優先

入力に同じくらい合う候補では、コマンド、開いているタブ、ピンとブックマーク、履歴の順に並べるようにしました。直前に開いたページが、同じ名前のコマンドより前に出ることがなくなります。

#### 画面全体での Spotlight の表示位置の設定

設定の「位置を設定…」で画面全体を暗くしてグリッドを出し、Spotlight をドラッグか矢印キーで動かすと、中央、グリッドの線、端に吸い付くようにしました。「完了」か Enter で保存し、Esc で元に戻せます。

## 1.7.0 — 2026-11-11

## English

Spotlight can now split a tab with a new one, suggests the bundled bangs again, and opens the result for your full text when Enter is pressed right after typing.

### 🚀 New

#### Split with New Tab command in Spotlight

“Split with New Tab” now shows a new tab beside the one you're on, and “Separate Split Tabs” turns a split view back into single tabs.

### ✨ Improved

#### Bundled bang suggestions restored

While you type a bang, Spotlight suggests the bundled bangs again, as before 1.6.1, with the commands in your list that have a keyword first.

#### Old results no longer shown when typing `!`

Typing `!` showed, for a moment, what Spotlight had found for the text before it. It no longer does.

### 🐛 Fixed

#### Enter pressed right after typing

Enter pressed right after typing could open results matching only the text before the last keystrokes, or do nothing in site search mode. It now opens the result matching your full text.

#### Enter in compact Spotlight switching to a hidden tab

In compact Spotlight, pressing Enter before typing anything switched to a recent tab that wasn't shown. It no longer does.

#### Speaker in the side panel not muting

Clicking the speaker on a tab playing sound didn't mute it. It now mutes the tab, and clicking again unmutes it.

## 日本語

Spotlight から新しいタブと並べて分割できるようにし、標準の bangs の候補を元に戻して、入力直後の Enter で入力全体に合う結果を開くようにしました。

### 🚀 新機能

#### Spotlight からの新しいタブとの分割

「新しいタブと分割」で、今のタブの横に新しいタブを並べて開けるようになりました。分割表示中は「分割を解除」で別々のタブに戻せます。

### ✨ 改善

#### 標準の bangs の候補の復活

bangs を入力している間、1.6.1 より前と同じく標準の bangs も候補に出すようにしました。キーワードを設定したコマンドが先に並びます。

#### `!` を入力したときのちらつきの解消

`!` を打つと、その前の文字で見つかった結果が一瞬表示されていました。表示されないようにしました。

### 🐛 修正

#### 入力直後の Enter の問題の修正

文字を打ってすぐに Enter を押すと、最後の文字が入る前の結果を開いたり、サイトの検索モードでは何も起きなかったりしました。入力全体に合う結果を開くようにしました。

#### コンパクト表示での Enter で見えないタブに切り替わる問題の修正

コンパクト表示で何も打たずに Enter を押すと、表示されていない直前のタブに切り替わっていました。切り替わらないようにしました。

#### サイドパネルのスピーカーでミュートできない問題の修正

音が出ているタブのスピーカーをクリックしても、ミュートできませんでした。クリックでミュートし、もう一度クリックで解除できるようにしました。

## 1.6.1 — 2026-11-10

## English

Choosing a bang in Spotlight now enters that site's search mode, and bang suggestions show only the commands in your list.

### ✨ Improved

#### Site search mode from bangs

Choosing a bang with Enter or Tab, or typing one in full followed by a space such as `!yt `, now puts Spotlight in that site's search mode, with its name before the field. Backspace in the empty field or Esc leaves it.

#### Bang suggestions limited to your commands

While typing a bang, Spotlight now suggests only the commands in your list. The bundled bangs still search when typed in full, such as `!w`.

## 日本語

Spotlight で bang を選ぶとそのサイトの検索モードに入るようにし、bang を入力している間の候補を登録したコマンドだけにしました。

### ✨ 改善

#### bangs からのサイト検索モードへの切り替え

bang を Enter か Tab で選ぶか、`!yt ` のように最後まで打ってスペースを押すと、検索欄の左にサイト名が出て、そのサイトを検索するモードに入るようにしました。空の入力欄で Backspace か Esc を押すと戻ります。

#### bang の候補の登録したコマンドへの絞り込み

bang を入力している間は、登録したコマンドだけを候補に出すようにしました。標準の bangs も、`!w` のように最後まで打てばそのまま検索できます。

## 1.6.0 — 2026-11-10

## English

A welcome tour now opens on install, and Spotlight comes in three sizes and opens where you choose.

### 🚀 New

#### Welcome tour

A welcome tour now opens when Katip is installed: it checks that Chrome gave Katip its suggested keyboard shortcuts and helps fix any that went elsewhere, then shows Favorites, themes, live folders, bangs and importing from Arc. It can be taken again from the settings.

#### Three sizes for Spotlight

Spotlight now comes in three sizes, picked in the settings: Compact shows the search field alone until you type, Normal is as before, and Large is wider.

#### Choosing where Spotlight opens

Where Spotlight opens can now be set in the settings, by dragging it over a picture of the browser window, where it snaps to the center and the edges.

### ✨ Improved

#### Spotlight without an inner frame

Spotlight now fills its window, without a margin and frame of its own inside it.

#### Space buttons always shown

The Space menu button and the button that clears temporary tabs are now always shown, not only when the pointer is over the side panel.

#### Message when GitHub limits update checks

When GitHub is limiting requests from your network, checking for updates in the settings now says so and when to try again, instead of saying GitHub couldn't be reached.

### 🐛 Fixed

#### Tabs sent to the wrong Space after closing a Favorite

Closing a Favorite soon after the browser restarted could send a tab opened later with the same page to the wrong Space. It no longer does.

## 日本語

インストール時にようこそツアーを開くようにし、Spotlight を 3 つのサイズから選んで、開く位置も決められるようにしました。

### 🚀 新機能

#### ようこそツアーの追加

インストール時にようこそツアーが開くようになりました。推奨のショートカットが Katip に割り当てられたかを確かめ、ほかの拡張機能に取られていれば直すのを手伝ったうえで、Favorites、テーマ、ライブフォルダ、bangs、Arc からの移行を紹介するツアーで、設定からいつでも開き直せます。

#### Spotlight の 3 つのサイズ

Spotlight のサイズを、設定でコンパクト、標準、大きめから選べるようになりました。コンパクトは文字を打つまで検索欄だけを表示し、大きめは横に広くなります。

#### Spotlight を開く位置の設定

設定で、ブラウザウィンドウの図の上に Spotlight をドラッグして、開く位置を決められるようになりました。中央と端に吸い付きます。

### ✨ 改善

#### Spotlight の内側の枠の削除

Spotlight のウィンドウの内側にあった余白と枠をなくし、ウィンドウいっぱいに表示するようにしました。

#### Space のボタンの常時表示

Space のメニューボタンと一時タブを閉じるボタンを、ポインタがサイドパネルの上にないときも表示するようにしました。

#### GitHub の制限中のアップデート確認のメッセージ

GitHub がネットワークからのリクエストを制限しているとき、設定のアップデート確認で「GitHub に接続できませんでした」ではなく、制限中であることと再試行できる時刻を表示するようにしました。

### 🐛 修正

#### Favorite を閉じたあとにタブが別の Space に入る問題の修正

ブラウザを再起動した直後に Favorite を閉じると、あとから同じページを開いたタブが意図しない Space に入ることがありました。そうならないように直しました。

## 1.5.0 — 2026-11-10

## English

Spotlight can now search sites directly with bangs, has commands for creating things on popular sites, and shows icons for its commands.

### 🚀 New

#### Bangs in Spotlight

Type `!` and a site's shortcut, as in `!gh katip`, to search that site directly, with suggestions as you type, such as for `!g`. The bangs are Kagi's, as Helium ships them, and can be turned off in the settings.

#### Quick-create commands

Spotlight now has commands for creating things on popular sites, such as a new Google Doc, Linear issue or GitHub repository. You can remove them, and add your own commands in the settings to open a page or search a site.

#### Adding commands from the list of bangs

When adding a command in the settings, you can now pick a site from the list of bangs to fill in its search URL.

### ✨ Improved

#### Icons for Spotlight's commands

Spotlight's commands now show icons.

## 日本語

Spotlight で bangs を使ってサイトを直接検索できるようにし、よく使うサービスで新しく作るためのコマンドを加えて、コマンドにアイコンを付けました。

### 🚀 新機能

#### Spotlight の bangs 検索

Spotlight で `!gh katip` のように `!` とサイトの略語を打つと、そのサイトを直接検索でき、`!g` のように途中まで打つと候補が出るようになりました。bangs は Helium が同梱している Kagi のもので、設定でオフにできます。

#### クイック作成コマンドの追加

Google ドキュメントや Linear の Issue、GitHub のリポジトリなど、よく使うサービスで新しく作るためのコマンドを Spotlight に加えました。不要なものは削除でき、ページを開くかサイトを検索する自分のコマンドを設定で追加できます。

#### bangs の一覧からのコマンドの追加

設定でコマンドを追加するとき、bangs の一覧からサイトを選んで検索の URL を入れられるようになりました。

### ✨ 改善

#### Spotlight のコマンドへのアイコン表示

Spotlight のコマンドにアイコンを表示するようにしました。

## 1.4.0 — 2026-11-06

## English

The theme picker now works like Arc's, with more vivid colors, and Spaces imported from Arc look closer to how Arc paints them.

### ✨ Improved

#### Arc-style theme picker

Colors are now most vivid at the center of the color field and pale toward white at its edges, as in Arc, and the most vivid ones paint the side panel more richly than before. Saved themes keep their colors, while their dots move to match.

#### Colors of Spaces imported from Arc

Spaces moved over from Arc at low intensity now come in closer to how Arc paints them.

## 日本語

テーマのカラーピッカーを Arc と同じ形にしてより鮮やかな色を選べるようにし、Arc から移した Space の色を Arc での見た目に近づけました。

### ✨ 改善

#### テーマのカラーピッカーの Arc 方式への変更

カラーフィールドの中央ほど鮮やかで外側ほど白に近い、Arc と同じ形のカラーピッカーにし、いちばん鮮やかな色ではサイドパネルが以前より濃く色づくようにしました。保存済みのテーマの色は変わらず、ピッカー上の点の位置だけが合わせて動きます。

#### Arc から移した Space の色の再現

Arc から移した、色の強さが低い Space を、Arc での見た目に近い色で表示するようにしました。

## 1.3.0 — 2026-11-06

## English

Katip now tells you when an update is out, the side panel keeps its scroll position, tabs are highlighted as soon as they're clicked, and themes have six textures.

### 🚀 New

#### Update notice in the side panel

When a newer version of Katip is out, a card at the bottom of the side panel now says so the first time it opens after the browser starts. It can be turned off in the settings.

#### Release date and update check in the settings

The settings now show when your version was released and can check for updates when you ask.

#### Six theme textures

Pressing the middle of the grain dial now switches between six textures: grain, speckle, film, lines, linen and paper.

### ✨ Improved

#### Scroll position kept for each window and Space

The side panel now opens where its list was last scrolled, in each window and Space, and switching back to a Space returns to its place too.

#### Tab highlighted as soon as it's clicked

A tab you click is now highlighted at once, without waiting for the browser to switch to it.

#### Folder opening and closing animation

Folders now open and close as soon as you click them, their contents sliding down and back up with the folder icon.

#### Color field usable to its edges

Theme colors can now be dragged out to the edges and corners of the color field, where the most vivid colors are.

## 日本語

アップデートを知らせるようにし、サイドパネルのスクロール位置を保持して、クリックしたタブをすぐに強調表示し、テーマのテクスチャを 6 種類から選べるようにしました。

### 🚀 新機能

#### サイドパネルでのアップデートのお知らせ

新しいバージョンが出ていると、ブラウザを起動して最初にサイドパネルを開いたときに、下にお知らせのカードを出すようになりました。設定でオフにできます。

#### 設定でのリリース日の表示とアップデートの確認

設定に使っているバージョンのリリース日を表示し、アップデートがあるかを確認できるようにしました。

#### 6 種類のテーマのテクスチャ

グレインのダイヤルの真ん中を押すと、グレイン、斑点、フィルム、線、リネン、紙の 6 種類のテクスチャを切り替えられるようになりました。

### ✨ 改善

#### ウィンドウと Space ごとのスクロール位置の保持

サイドパネルを開くと、ウィンドウと Space ごとに前回スクロールした位置で開くようにしました。別の Space から戻ったときも元の位置に戻ります。

#### クリックしたタブの即時の強調表示

クリックしたタブを、ブラウザの切り替えを待たずにすぐ強調表示するようにしました。

#### フォルダの開閉のアニメーション

フォルダをクリックするとすぐに開閉し、中身が上下にスライドしながら、フォルダのアイコンも一緒に開閉するようにしました。

#### カラーフィールドの端までの色の選択

テーマの色を、いちばん鮮やかな色があるカラーフィールドの端や角までドラッグできるようにしました。

## 1.2.0 — 2026-11-05

## English

Favorites now stay when their tab is closed, Katip keeps its data when an update is unzipped elsewhere, and release zips come with build provenance attestations.

### 🚀 New

#### Build provenance attestations for release zips

Each release zip now comes with a build provenance attestation, so `gh attestation verify` can check that it was built from this repository.

### ✨ Improved

#### Favorites kept when their tab is closed

Favorites now stay when their tab is closed, shown as dimmed tiles that reopen on click, and Spotlight finds them too.

#### Data kept when an update is unzipped elsewhere

Katip now keeps its data when an update is unzipped into a different folder from the previous version. Updating from 1.1.0 still starts afresh once.

## 日本語

タブを閉じても Favorites が残るようにし、アップデートを別のフォルダに展開してもデータを引き継いで、リリースの zip にビルドの証明を付けました。

### 🚀 新機能

#### リリースの zip へのビルドの証明の添付

リリースの zip に build provenance attestation を付け、`gh attestation verify` でこのリポジトリからビルドされたものかを確かめられるようになりました。

### ✨ 改善

#### タブを閉じたあとの Favorites の保持

タブを閉じても Favorites が残るようにしました。閉じたものは薄いタイルで表示され、クリックで開き直せて、Spotlight でも見つかります。

#### 別のフォルダに展開したときのデータの引き継ぎ

アップデートを前のバージョンと違うフォルダに展開しても、Katip のデータを引き継ぐようにしました。ただし 1.1.0 からのアップデートでは、一度だけ初期状態から始まります。

## 1.1.0 — 2026-11-04

## English

A theme's colors now move together, light themes look lighter, and a tab can be dragged to the side of the page to split it.

### 🚀 New

#### Dragging a tab to split it

Letting a tab go on the left or right of the page now splits it with the tab shown there.

### ✨ Improved

#### Theme colors that move together

Dragging a theme's primary color now turns its other colors with it, and dragging another color sets how far they spread. The presets include grays.

#### Lighter light themes

Light themes are now painted lighter, keeping each hue's own lightness, so creams and yellows no longer look gray.

#### Grain dial and intensity wave animations

The grain dial now shows the grain at its strength, and the intensity wave grows from a flat line.

## 日本語

テーマの色をまとめて動かせるようにし、ライトテーマを明るくして、タブを画面の端にドラッグして分割できるようにしました。

### 🚀 新機能

#### ドラッグでのタブの分割

タブを画面の左右の端にドラッグして離すと、表示中のタブと 2 つに分割できるようになりました。

### ✨ 改善

#### テーマの色の連動

テーマの主色を動かすとほかの色も一緒に回り、ほかの色を動かすと色の広がりが変わるようにしました。プリセットにはグレーも加えました。

#### ライトテーマの明るさの改善

ライトテーマを、色相ごとの明るさを保ったまま明るくし、クリーム色や黄色がくすんだ灰色に見えないようにしました。

#### グレインのダイヤルと強さの波の表示

グレインのダイヤルに強さに応じた粒が表示され、強さの波は平らな線から立ち上がるようにしました。

## 1.0.0 — 2026-11-03

## English

The first release of Katip brings vertical tabs and Spaces to Chrome's side panel, along with live folders, an archive of closed tabs, Spotlight and moving over from Arc.

### 🚀 New

#### Spaces and vertical tabs

Spaces in the side panel each have their own pinned tabs, folders and theme, and pins are saved as bookmarks.

#### Favorites and split views

The side panel has Favorites, split views, icons for folders and search within folders.

#### Live folders for Gmail and GitHub

Live folders list your Gmail messages and your GitHub pull requests and issues.

#### Archive of closed tabs

Closed tabs go to an archive, and tabs left unviewed are archived automatically.

#### Spotlight search

Spotlight searches your tabs, pins, history and the web.

#### Moving over from Arc, export and import

Your data can be moved over from Arc, and Katip's data can be exported and imported.

#### Keyboard shortcuts for common actions

Keyboard shortcuts include copying the current page's URL or Markdown link.

#### Four languages

Katip is available in English, Japanese, Spanish and Simplified Chinese.

## 日本語

Chrome のサイドパネルで縦型タブと Space を使える Katip の最初のリリースで、ライブフォルダ、閉じたタブのアーカイブ、Spotlight、Arc からの移行にも対応しています。

### 🚀 新機能

#### Space と縦型タブ

サイドパネルの Space ごとに、ピン留めしたタブ、フォルダ、テーマを持てます。ピンはブックマークとして保存されます。

#### Favorites と分割表示

Favorites、分割表示、フォルダのアイコン、フォルダ内の検索を使えます。

#### Gmail と GitHub のライブフォルダ

Gmail のメールや、GitHub のプルリクエストと Issue を一覧にするライブフォルダを使えます。

#### 閉じたタブのアーカイブ

閉じたタブはアーカイブに残り、しばらく見ていないタブは自動でアーカイブされます。

#### Spotlight での横断検索

Spotlight で、開いているタブ、ピン、履歴、Web をまとめて検索できます。

#### Arc からの移行とデータのエクスポート・インポート

Arc のデータを移せるほか、Katip のデータをエクスポート・インポートできます。

#### よく使う操作のキーボードショートカット

表示中のページの URL や Markdown リンクをコピーするものなど、キーボードショートカットを使えます。

#### 4 つの言語への対応

英語、日本語、スペイン語、簡体字中国語で使えます。
