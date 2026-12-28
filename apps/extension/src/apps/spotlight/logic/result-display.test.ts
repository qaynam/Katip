import { describe, expect, it } from "vitest"
import { FavoriteId } from "#modules/favorites"
import { SpaceId, SpaceName } from "#modules/space"
import { neutralTheme, swatchOf, themeOf } from "#modules/theme"
import { BookmarkId, TabId } from "#platform/browser"
import type { SpotlightResult } from "#protocol"
import { makeTranslator } from "#modules/i18n"
import {
  bangModeOf,
  bangModeOnChoosing,
  displayOf,
  isMatchedCandidate,
  listModeOnChoosing,
  searchTextIn,
} from "./result-display"

const NOW = 1_800_000_000_000
const DAY = 24 * 60 * 60 * 1000

const display = (result: SpotlightResult) => displayOf(result, NOW, makeTranslator("en"))

const openTab = (
  overrides: Partial<Extract<SpotlightResult, { _tag: "OpenTab" }>> = {},
): SpotlightResult => ({
  _tag: "OpenTab",
  tabId: TabId.make(1),
  title: "Design doc",
  url: "https://www.docs.example/design/",
  favIconUrl: null,
  spaceName: SpaceName.make("Work"),
  isFavorite: false,
  isInOtherWindow: false,
  ...overrides,
})

const pin = (
  overrides: Partial<Extract<SpotlightResult, { _tag: "Pin" }>> = {},
): SpotlightResult => ({
  _tag: "Pin",
  bookmarkId: BookmarkId.make("10"),
  title: "Mail",
  url: "https://mail.example/",
  spaceName: SpaceName.make("Work"),
  folderPath: [],
  isSplit: false,
  ...overrides,
})

describe("an open tab's display", () => {
  it("details the tab's Space and URL", () => {
    expect(display(openTab()).detail).toBe("Work · docs.example/design")
  })

  it("details a Favorite's tab as in the Favorites of its Space", () => {
    expect(display(openTab({ isFavorite: true })).detail).toBe(
      "Work › Favorites · docs.example/design",
    )
  })

  it("details a tab pinned in Chrome that isn't a Favorite's yet as in Favorites", () => {
    expect(display(openTab({ isFavorite: true, spaceName: null })).detail).toBe(
      "Favorites · docs.example/design",
    )
  })

  it("details a tab in no Space as such", () => {
    expect(display(openTab({ spaceName: null })).detail).toBe(
      "Not in a Space · docs.example/design",
    )
  })

  it("details a tab in another window as such", () => {
    expect(display(openTab({ isInOtherWindow: true })).detail).toBe(
      "Work · In another window · docs.example/design",
    )
  })

  it("is of the tab kind", () => {
    expect(display(openTab()).kindLabel).toBe("Tab")
  })
})

describe("a closed pin's display", () => {
  it("details the folders from the Space down, and the URL", () => {
    expect(display(pin({ folderPath: ["Contacts", "External"] })).detail).toBe(
      "Work › Contacts › External · mail.example",
    )
  })

  it("details a split view pin as a split view in place of the URL", () => {
    expect(display(pin({ isSplit: true })).detail).toBe("Work · Split View")
  })
})

describe("a closed Favorite's display", () => {
  it("details the Favorites of its Space, and the URL", () => {
    expect(
      display({
        _tag: "Favorite",
        favoriteId: FavoriteId.make("mail"),
        title: "Mail",
        url: "https://mail.example/inbox",
        spaceName: SpaceName.make("Work"),
      }).detail,
    ).toBe("Work › Favorites · mail.example/inbox")
  })
})

describe("a Space's display", () => {
  const space = (
    isActive: boolean,
    theme = themeOf([{ hue: 200, chroma: 0.5 }]),
  ): SpotlightResult => ({
    _tag: "Space",
    spaceId: SpaceId.make("work"),
    name: SpaceName.make("Work"),
    theme,
    isActive,
  })

  it("details the current Space as current", () => {
    expect(display(space(true)).detail).toBe("Current Space")
  })

  it("details another Space as one to switch to", () => {
    expect(display(space(false)).detail).toBe("Switch to this Space")
  })

  it("shows a swatch of the theme's main color as the icon", () => {
    expect(display(space(false)).icon).toStrictEqual({
      _tag: "Swatch",
      color: swatchOf({ hue: 200, chroma: 0.5 }),
    })
  })

  it("shows a gray swatch for a theme without color", () => {
    expect(display(space(false, neutralTheme)).icon).toStrictEqual({
      _tag: "Swatch",
      color: swatchOf({ hue: 0, chroma: 0 }),
    })
  })
})

describe("a bookmark's display", () => {
  it("takes the URL as the title of a bookmark without a name", () => {
    const shown = display({
      _tag: "Bookmark",
      bookmarkId: BookmarkId.make("20"),
      title: " ",
      url: "https://effect.website/",
    })

    expect(shown.title).toBe("effect.website")
  })
})

const webSearchResult: SpotlightResult = { _tag: "SearchWeb", query: "post" }

describe("a history page's display", () => {
  const history = (title: string, daysAgo: number): SpotlightResult => ({
    _tag: "History",
    title,
    url: "https://www.blog.example/posts/1/",
    lastVisitedAt: NOW - daysAgo * DAY,
  })

  it("details the URL and how long ago it was last visited", () => {
    expect(display(history("Post", 3)).detail).toBe("blog.example/posts/1 · 3 days ago")
  })

  it("details the URL with its escaped letters as the letters, telling the URL apart", () => {
    const shown = display({
      _tag: "History",
      title: "Amazon.co.jp : シアトル 豆",
      url: "https://www.amazon.co.jp/s?k=%E8%B1%86",
      lastVisitedAt: NOW - 3 * DAY,
    })

    expect(shown.detailParts).toStrictEqual([
      { text: "amazon.co.jp/s?k=豆", isAddress: true },
      { text: "3 days ago", isAddress: false },
    ])
  })

  it("marks what was typed in its title, as one found by it", () => {
    expect([
      display(history("Post", 3)).marksTitle,
      display(webSearchResult).marksTitle,
    ]).toStrictEqual([true, false])
  })

  it("shows a URL sent as the title of a page without a name as listed", () => {
    expect(
      display({
        _tag: "History",
        title: "https://www.amazon.co.jp/s?k=%E8%B1%86",
        url: "https://www.amazon.co.jp/s?k=%E8%B1%86",
        lastVisitedAt: NOW,
      }).title,
    ).toBe("amazon.co.jp/s?k=豆")
  })

  it("takes the URL as the title of a page without a name", () => {
    expect(display(history("", 1)).title).toBe("blog.example/posts/1")
  })

  it("is of the history kind", () => {
    expect(display(history("Post", 1)).kindLabel).toBe("History")
  })
})

describe("a command's display", () => {
  const command = (shortcut: string | null): SpotlightResult => ({
    _tag: "Action",
    action: { _tag: "CopyUrl" },
    title: "Copy URL",
    shortcut,
  })

  it("has the assigned keys", () => {
    expect(display(command("⇧⌘C")).shortcut).toBe("⇧⌘C")
  })

  it("has no keys when none are assigned", () => {
    expect(display(command(null)).shortcut).toBeNull()
  })

  it("shows an icon of what the command does and is of the command kind", () => {
    const shown = display(command(null))

    expect([shown.icon, shown.kindLabel]).toStrictEqual([
      { _tag: "Glyph", glyph: "link" },
      "Command",
    ])
  })

  it("shows each command with its own icon", () => {
    const glyphOf = (action: Extract<SpotlightResult, { _tag: "Action" }>["action"]) =>
      display({ _tag: "Action", action, title: "", shortcut: null }).icon

    expect([
      glyphOf({ _tag: "CloseTab" }),
      glyphOf({ _tag: "ToggleMute" }),
      glyphOf({ _tag: "OpenArchive" }),
      glyphOf({ _tag: "SearchHistory" }),
      glyphOf({ _tag: "OpenSettings" }),
    ]).toStrictEqual([
      { _tag: "Glyph", glyph: "close" },
      { _tag: "Glyph", glyph: "speaker" },
      { _tag: "Glyph", glyph: "archive" },
      { _tag: "Glyph", glyph: "clock" },
      { _tag: "Glyph", glyph: "settings" },
    ])
  })

  it("is the only kind of display that has keys", () => {
    expect(display(openTab()).shortcut).toBeNull()
  })
})

describe("a site command's display", () => {
  const siteCommand = (
    overrides: Partial<Extract<SpotlightResult, { _tag: "SiteCommand" }>> = {},
  ): SpotlightResult => ({
    _tag: "SiteCommand",
    title: "New Linear Issue",
    url: "https://linear.new",
    keyword: null,
    searches: false,
    iconPageUrl: "https://linear.app/",
    ...overrides,
  })

  it("shows the page it opens, the site's favicon and is of the command kind", () => {
    const shown = display(siteCommand())

    expect([shown.detail, shown.icon, shown.kindLabel]).toStrictEqual([
      "linear.new",
      {
        _tag: "Favicon",
        pageUrl: "https://linear.app/",
        favIconUrl: null,
        title: "New Linear Issue",
      },
      "Command",
    ])
  })

  it("shows the keyword and the site of a command that searches, rather than its URL", () => {
    const shown = display(
      siteCommand({
        title: "Search Linear",
        url: "https://linear.app/search?q=%s",
        keyword: "lin",
        searches: true,
      }),
    )

    expect(shown.detail).toBe("!lin · linear.app")
  })
})

describe("a site search's display", () => {
  const siteSearch = (query: string): SpotlightResult => ({
    _tag: "SiteSearch",
    siteName: "GitHub",
    trigger: "gh",
    query,
    url: "https://github.com/search?q=katip",
    iconPageUrl: "https://github.com/",
  })

  it("takes the query as the title and names the site it searches", () => {
    const shown = display(siteSearch("katip"))

    expect([shown.title, shown.detail, shown.kindLabel]).toStrictEqual([
      "katip",
      "Search GitHub",
      "Site Search",
    ])
  })

  it("takes the site's name as the title when only the bang was typed", () => {
    const shown = display(siteSearch(""))

    expect([shown.title, shown.detail]).toStrictEqual(["GitHub", "Open GitHub"])
  })
})

describe("a bang suggestion's display", () => {
  it("takes the site's name as the title and shows the bang", () => {
    const shown = display({
      _tag: "BangSuggestion",
      siteName: "GitHub",
      trigger: "gh",
      iconPageUrl: "https://github.com/",
    })

    expect([shown.title, shown.detail, shown.kindLabel]).toStrictEqual([
      "GitHub",
      "!gh",
      "Site Search",
    ])
  })
})

describe("the site a result puts Spotlight in", () => {
  const youtube = { trigger: "yt", siteName: "YouTube", iconPageUrl: "https://www.youtube.com/" }
  const siteSearch = (query: string): SpotlightResult => ({
    _tag: "SiteSearch",
    siteName: "YouTube",
    trigger: "yt",
    query,
    url: "https://www.youtube.com/",
    iconPageUrl: "https://www.youtube.com/",
  })

  it("is the site of a suggested bang", () => {
    expect(
      bangModeOf({
        _tag: "BangSuggestion",
        siteName: "YouTube",
        trigger: "yt",
        iconPageUrl: "https://www.youtube.com/",
      }),
    ).toStrictEqual(youtube)
  })

  it("is the site of a command that searches, named after the command", () => {
    expect(
      bangModeOf({
        _tag: "SiteCommand",
        title: "Search Linear",
        url: "https://linear.app/search?q=%s",
        keyword: "lin",
        searches: true,
        iconPageUrl: "https://linear.app/",
      }),
    ).toStrictEqual({
      trigger: "lin",
      siteName: "Search Linear",
      iconPageUrl: "https://linear.app/",
    })
  })

  it("is, with Tab, the site of a site search with nothing typed after its bang yet", () => {
    expect([bangModeOf(siteSearch("")), bangModeOf(siteSearch("lofi"))]).toStrictEqual([
      youtube,
      null,
    ])
  })

  it("is none, on choosing, for a site search, which opens the site even with nothing to search", () => {
    expect(bangModeOnChoosing(siteSearch(""))).toBeNull()
  })

  it("is none for a result that opens a page, a site command with a keyword included", () => {
    expect([
      bangModeOf({
        _tag: "SiteCommand",
        title: "Intranet",
        url: "https://intranet.example/",
        keyword: "in",
        searches: false,
        iconPageUrl: "https://intranet.example/",
      }),
      bangModeOf(openTab()),
    ]).toStrictEqual([null, null])
  })
})

describe("the modes choosing puts Spotlight in", () => {
  const commandOf = (action: Extract<SpotlightResult, { _tag: "Action" }>["action"]) =>
    ({ _tag: "Action", action, title: "", shortcut: null }) as const

  it("are history mode for Search History and split mode for Open in Split View, and none for anything else", () => {
    expect([
      listModeOnChoosing(commandOf({ _tag: "SearchHistory" })),
      listModeOnChoosing(commandOf({ _tag: "OpenInSplitView" })),
      listModeOnChoosing(commandOf({ _tag: "OpenSettings" })),
      listModeOnChoosing({
        _tag: "History",
        title: "",
        url: "https://a.example/",
        lastVisitedAt: 0,
      }),
    ]).toStrictEqual(["History", "Split", null, null])
  })
})

describe("history mode", () => {
  it("without the history permission, offers to turn history search on in the settings", () => {
    const shown = display({ _tag: "TurnOnHistorySearch" })

    expect([shown.title, shown.detail, shown.icon]).toStrictEqual([
      "Turn On History Search in Settings",
      "The Command Palette needs your permission to read your browsing history",
      { _tag: "Glyph", glyph: "settings" },
    ])
  })
})

describe("a file while the browser doesn't let Katip open file URLs", () => {
  it("offers to allow it in the extension settings", () => {
    const shown = display({ _tag: "AllowFileUrls" })

    expect([shown.title, shown.detail, shown.icon]).toStrictEqual([
      "Allow Access to File URLs in Extension Settings",
      "The Command Palette needs your permission to open files on this computer",
      { _tag: "Glyph", glyph: "settings" },
    ])
  })
})

describe("what Spotlight searches for", () => {
  it("is what is typed, or in a site's mode, its bang followed by what is typed", () => {
    expect([
      searchTextIn(null, "lofi"),
      searchTextIn({ trigger: "yt", siteName: "YouTube", iconPageUrl: "" }, "lofi"),
    ]).toStrictEqual(["lofi", "!yt lofi"])
  })
})

describe("opening a URL and searching the web", () => {
  it("opening a URL takes the URL as the title and is of the open kind", () => {
    const shown = display({ _tag: "OpenUrl", url: "https://example.com" })

    expect([shown.title, shown.kindLabel]).toStrictEqual(["https://example.com", "Open"])
  })

  it("opening a file shows the letters of its name, as the address bar does", () => {
    const shown = display({
      _tag: "OpenUrl",
      url: "file:///Users/me/%E8%B3%87%E6%96%99/a%20b.pdf",
    })

    expect(shown.title).toBe("file:///Users/me/資料/a%20b.pdf")
  })

  it("opening a URL says it opens in a new tab, in this tab while an address is edited, or on the right in split mode", () => {
    expect(
      (["NewTab", "CurrentTab", "SplitView"] as const).map(
        (target) =>
          displayOf(
            { _tag: "OpenUrl", url: "https://example.com" },
            NOW,
            makeTranslator("en"),
            target,
          ).detail,
      ),
    ).toStrictEqual(["Open in a new tab", "Open in this tab", "Open on the right"])
  })

  it("searching the web takes the query as the title and is of the web search kind", () => {
    const shown = display({ _tag: "SearchWeb", query: "katip" })

    expect([shown.title, shown.kindLabel]).toStrictEqual(["katip", "Web Search"])
  })

  it("don't count as results that matched the query", () => {
    expect(
      [
        { _tag: "OpenUrl", url: "https://example.com" } as const,
        { _tag: "SearchWeb", query: "katip" } as const,
        openTab(),
      ].map(isMatchedCandidate),
    ).toStrictEqual([false, false, true])
  })
})

describe("the display language", () => {
  it("is the language of the detail and the kind", () => {
    const shown = displayOf(openTab({ spaceName: null }), NOW, makeTranslator("ja"))

    expect([shown.detail, shown.kindLabel]).toStrictEqual([
      "Space に属さないタブ · docs.example/design",
      "タブ",
    ])
  })

  it("leaves the title from the background untranslated", () => {
    const shown = displayOf(openTab(), NOW, makeTranslator("ja"))

    expect(shown.title).toBe("Design doc")
  })
})
