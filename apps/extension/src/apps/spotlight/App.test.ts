import "@testing-library/svelte/vitest"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte"
import { tick } from "svelte"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { type Locale, makeTranslator } from "#modules/i18n"
import { MediaId } from "#modules/media"
import { SpaceName } from "#modules/space"
import type { SpotlightSize } from "#modules/spotlight"
import { themeOf } from "#modules/theme"
import { TabId } from "#platform/browser"
import type { SpotlightMode, SpotlightResult } from "#protocol"
import App from "./App.svelte"
import { spotlightAppearance } from "./logic/appearance"
import { currentSystemScheme } from "./state/system-scheme"
import { createFakeConnection, type FakeConnectionOptions } from "./testing/fake-connection"

// jsdom has no layout and doesn't implement scrollIntoView
beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn()
})

const tab = (id: number, title: string): SpotlightResult => ({
  _tag: "OpenTab",
  tabId: TabId.make(id),
  title,
  url: `https://example.com/${id}`,
  favIconUrl: null,
  spaceName: SpaceName.make("Work"),
  isFavorite: false,
  isInOtherWindow: false,
})

const webSearch = (query: string): SpotlightResult => ({ _tag: "SearchWeb", query })

const command = (title: string, shortcut: string | null): SpotlightResult => ({
  _tag: "Action",
  action: { _tag: "CopyUrl" },
  title,
  shortcut,
})

const DAY = 24 * 60 * 60 * 1000

const historyPage = (title: string, daysAgo: number): SpotlightResult => ({
  _tag: "History",
  title,
  url: "https://blog.example/posts/1",
  lastVisitedAt: Date.now() - daysAgo * DAY,
})

const commands = [command("Copy URL", "⇧⌘C"), command("Duplicate tab", null)]

const respondByMode = (query: string, mode: SpotlightMode) =>
  mode === "Actions" ? commands : query === "" ? threeTabs : [webSearch(query)]

const threeTabs = [tab(1, "Mail"), tab(2, "Calendar"), tab(3, "Docs")]

const renderSpotlight = (
  options: FakeConnectionOptions = {},
  locale: Locale = "en",
  size: SpotlightSize = "Normal",
  copyPicture: (picture: string) => Promise<boolean> = () => Promise.resolve(true),
) => {
  const connection = createFakeConnection(options)
  const close = vi.fn()
  const setCollapsed = vi.fn<(collapsed: boolean) => void>()
  const openSidePanel = vi.fn<() => void>()
  render(App, {
    props: {
      connection,
      faviconUrl: () => null,
      close,
      translator: makeTranslator(locale),
      size,
      setCollapsed,
      openSidePanel,
      copyPicture,
    },
  })
  return { connection, close, setCollapsed, openSidePanel, input: screen.getByRole("combobox") }
}

const optionNames = () => screen.getAllByRole("option").map((option) => option.textContent ?? "")

const selectedOption = () =>
  screen.getAllByRole("option").find((option) => option.getAttribute("aria-selected") === "true")

const type = (input: HTMLElement, value: string) => fireEvent.input(input, { target: { value } })

/** Lets the delivered responses be handled and the page render them. */
const settle = async () => {
  await new Promise((resolve) => setTimeout(resolve, 0))
  await tick()
}

describe("Spotlight's colors", () => {
  it("are the Space's from the first frame, before the first results arrive", () => {
    const theme = themeOf([{ hue: 20, chroma: 0.6 }])
    render(App, {
      props: {
        connection: createFakeConnection(),
        faviconUrl: () => null,
        close: vi.fn(),
        translator: makeTranslator("en"),
        size: "Normal",
        setCollapsed: vi.fn(),
        openSidePanel: vi.fn(),
        initialSpaceTheme: theme,
      },
    })

    const spotlight = document.querySelector<HTMLElement>(".spotlight")
    expect(spotlight?.style.getPropertyValue("--background")).toBe(
      spotlightAppearance(theme, currentSystemScheme()).background,
    )
  })
})

describe("a compact Spotlight", () => {
  it("shows the search field alone until something is typed, then opens out to the results", async () => {
    const { connection, setCollapsed, input } = renderSpotlight({}, "en", "Compact")
    await connection.answer("", threeTabs)
    await settle()
    const whileEmpty = [screen.queryAllByRole("option").length, setCollapsed.mock.lastCall]

    type(input, "Mail")
    await connection.answer("Mail", [tab(1, "Mail")])
    await settle()

    expect([
      whileEmpty,
      [screen.queryAllByRole("option").length, setCollapsed.mock.lastCall],
    ]).toStrictEqual([
      [0, [true]],
      [1, [false]],
    ])
  })

  it("opens out for the commands, asked for with Tab", async () => {
    const { connection, setCollapsed, input } = renderSpotlight({}, "en", "Compact")
    await connection.answer("", threeTabs)
    await settle()

    await fireEvent.keyDown(input, { key: "Tab" })

    expect(setCollapsed.mock.lastCall).toStrictEqual([false])
  })

  it("opens nothing on Enter while it shows the search field alone", async () => {
    const { connection, close, input } = renderSpotlight({}, "en", "Compact")
    await connection.answer("", threeTabs)
    await settle()

    await fireEvent.keyDown(input, { key: "ArrowDown" })
    await fireEvent.keyDown(input, { key: "Enter" })

    expect([connection.chosen, close.mock.calls.length]).toStrictEqual([[], 0])
  })

  it("never collapses at the normal size", async () => {
    const { connection, setCollapsed } = renderSpotlight()
    await connection.answer("", threeTabs)
    await settle()

    expect([screen.getAllByRole("option").length, setCollapsed.mock.calls]).toStrictEqual([3, []])
  })
})

describe("on opening", () => {
  it("searches with an empty query and shows loading until the response arrives", () => {
    const { connection } = renderSpotlight()

    expect(connection.searches).toStrictEqual([{ query: "", mode: "All" }])
    expect(screen.getByRole("status").textContent).toBe("Loading…")
  })

  it("lists the results once the response arrives, with the first one selected", async () => {
    const { connection } = renderSpotlight()

    await connection.answer("", threeTabs)

    await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(3))
    expect(selectedOption()?.textContent).toContain("Mail")
  })

  it("has the search field focused", () => {
    const { input } = renderSpotlight()

    expect(document.activeElement).toBe(input)
  })

  it("opened to edit an address, has it typed and selected so that typing replaces it, and searches for it", () => {
    const connection = createFakeConnection()
    render(App, {
      props: {
        connection,
        faviconUrl: () => null,
        close: vi.fn(),
        translator: makeTranslator("en"),
        size: "Normal",
        setCollapsed: vi.fn(),
        openSidePanel: vi.fn(),
        initialQuery: "https://a.example/page",
      },
    })
    const input = screen.getByRole<HTMLInputElement>("combobox")

    expect([
      input.value,
      input.value.slice(input.selectionStart ?? 0, input.selectionEnd ?? 0),
      connection.searches,
    ]).toStrictEqual([
      "https://a.example/page",
      "https://a.example/page",
      [{ query: "https://a.example/page", mode: "All" }],
    ])
  })
})

describe("typing", () => {
  it("searches with the query on every input", async () => {
    const { connection, input } = renderSpotlight({ respond: () => [] })

    await type(input, "k")
    await type(input, "ka")

    expect(connection.searches.map(({ query }) => query)).toStrictEqual(["", "k", "ka"])
  })

  it("keeps showing the latest input's results when an older input's response arrives later", async () => {
    const { connection, input } = renderSpotlight()
    await connection.answer("", [])
    await type(input, "m")
    await type(input, "ma")

    await connection.answer("ma", [tab(1, "Mail")])
    await connection.answer("m", [tab(1, "Mail"), tab(4, "Memo")])
    await settle()

    expect(optionNames()).toHaveLength(1)
    expect(optionNames()[0]).toContain("Mail")
  })

  it("says nothing matched when nothing does, and still lists the web search", async () => {
    const { input } = renderSpotlight({
      respond: (query) => (query === "" ? [] : [webSearch(query)]),
    })

    await type(input, "zzz")

    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("No matches"))
    expect(optionNames()).toHaveLength(1)
  })

  it("marks what was typed in the titles of what it found, though not in a web search's", async () => {
    const { input } = renderSpotlight({
      respond: (query) => (query === "" ? [] : [tab(1, "Mail"), webSearch(query)]),
    })

    await type(input, "ma")

    await waitFor(() =>
      expect(
        screen
          .getAllByRole("option")
          .map((option) => [...option.querySelectorAll("b")].map((b) => b.textContent)),
      ).toStrictEqual([["Ma"], []]),
    )
  })

  it("keeps marking what the results shown were found for until the next ones come", async () => {
    const { input, connection } = renderSpotlight()
    await connection.answer("", [])

    await type(input, "ma")
    await connection.answer("ma", [tab(1, "Mail")])
    await settle()
    await type(input, "mai")
    await settle()

    expect(
      screen
        .getAllByRole("option")
        .map((option) => [...option.querySelectorAll("b")].map((b) => b.textContent)),
    ).toStrictEqual([["Ma"]])
  })

  it("with an empty query and nothing to list, says there are no recent tabs", async () => {
    renderSpotlight({ respond: () => [] })

    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("No recent tabs"))
  })

  it("when the background can't be reached, says it couldn't connect", async () => {
    const { connection } = renderSpotlight()

    await connection.answer("", [], { unreachable: true })

    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toContain("Couldn’t connect to Katip"),
    )
  })
})

describe("choosing with the keyboard", () => {
  it("↓ selects the next result and ↑ the previous one", async () => {
    const { input } = renderSpotlight({ respond: () => threeTabs })
    await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(3))

    await fireEvent.keyDown(input, { key: "ArrowDown" })
    await fireEvent.keyDown(input, { key: "ArrowDown" })
    await fireEvent.keyDown(input, { key: "ArrowUp" })

    expect(selectedOption()?.textContent).toContain("Calendar")
  })

  it("Ctrl+N selects the next result and Ctrl+P the previous one", async () => {
    const { input } = renderSpotlight({ respond: () => threeTabs })
    await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(3))

    await fireEvent.keyDown(input, { key: "n", ctrlKey: true })
    await fireEvent.keyDown(input, { key: "n", ctrlKey: true })
    await fireEvent.keyDown(input, { key: "p", ctrlKey: true })

    expect(selectedOption()?.textContent).toContain("Calendar")
  })

  it("points the search field's aria-activedescendant at the selected result", async () => {
    const { input } = renderSpotlight({ respond: () => threeTabs })
    await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(3))

    await fireEvent.keyDown(input, { key: "ArrowDown" })

    expect(input.getAttribute("aria-activedescendant")).toBe(selectedOption()?.id)
  })

  it("Enter opens the selected result, and Spotlight closes once it opened", async () => {
    const { connection, close, input } = renderSpotlight({ respond: () => threeTabs })
    await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(3))
    await fireEvent.keyDown(input, { key: "ArrowDown" })

    await fireEvent.keyDown(input, { key: "Enter" })

    expect(connection.chosen).toStrictEqual([threeTabs[1]])
    await waitFor(() => expect(close).toHaveBeenCalled())
  })

  it("Enter typed before the answer to the latest input comes opens what that input finds", async () => {
    const { connection, input } = renderSpotlight()
    await connection.answer("", threeTabs)
    await settle()

    await type(input, "cal")
    await fireEvent.keyDown(input, { key: "Enter" })
    await connection.answer("cal", [tab(2, "Calendar")])
    await settle()

    expect(connection.chosen).toStrictEqual([tab(2, "Calendar")])
  })

  it("Enter opens nothing when the answer to the latest input never comes", async () => {
    const { connection, input } = renderSpotlight()
    await connection.answer("", threeTabs)
    await settle()

    await type(input, "cal")
    await fireEvent.keyDown(input, { key: "Enter" })
    await connection.answer("cal", [], { unreachable: true })
    await settle()

    expect(connection.chosen).toStrictEqual([])
  })

  it("when the result can't be opened, shows why and stays open", async () => {
    const { close, input } = renderSpotlight({
      respond: () => threeTabs,
      outcome: { _tag: "Failed", reason: "Couldn't open it" },
    })
    await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(3))

    await fireEvent.keyDown(input, { key: "Enter" })

    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("Couldn't open it"))
    expect(close).not.toHaveBeenCalled()
  })

  const kept = (picture: string | null) =>
    ({
      _tag: "ScreenshotKept",
      tabId: TabId.make(4),
      mediaId: MediaId.make("shot"),
      picture,
    }) as const

  it("copies a screenshot kept to the clipboard, tells whether it could, then closes", async () => {
    const copyPicture = vi.fn((_picture: string) => Promise.resolve(false))
    const { connection, close, input } = renderSpotlight(
      { respond: () => threeTabs, outcome: kept("data:image/png;base64,AA==") },
      "en",
      "Normal",
      copyPicture,
    )
    await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(3))

    await fireEvent.keyDown(input, { key: "Enter" })

    await waitFor(() => expect(close).toHaveBeenCalled())
    expect([copyPicture.mock.calls, connection.copiesTold]).toStrictEqual([
      [["data:image/png;base64,AA=="]],
      [{ tabId: 4, mediaId: "shot", copied: false }],
    ])
  })

  it("leaves the clipboard alone for a screenshot kept without a picture to copy", async () => {
    const copyPicture = vi.fn((_picture: string) => Promise.resolve(true))
    const { connection, close, input } = renderSpotlight(
      { respond: () => threeTabs, outcome: kept(null) },
      "en",
      "Normal",
      copyPicture,
    )
    await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(3))

    await fireEvent.keyDown(input, { key: "Enter" })

    await waitFor(() => expect(close).toHaveBeenCalled())
    expect([copyPicture.mock.calls, connection.copiesTold]).toStrictEqual([
      [],
      [{ tabId: 4, mediaId: "shot", copied: null }],
    ])
  })

  it("an Enter pressed while an input method is composing opens nothing", async () => {
    const { connection, input } = renderSpotlight({ respond: () => threeTabs })
    await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(3))

    await fireEvent.keyDown(input, { key: "Enter", isComposing: true })

    expect(connection.chosen).toStrictEqual([])
  })

  it("Escape closes Spotlight", async () => {
    const { close, input } = renderSpotlight({ respond: () => threeTabs })

    await fireEvent.keyDown(input, { key: "Escape" })

    expect(close).toHaveBeenCalled()
  })
})

describe("choosing with the mouse", () => {
  it("clicking a result opens it", async () => {
    const { connection } = renderSpotlight({ respond: () => threeTabs })
    await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(3))

    await fireEvent.click(screen.getAllByRole("option")[2] as HTMLElement)

    expect(connection.chosen).toStrictEqual([threeTabs[2]])
  })
})

describe("moving to another window", () => {
  it("closes Spotlight", async () => {
    const { close } = renderSpotlight({ respond: () => threeTabs })

    await fireEvent.blur(window)

    expect(close).toHaveBeenCalled()
  })
})

describe("command mode", () => {
  it("is entered with Tab on an empty query, and searches commands only", async () => {
    const { connection, input } = renderSpotlight({ respond: respondByMode })

    await fireEvent.keyDown(input, { key: "Tab" })

    expect(connection.searches.at(-1)).toStrictEqual({ query: "", mode: "Actions" })
    expect(input.getAttribute("placeholder")).toBe("Search commands")
    expect(document.activeElement).toBe(input)
  })

  it("searches commands only for what is typed", async () => {
    const { connection, input } = renderSpotlight({ respond: respondByMode })
    await fireEvent.keyDown(input, { key: "Tab" })

    await type(input, "copy")

    expect(connection.searches.at(-1)).toStrictEqual({ query: "copy", mode: "Actions" })
  })

  it("isn't entered with Tab while there is a query", async () => {
    const { connection, input } = renderSpotlight({ respond: respondByMode })
    await type(input, "katip")

    await fireEvent.keyDown(input, { key: "Tab" })

    expect(connection.searches.every(({ mode }) => mode === "All")).toBe(true)
  })

  it("isn't entered with Shift+Tab", async () => {
    const { connection, input } = renderSpotlight({ respond: respondByMode })

    await fireEvent.keyDown(input, { key: "Tab", shiftKey: true })

    expect(connection.searches.every(({ mode }) => mode === "All")).toBe(true)
  })

  it("goes back to the usual search with Backspace on an empty query", async () => {
    const { connection, input } = renderSpotlight({ respond: respondByMode })
    await fireEvent.keyDown(input, { key: "Tab" })

    await fireEvent.keyDown(input, { key: "Backspace" })

    expect(connection.searches.at(-1)).toStrictEqual({ query: "", mode: "All" })
    expect(input.getAttribute("placeholder")).toBe("Search or enter a URL")
  })

  it("goes back to the usual search with Escape, instead of closing", async () => {
    const { close, connection, input } = renderSpotlight({ respond: respondByMode })
    await fireEvent.keyDown(input, { key: "Tab" })

    await fireEvent.keyDown(input, { key: "Escape" })

    expect(close).not.toHaveBeenCalled()
    expect(connection.searches.at(-1)).toStrictEqual({ query: "", mode: "All" })
  })

  it("says no command matched when none does", async () => {
    const { input } = renderSpotlight({
      respond: (_, mode) => (mode === "Actions" ? [] : threeTabs),
    })
    await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(3))

    await fireEvent.keyDown(input, { key: "Tab" })

    await waitFor(() =>
      expect(screen.getByRole("status").textContent).toContain("No matching commands"),
    )
  })
})

describe("a command row", () => {
  it("shows the assigned keys, and none when no keys are assigned", async () => {
    renderSpotlight({ respond: () => commands })

    await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(2))

    const [copy, duplicate] = screen.getAllByRole("option")
    expect(copy?.querySelector("kbd")?.textContent).toBe("⇧⌘C")
    expect(duplicate?.querySelector("kbd")).toBeNull()
  })

  it("sends that the command was chosen on Enter", async () => {
    const { connection, input } = renderSpotlight({ respond: () => commands })
    await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(2))
    await fireEvent.keyDown(input, { key: "ArrowDown" })

    await fireEvent.keyDown(input, { key: "Enter" })

    expect(connection.chosen).toStrictEqual([commands[1]])
  })

  it("opens the side panel as Open Archive is chosen, for the background to show the archive in", async () => {
    const openArchive: SpotlightResult = {
      _tag: "Action",
      action: { _tag: "OpenArchive" },
      title: "Open Archive",
      shortcut: null,
    }
    const { connection, openSidePanel, input } = renderSpotlight({ respond: () => [openArchive] })
    await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(1))

    await fireEvent.keyDown(input, { key: "Enter" })

    expect([openSidePanel.mock.calls.length, connection.chosen]).toStrictEqual([1, [openArchive]])
  })

  it.each([
    ["opens the side panel for Open Downloads", "Open Downloads", { _tag: "OpenDownloads" }, 1],
    [
      "opens the side panel for Edit Space Theme, whose editor shows there",
      "Edit Space Theme",
      { _tag: "EditSpaceTheme" },
      1,
    ],
    [
      "opens the side panel for Toggle Sidebar while it is closed",
      "Toggle Sidebar",
      { _tag: "ToggleSidebar", isOpen: false },
      1,
    ],
    [
      "leaves an open side panel for the background to close on Toggle Sidebar",
      "Toggle Sidebar",
      { _tag: "ToggleSidebar", isOpen: true },
      0,
    ],
  ] as const)("%s", async (_, title, action, opened) => {
    const command: SpotlightResult = { _tag: "Action", action, title, shortcut: null }
    const { openSidePanel, input } = renderSpotlight({ respond: () => [command] })
    await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(1))

    await fireEvent.keyDown(input, { key: "Enter" })

    expect(openSidePanel.mock.calls.length).toBe(opened)
  })

  it("leaves the side panel as it is for a command that shows nothing there", async () => {
    const { openSidePanel, input } = renderSpotlight({ respond: () => commands })
    await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(2))

    await fireEvent.keyDown(input, { key: "Enter" })

    expect(openSidePanel).not.toHaveBeenCalled()
  })
})

describe("bangs", () => {
  const githubSuggestion: SpotlightResult = {
    _tag: "BangSuggestion",
    siteName: "GitHub",
    trigger: "gh",
    iconPageUrl: "https://github.com/",
  }
  const githubSearch: SpotlightResult = {
    _tag: "SiteSearch",
    siteName: "GitHub",
    trigger: "gh",
    query: "katip",
    url: "https://github.com/search?q=katip",
    iconPageUrl: "https://github.com/",
  }
  const searchLinear: SpotlightResult = {
    _tag: "SiteCommand",
    title: "Search Linear",
    url: "https://linear.app/search?q=%s",
    keyword: "lin",
    searches: true,
    iconPageUrl: "https://linear.app/",
  }
  const githubOwnSearch: SpotlightResult = {
    ...githubSearch,
    query: "",
    url: "https://github.com/",
  }
  const respondWithBangs = (query: string, mode: SpotlightMode) =>
    mode === "Actions"
      ? [searchLinear]
      : query === "!g"
        ? [githubSuggestion]
        : query === "!gh katip"
          ? [githubSearch, webSearch(query)]
          : query === "!gh" || query === "!gh "
            ? [githubOwnSearch, webSearch(query)]
            : []

  const field = () => screen.getByRole("combobox") as HTMLInputElement

  it("a suggestion chosen with Enter puts Spotlight in its site, before an empty field, opening nothing", async () => {
    const { connection, input } = renderSpotlight({ respond: respondWithBangs })
    await type(input, "!g")
    await settle()

    await fireEvent.keyDown(input, { key: "Enter" })

    expect([
      field().value,
      field().getAttribute("aria-label"),
      connection.searches.at(-1),
    ]).toStrictEqual(["", "GitHub: what to search for", { query: "!gh ", mode: "Site" }])
    expect(connection.chosen).toStrictEqual([])
  })

  it("a suggestion is entered with Tab too, which the hints say", async () => {
    const { input } = renderSpotlight({ respond: respondWithBangs })
    await type(input, "!g")
    await settle()
    expect(screen.getByText("Fill In")).toBeTruthy()

    await fireEvent.keyDown(input, { key: "Tab" })

    expect(field().getAttribute("aria-label")).toBe("GitHub: what to search for")
  })

  it("a whole trigger with nothing after it is entered with Tab", async () => {
    const { input } = renderSpotlight({ respond: respondWithBangs })
    await type(input, "!gh")
    await settle()

    await fireEvent.keyDown(input, { key: "Tab" })

    expect([field().value, field().getAttribute("aria-label")]).toStrictEqual([
      "",
      "GitHub: what to search for",
    ])
  })

  it("a whole trigger followed by a space is entered as it is typed", async () => {
    const { input } = renderSpotlight({ respond: respondWithBangs })

    await type(input, "!gh ")
    await settle()

    expect([field().value, field().getAttribute("aria-label")]).toStrictEqual([
      "",
      "GitHub: what to search for",
    ])
  })

  it("in a site, what is typed searches the site alone, which is all that is offered", async () => {
    const { connection, input } = renderSpotlight({ respond: respondWithBangs })
    await type(input, "!gh")
    await settle()
    await fireEvent.keyDown(input, { key: "Tab" })
    await settle()

    await type(input, "katip")
    await settle()

    expect([connection.searches.at(-1), optionNames().length]).toStrictEqual([
      { query: "!gh katip", mode: "Site" },
      1,
    ])
  })

  it("in a site, Enter typed before the answer comes searches the site for all that was typed", async () => {
    const { connection, input } = renderSpotlight()
    await connection.answer("", [])
    await type(input, "!gh ")
    await connection.answer("!gh ", [githubOwnSearch])
    await settle()

    await type(input, "katip")
    await fireEvent.keyDown(input, { key: "Enter" })
    await connection.answer("!gh katip", [githubSearch])
    await settle()

    expect(connection.chosen).toStrictEqual([githubSearch])
  })

  it("Backspace in the empty field leaves the site, giving back its bang to change", async () => {
    const { input } = renderSpotlight({ respond: respondWithBangs })
    await type(input, "!gh ")
    await settle()

    await fireEvent.keyDown(input, { key: "Backspace" })

    expect([field().value, field().getAttribute("aria-label")]).toStrictEqual([
      "!gh",
      "Search tabs, pinned tabs, Spaces, bookmarks, history, and commands",
    ])
  })

  it("Escape leaves the site rather than closing Spotlight", async () => {
    const { close, input } = renderSpotlight({ respond: respondWithBangs })
    await type(input, "!gh ")
    await settle()

    await fireEvent.keyDown(input, { key: "Escape" })

    expect([field().value, close.mock.calls.length]).toStrictEqual(["!gh", 0])
  })

  it("a ! takes down what was found for the text before it, without waiting for the answer", async () => {
    const { connection, input } = renderSpotlight()
    await connection.answer("", threeTabs)
    await settle()

    await type(input, "!")
    await settle()

    expect(screen.queryAllByRole("option")).toStrictEqual([])
  })

  it("Tab with nothing to fill in keeps the search field focused, and leaves it as typed", async () => {
    const { input } = renderSpotlight({ respond: respondWithBangs })
    await type(input, "!gh katip")
    await settle()

    const notCancelled = await fireEvent.keyDown(input, { key: "Tab" })

    expect([notCancelled, (input as HTMLInputElement).value]).toStrictEqual([false, "!gh katip"])
  })

  it("a site search is opened by the background on Enter", async () => {
    const { connection, input } = renderSpotlight({ respond: respondWithBangs })
    await type(input, "!gh katip")
    await settle()

    await fireEvent.keyDown(input, { key: "Enter" })

    expect(connection.chosen).toStrictEqual([githubSearch])
  })

  it("a site search with nothing typed after its bang opens the site on Enter", async () => {
    const { connection, input } = renderSpotlight({ respond: respondWithBangs })
    await type(input, "!gh")
    await settle()

    await fireEvent.keyDown(input, { key: "Enter" })

    expect(connection.chosen).toStrictEqual([githubOwnSearch])
  })

  it("a command that searches, chosen in command mode, puts Spotlight in its site", async () => {
    const { connection, input } = renderSpotlight({ respond: respondWithBangs })
    await fireEvent.keyDown(input, { key: "Tab" })
    await settle()

    await fireEvent.keyDown(input, { key: "Enter" })

    expect([field().getAttribute("aria-label"), connection.searches.at(-1)]).toStrictEqual([
      "Search Linear: what to search for",
      { query: "!lin ", mode: "Site" },
    ])
    expect(screen.queryByText("Commands")).toBeNull()
  })
})

describe("history mode", () => {
  const searchHistoryCommand: SpotlightResult = {
    _tag: "Action",
    action: { _tag: "SearchHistory" },
    title: "Search History",
    shortcut: null,
  }
  const respondWithHistory = (query: string, mode: SpotlightMode) =>
    mode !== "History"
      ? [searchHistoryCommand]
      : query === "zzz"
        ? []
        : [historyPage("Blog post", 3)]

  const field = () => screen.getByRole("combobox") as HTMLInputElement

  const enterHistoryMode = async (input: HTMLElement) => {
    await type(input, "history")
    await settle()
    await fireEvent.keyDown(input, { key: "Enter" })
    await settle()
  }

  it("is entered by choosing the Search History command, before an empty field, running nothing", async () => {
    const { connection, input } = renderSpotlight({ respond: respondWithHistory })

    await enterHistoryMode(input)

    expect([
      field().value,
      field().getAttribute("placeholder"),
      screen.getByText("History", { selector: ".mode-chip" }) !== null,
      connection.searches.at(-1),
      connection.chosen,
    ]).toStrictEqual(["", "Search history", true, { query: "", mode: "History" }, []])
  })

  it("is entered by clicking the command too", async () => {
    const { connection, input } = renderSpotlight({ respond: respondWithHistory })
    await type(input, "history")
    await settle()

    await fireEvent.click(screen.getByRole("option"))

    expect(connection.searches.at(-1)).toStrictEqual({ query: "", mode: "History" })
  })

  it("searches the history alone for what is typed, showing the pages without their kind", async () => {
    const { connection, input } = renderSpotlight({ respond: respondWithHistory })
    await enterHistoryMode(input)

    await type(input, "blog")
    await settle()

    const [row] = screen.getAllByRole("option")
    expect([
      connection.searches.at(-1),
      row?.textContent?.includes("Blog post"),
      row?.querySelector(".kind"),
    ]).toStrictEqual([{ query: "blog", mode: "History" }, true, null])
  })

  it("keeps the pages found up while a ! is typed, as it searches no site", async () => {
    const { connection, input } = renderSpotlight()
    await connection.answer("", [])
    await type(input, "history")
    await connection.answer("history", [searchHistoryCommand])
    await settle()
    await fireEvent.keyDown(input, { key: "Enter" })
    await connection.answer("", [historyPage("Blog post", 3)])
    await settle()

    await type(input, "!")
    await settle()

    expect([connection.searches.at(-1), optionNames().length]).toStrictEqual([
      { query: "!", mode: "History" },
      1,
    ])
  })

  it("says no history matched when none does", async () => {
    const { input } = renderSpotlight({ respond: respondWithHistory })
    await enterHistoryMode(input)

    await type(input, "zzz")

    await waitFor(() =>
      expect(screen.getByRole("status").textContent).toContain("No matching history"),
    )
  })

  it("goes back to the usual search with Backspace on an empty field", async () => {
    const { connection, input } = renderSpotlight({ respond: respondWithHistory })
    await enterHistoryMode(input)

    await fireEvent.keyDown(input, { key: "Backspace" })

    expect([
      connection.searches.at(-1),
      field().getAttribute("placeholder"),
      screen.queryByText("History", { selector: ".mode-chip" }),
    ]).toStrictEqual([{ query: "", mode: "All" }, "Search or enter a URL", null])
  })

  it("keeps history mode on Backspace while there is something to delete", async () => {
    const { input } = renderSpotlight({ respond: respondWithHistory })
    await enterHistoryMode(input)
    await type(input, "blog")

    const notCancelled = await fireEvent.keyDown(input, { key: "Backspace" })

    expect([notCancelled, field().getAttribute("placeholder")]).toStrictEqual([
      true,
      "Search history",
    ])
  })

  it("goes back to the usual search with Escape, instead of closing", async () => {
    const { close, connection, input } = renderSpotlight({ respond: respondWithHistory })
    await enterHistoryMode(input)

    await fireEvent.keyDown(input, { key: "Escape" })

    expect([close.mock.calls.length, connection.searches.at(-1)]).toStrictEqual([
      0,
      { query: "", mode: "All" },
    ])
  })

  it("opens the chosen page through the background", async () => {
    const { connection, close, input } = renderSpotlight({ respond: respondWithHistory })
    await enterHistoryMode(input)

    await fireEvent.keyDown(input, { key: "Enter" })

    expect(connection.chosen.map(({ _tag }) => _tag)).toStrictEqual(["History"])
    await waitFor(() => expect(close).toHaveBeenCalled())
  })

  it("without the history permission, offers to turn it on in the settings, which Enter opens", async () => {
    const { connection, input } = renderSpotlight({
      respond: (_, mode) =>
        mode === "History" ? [{ _tag: "TurnOnHistorySearch" }] : [searchHistoryCommand],
    })
    await enterHistoryMode(input)

    await fireEvent.keyDown(input, { key: "Enter" })

    expect([
      screen.getByRole("option").textContent?.includes("Turn On History Search in Settings"),
      connection.chosen,
    ]).toStrictEqual([true, [{ _tag: "TurnOnHistorySearch" }]])
  })
})

describe("split mode", () => {
  const openInSplitView: SpotlightResult = {
    _tag: "Action",
    action: { _tag: "OpenInSplitView" },
    title: "Open in Split View",
    shortcut: null,
  }
  const githubSuggestion: SpotlightResult = {
    _tag: "BangSuggestion",
    siteName: "GitHub",
    trigger: "gh",
    iconPageUrl: "https://github.com/",
  }
  const respondInSplit = (query: string, mode: SpotlightMode) =>
    mode === "Split"
      ? query === "!g"
        ? [githubSuggestion]
        : query === ""
          ? [tab(2, "Calendar")]
          : [webSearch(query)]
      : [openInSplitView]

  const field = () => screen.getByRole("combobox") as HTMLInputElement

  const enterSplitMode = async (input: HTMLElement) => {
    await type(input, "split")
    await settle()
    await fireEvent.keyDown(input, { key: "Enter" })
    await settle()
  }

  it("is entered by choosing Open in Split View, before an empty field, running nothing", async () => {
    const { connection, input } = renderSpotlight({ respond: respondInSplit })

    await enterSplitMode(input)

    expect([
      field().value,
      field().getAttribute("placeholder"),
      screen.getByText("Split View", { selector: ".mode-chip" }) !== null,
      connection.searches.at(-1),
      connection.chosen,
    ]).toStrictEqual([
      "",
      "Search or enter a URL to open on the right",
      true,
      { query: "", mode: "Split" },
      [],
    ])
  })

  it("lists the tabs that can go on the right before anything is typed, with their kind", async () => {
    const { input } = renderSpotlight({ respond: respondInSplit })

    await enterSplitMode(input)

    expect([
      optionNames().length,
      screen.getByRole("option").querySelector(".kind")?.textContent,
    ]).toStrictEqual([1, "Tab"])
  })

  it("opens what is chosen on the right of the tab", async () => {
    const { connection, close, input } = renderSpotlight({ respond: respondInSplit })
    await enterSplitMode(input)
    await type(input, "effect ts")
    await settle()

    await fireEvent.keyDown(input, { key: "Enter" })

    expect([connection.chosen, connection.targets]).toStrictEqual([
      [webSearch("effect ts")],
      ["SplitView"],
    ])
    await waitFor(() => expect(close).toHaveBeenCalled())
  })

  it("keeps opening on the right from a site a bang put it in", async () => {
    const { connection, input } = renderSpotlight({ respond: respondInSplit })
    await enterSplitMode(input)
    await type(input, "!g")
    await settle()

    await fireEvent.keyDown(input, { key: "Tab" })
    await settle()

    expect([
      screen.getByText("Split View", { selector: ".mode-chip" }) !== null,
      screen.getByText("GitHub", { selector: ".mode-chip" }) !== null,
      connection.searches.at(-1),
    ]).toStrictEqual([true, true, { query: "!gh ", mode: "Site" }])
  })

  it("goes back to the usual search with Escape, instead of closing", async () => {
    const { close, connection, input } = renderSpotlight({ respond: respondInSplit })
    await enterSplitMode(input)

    await fireEvent.keyDown(input, { key: "Escape" })

    expect([
      close.mock.calls.length,
      connection.searches.at(-1),
      screen.queryByText("Split View", { selector: ".mode-chip" }),
    ]).toStrictEqual([0, { query: "", mode: "All" }, null])
  })

  it("goes back to the usual search with Backspace on an empty field", async () => {
    const { connection, input } = renderSpotlight({ respond: respondInSplit })
    await enterSplitMode(input)

    await fireEvent.keyDown(input, { key: "Backspace" })

    expect([connection.searches.at(-1), field().getAttribute("placeholder")]).toStrictEqual([
      { query: "", mode: "All" },
      "Search or enter a URL",
    ])
  })
})

describe("where what is chosen opens", () => {
  it("is where Spotlight was opened to open it, outside split mode", async () => {
    const connection = createFakeConnection({ respond: () => threeTabs })
    render(App, {
      props: {
        connection,
        faviconUrl: () => null,
        close: vi.fn(),
        translator: makeTranslator("en"),
        size: "Normal",
        setCollapsed: vi.fn(),
        openSidePanel: vi.fn(),
        target: "CurrentTab",
      },
    })
    await settle()

    await fireEvent.keyDown(screen.getByRole("combobox"), { key: "Enter" })

    expect(connection.targets).toStrictEqual(["CurrentTab"])
  })

  it("is a new tab when Spotlight is opened with no say", async () => {
    const { connection, input } = renderSpotlight({ respond: () => threeTabs })
    await settle()

    await fireEvent.keyDown(input, { key: "Enter" })

    expect(connection.targets).toStrictEqual(["NewTab"])
  })
})

describe("a history row", () => {
  it("shows when the page was last visited", async () => {
    renderSpotlight({ respond: () => [historyPage("Blog post", 3)] })

    await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(1))

    expect(screen.getByRole("option").textContent).toContain("3 days ago")
  })
})

describe("the display language", () => {
  it("with Japanese chosen, writes the search field and the results in Japanese", async () => {
    const { input } = renderSpotlight({ respond: () => threeTabs }, "ja")

    await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(3))

    expect(input.getAttribute("placeholder")).toBe("検索するか URL を入力")
    expect(input.getAttribute("aria-label")).toBe(
      "タブ・ピン・Space・ブックマーク・履歴・コマンドを検索",
    )
    expect(screen.getAllByRole("option")[0]?.textContent).toContain("タブ")
  })

  it("translates the command mode's badge and placeholder too", async () => {
    const { input } = renderSpotlight({ respond: respondByMode }, "ja")

    await fireEvent.keyDown(input, { key: "Tab" })

    expect(input.getAttribute("placeholder")).toBe("コマンドを検索")
    expect(screen.getByText("コマンド", { selector: ".mode-chip" })).toBeTruthy()
  })

  it("translates history mode's badge and placeholder too", async () => {
    const { input } = renderSpotlight(
      {
        respond: (_, mode) =>
          mode === "History"
            ? []
            : [
                {
                  _tag: "Action",
                  action: { _tag: "SearchHistory" },
                  title: "履歴を検索",
                  shortcut: null,
                },
              ],
      },
      "ja",
    )
    await type(input, "rireki")
    await settle()

    await fireEvent.keyDown(input, { key: "Enter" })
    await settle()

    expect([
      input.getAttribute("placeholder"),
      screen.getByText("履歴", { selector: ".mode-chip" }) !== null,
    ]).toStrictEqual(["履歴を検索", true])
  })

  it("writes when a page was last visited in that language's wording", async () => {
    renderSpotlight({ respond: () => [historyPage("Blog post", 3)] }, "ja")

    await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(1))

    expect(screen.getByRole("option").textContent).toContain("3 日前")
  })

  it("says the background couldn't be reached in that language too", async () => {
    const { connection } = renderSpotlight({}, "ja")

    await connection.answer("", [], { unreachable: true })

    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toBe(
        "Katip に接続できませんでした。もう一度お試しください",
      ),
    )
  })
})

describe("editing an address", () => {
  const renderEditingAddress = (options: FakeConnectionOptions = {}) => {
    const connection = createFakeConnection(options)
    render(App, {
      props: {
        connection,
        faviconUrl: () => null,
        close: vi.fn(),
        translator: makeTranslator("en"),
        size: "Normal",
        setCollapsed: vi.fn(),
        openSidePanel: vi.fn(),
        initialQuery: "https://a.example/page",
        target: "CurrentTab",
      },
    })
    return { connection, input: screen.getByRole<HTMLInputElement>("combobox") }
  }

  const contactPage: SpotlightResult = {
    _tag: "History",
    title: "Contact",
    url: "http://localhost:2100/help/contact",
    lastVisitedAt: Date.now(),
  }

  const respondWithContactPage = (query: string) => (query.startsWith("l") ? [contactPage] : [])

  const claude: SpotlightResult = {
    _tag: "History",
    title: "Claude",
    url: "https://claude.ai/",
    lastVisitedAt: Date.now(),
  }

  const respondWithClaude = (query: string) => (query.startsWith("l") ? [contactPage, claude] : [])

  // As the browser fires it for a key typed at the end of the field
  const typeAtEnd = (input: HTMLElement, value: string) =>
    fireEvent.input(input, { target: { value }, inputType: "insertText" })

  const fieldOf = (input: HTMLInputElement) => ({
    text: input.value,
    selected: input.value.slice(input.selectionStart ?? 0, input.selectionEnd ?? 0),
  })

  it("fills in the rest of the top result's address after what's typed, selected", async () => {
    const { input } = renderEditingAddress({ respond: respondWithContactPage })

    await typeAtEnd(input, "localhost:2100/h")
    await settle()

    expect(fieldOf(input)).toStrictEqual({
      text: "localhost:2100/help/contact",
      selected: "elp/contact",
    })
  })

  it("fills in only the host while what's typed is part of it, as the browser's address bar does", async () => {
    const { input } = renderEditingAddress({ respond: respondWithContactPage })

    await typeAtEnd(input, "local")
    await settle()

    expect(fieldOf(input)).toStrictEqual({ text: "localhost:2100", selected: "host:2100" })
  })

  it("keeps it filled in as what's typed follows it, before the answer comes", async () => {
    const { connection, input } = renderEditingAddress()
    await typeAtEnd(input, "localhost:2100/h")
    await connection.answer("localhost:2100/h", [contactPage])
    await settle()

    await typeAtEnd(input, "localhost:2100/he")
    await tick()

    expect(fieldOf(input)).toStrictEqual({
      text: "localhost:2100/help/contact",
      selected: "lp/contact",
    })
  })

  it("doesn't fill it in again after what was filled in is deleted", async () => {
    const { input } = renderEditingAddress({ respond: respondWithContactPage })
    await typeAtEnd(input, "local")
    await settle()

    await fireEvent.input(input, { target: { value: "local" }, inputType: "deleteContentBackward" })
    await settle()

    expect(input.value).toBe("local")
  })

  it("searches for what's typed, and opens the top result with Enter", async () => {
    const { connection, input } = renderEditingAddress({ respond: respondWithContactPage })
    await typeAtEnd(input, "localhost:2100/h")
    await settle()

    await fireEvent.keyDown(window, { key: "Enter" })
    await settle()

    expect({
      searched: connection.searches.at(-1)?.query,
      chosen: connection.chosen,
    }).toStrictEqual({ searched: "localhost:2100/h", chosen: [contactPage] })
  })

  it("opens the first page of the site whose host it filled in with Enter, listed at the top", async () => {
    const { connection, input } = renderEditingAddress({ respond: respondWithContactPage })
    await typeAtEnd(input, "local")
    await settle()

    await fireEvent.keyDown(window, { key: "Enter" })
    await settle()

    expect({
      top: screen.getAllByRole("option")[0]?.textContent,
      chosen: connection.chosen,
    }).toStrictEqual({
      top: expect.stringContaining("Open in this tab"),
      chosen: [{ _tag: "OpenUrl", url: "http://localhost:2100/" }],
    })
  })

  it("shows the address of a result chosen with the arrow keys, the caret after it", async () => {
    const { input } = renderEditingAddress({ respond: respondWithClaude })
    await typeAtEnd(input, "localhost:2100/h")
    await settle()

    await fireEvent.keyDown(window, { key: "ArrowDown" })
    await tick()

    expect({ ...fieldOf(input), caret: input.selectionStart }).toStrictEqual({
      text: "https://claude.ai/",
      selected: "",
      caret: "https://claude.ai/".length,
    })
  })

  it("fills in the rest of the top result's address again, selected, once back on it", async () => {
    const { input } = renderEditingAddress({ respond: respondWithClaude })
    await typeAtEnd(input, "localhost:2100/h")
    await settle()

    await fireEvent.keyDown(window, { key: "ArrowDown" })
    await fireEvent.keyDown(window, { key: "ArrowUp" })
    await tick()

    expect(fieldOf(input)).toStrictEqual({
      text: "localhost:2100/help/contact",
      selected: "elp/contact",
    })
  })

  it("leaves the field as typed in Spotlight opened to search", async () => {
    const { input } = renderSpotlight({ respond: respondWithContactPage })

    await typeAtEnd(input, "local")
    await settle()

    expect((input as HTMLInputElement).value).toBe("local")
  })
})

describe("what's drawn behind the results", () => {
  it("is the page Spotlight was opened over, where it is behind the window", async () => {
    render(App, {
      props: {
        connection: createFakeConnection({
          respond: () => [],
          pictured: { tabId: TabId.make(1), image: "data:image/jpeg;base64,page" },
        }),
        faviconUrl: () => null,
        close: vi.fn(),
        translator: makeTranslator("en"),
        size: "Normal",
        setCollapsed: vi.fn(),
        openSidePanel: vi.fn(),
        pageRectOf: () => Promise.resolve({ left: -80, top: -40, width: 1400, height: 820 }),
      },
    })

    const page = await waitFor(() => {
      const image = document.querySelector<HTMLElement>(".backdrop img")
      if (image === null) throw new Error("No backdrop yet")
      return image
    })
    // jsdom puts the window at the screen's top left, with no title bar
    expect([page.getAttribute("src"), page.style.left, page.style.top]).toStrictEqual([
      "data:image/jpeg;base64,page",
      "-80px",
      "-40px",
    ])
  })

  it("is the Space's color alone while the page isn't pictured", async () => {
    renderSpotlight({ respond: () => [] })
    await settle()

    expect(document.querySelector(".backdrop")).toBeNull()
  })
})

describe("naming", () => {
  const renameTab: SpotlightResult = {
    _tag: "Action",
    action: { _tag: "RenameTab", name: "Design notes" },
    title: "Rename Tab",
    shortcut: null,
  }
  const createSpace: SpotlightResult = {
    _tag: "Action",
    action: { _tag: "CreateSpace", name: "" },
    title: "Create Space",
    shortcut: null,
  }
  const field = () => screen.getByRole("combobox") as HTMLInputElement

  const choose = async (input: HTMLElement, typed: string) => {
    await type(input, typed)
    await settle()
    await fireEvent.keyDown(input, { key: "Enter" })
    await settle()
  }

  it("asks for the tab's name as Rename Tab is chosen, starting from the name it has, running nothing yet", async () => {
    const { connection, input } = renderSpotlight({ respond: () => [renameTab] })

    await choose(input, "rename")

    expect([
      field().value,
      field().getAttribute("placeholder"),
      screen.getByText("Rename Tab", { selector: ".mode-chip" }) !== null,
      optionNames(),
      connection.chosen,
    ]).toStrictEqual([
      "Design notes",
      "Tab name, or nothing for the page’s title",
      true,
      [expect.stringContaining("Rename to “Design notes”")],
      [],
    ])
  })

  it("runs the command with the name typed, searching for none of it", async () => {
    const { connection, input } = renderSpotlight({ respond: () => [renameTab] })
    await choose(input, "rename")
    const searched = connection.searches.length

    await type(input, "Reading list")
    await settle()
    await fireEvent.keyDown(input, { key: "Enter" })
    await settle()

    expect([connection.searches.length - searched, connection.chosen]).toStrictEqual([
      0,
      [
        {
          _tag: "Action",
          action: { _tag: "RenameTab", name: "Reading list" },
          title: "Rename to “Reading list”",
          shortcut: null,
        },
      ],
    ])
  })

  it("creates a Space with the name typed", async () => {
    const { connection, input } = renderSpotlight({ respond: () => [createSpace] })
    await choose(input, "space")

    await type(input, "Work")
    await settle()
    await fireEvent.keyDown(input, { key: "Enter" })
    await settle()

    expect(
      connection.chosen.map((result) => result._tag === "Action" && result.action),
    ).toStrictEqual([{ _tag: "CreateSpace", name: "Work" }])
  })

  it("is left with Escape, or Backspace in the empty field, back to the usual search", async () => {
    const left = async (key: "Escape" | "Backspace") => {
      const { input } = renderSpotlight({ respond: () => [renameTab] })
      await choose(input, "rename")
      if (key === "Backspace") await type(input, "")
      await fireEvent.keyDown(input, { key })
      await settle()
      const shown = [field().value, screen.queryByText("Rename Tab", { selector: ".mode-chip" })]
      cleanup()
      return shown
    }

    expect([await left("Escape"), await left("Backspace")]).toStrictEqual([
      ["", null],
      ["", null],
    ])
  })
})
