import "@testing-library/svelte/vitest"
import { fireEvent, render, screen, waitFor } from "@testing-library/svelte"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { makeTranslator } from "#modules/i18n"
import { SplitViewId, TabId, WindowId } from "#platform/browser"
import type { SplitSide, SwitcherTab } from "#protocol"
import App from "./App.svelte"
import type { SwitcherPicture, SwitcherTabs, TabSwitcherConnection } from "./connection"
import { TAB_HEIGHT, TAB_WIDTH } from "./logic/grid-layout"
import type { ScreenRect } from "./logic/page-rect"

// jsdom has no layout, so the space the tabs fill is whatever a test gives it
let space = { width: 1200, height: 700 }

class FixedSizeObserver {
  constructor(private readonly report: ResizeObserverCallback) {}
  observe() {
    this.report(
      [{ contentRect: space } as unknown as ResizeObserverEntry],
      this as unknown as ResizeObserver,
    )
  }
  disconnect() {}
  unobserve() {}
}

beforeEach(() => {
  space = { width: 1200, height: 700 }
  vi.stubGlobal("ResizeObserver", FixedSizeObserver)
})

const tab = (
  id: number,
  title: string,
  preview: string | null = null,
  splitSide: SplitSide | null = null,
): SwitcherTab => ({
  tabId: TabId.make(id),
  windowId: WindowId.make(1),
  title,
  url: `https://example.com/${id}`,
  preview,
  split: splitSide === null ? null : { id: SplitViewId.make(9), side: splitSide },
})

const fourTabs = [tab(1, "Mail"), tab(2, "Calendar"), tab(3, "Docs"), tab(4, "News")]

const renderSwitcher = ({
  shown = Promise.resolve({ tabs: fourTabs, picturesEveryPage: true }),
  answer = Promise.resolve(true),
  pictured = null,
  pageRect = null,
}: {
  shown?: Promise<SwitcherTabs | null>
  answer?: Promise<boolean>
  pictured?: SwitcherPicture | null
  pageRect?: ScreenRect | null
} = {}) => {
  const advanceListeners: Array<() => void> = []
  const chosen: Array<TabId> = []
  const close = vi.fn()
  const askToPictureEveryPage = vi.fn(() => answer)
  const shrinkWindow = vi.fn((_by: { width: number; height: number }) => Promise.resolve())
  const onReady = vi.fn()
  const connection: TabSwitcherConnection = {
    tabs: shown,
    onAdvance: (listener) => void advanceListeners.push(listener),
    onPictured: (listener) => {
      if (pictured !== null) listener(pictured)
    },
    choose: (tabId) => {
      chosen.push(tabId)
      return Promise.resolve()
    },
  }
  render(App, {
    connection,
    faviconUrl: (pageUrl: string) => `favicon:${pageUrl}`,
    close,
    translator: makeTranslator("en"),
    askToPictureEveryPage,
    shrinkWindow,
    onReady,
    pageRectOf: () => Promise.resolve(pageRect),
  })
  return {
    chosen,
    shrinkWindow,
    onReady,
    close,
    askToPictureEveryPage,
    advance: () => advanceListeners.forEach((listener) => listener()),
  }
}

const selectedTitle = async () =>
  (await screen.findByRole("option", { selected: true })).getAttribute("aria-label")

describe("the tabs shown", () => {
  it("start with the tab before the one left from selected, to go back to it", async () => {
    renderSwitcher()

    expect(await selectedTitle()).toBe("Calendar")
  })

  it("show a picture of each page that has one, and its icon otherwise", async () => {
    renderSwitcher({
      shown: Promise.resolve({
        tabs: [tab(1, "Mail", "data:image/jpeg;base64,mail"), tab(2, "Calendar")],
        picturesEveryPage: true,
      }),
    })

    const pictures = (await screen.findAllByRole("option")).map(
      (option) => option.querySelector("img")?.getAttribute("src") ?? null,
    )

    expect(pictures).toStrictEqual(["data:image/jpeg;base64,mail", "favicon:https://example.com/2"])
  })

  it("are drawn over the page the switcher opened over once it's pictured, which its tab shows too", async () => {
    renderSwitcher({
      shown: Promise.resolve({
        tabs: [tab(1, "Mail", "data:image/jpeg;base64,old"), tab(2, "Calendar")],
        picturesEveryPage: true,
      }),
      pictured: { tabId: TabId.make(1), image: "data:image/jpeg;base64,page" },
    })
    await selectedTitle()

    expect({
      backdrop: document.querySelector(".backdrop img")?.getAttribute("src"),
      picture: screen
        .getByRole("option", { name: "Mail" })
        .querySelector("img")
        ?.getAttribute("src"),
    }).toStrictEqual({
      backdrop: "data:image/jpeg;base64,page",
      picture: "data:image/jpeg;base64,page",
    })
  })

  it("are drawn over that page where it is behind the window, when that can be told", async () => {
    renderSwitcher({
      pictured: { tabId: TabId.make(1), image: "data:image/jpeg;base64,page" },
      pageRect: { left: -100, top: -60, width: 1600, height: 900 },
    })
    await selectedTitle()

    const page = await waitFor(() => {
      const image = document.querySelector<HTMLElement>(".backdrop img")
      if (image === null) throw new Error("No backdrop yet")
      return image
    })
    // jsdom puts the window at the screen's top left, with no title bar
    expect([page.style.left, page.style.top, page.style.width, page.style.height]).toStrictEqual([
      "-100px",
      "-60px",
      "1600px",
      "900px",
    ])
  })

  it("are drawn over that page as it was pictured last, until it's pictured again", async () => {
    renderSwitcher({
      shown: Promise.resolve({
        tabs: [tab(1, "Mail", "data:image/jpeg;base64,last"), tab(2, "Calendar")],
        picturesEveryPage: true,
      }),
    })
    await selectedTitle()

    await waitFor(() =>
      expect(document.querySelector(".backdrop img")?.getAttribute("src")).toBe(
        "data:image/jpeg;base64,last",
      ),
    )
  })

  it("are drawn over the switcher's own color while that page isn't pictured", async () => {
    renderSwitcher()
    await selectedTitle()

    expect(document.querySelector(".backdrop")).toBeNull()
  })

  it("say there is nothing to switch to when there are no tabs", async () => {
    renderSwitcher({ shown: Promise.resolve({ tabs: [], picturesEveryPage: true }) })

    expect(await screen.findByText("No tabs to switch to")).toBeTruthy()
  })

  it("are said to be loading only once Katip takes longer than usual to answer", async () => {
    renderSwitcher({ shown: new Promise(() => {}) })
    const atFirst = screen.queryByText("Loading…") !== null

    await screen.findByText("Loading…")

    expect(atFirst).toBe(false)
  })

  it("give way to a note when Katip doesn't answer", async () => {
    renderSwitcher({ shown: Promise.resolve(null) })

    expect(await screen.findByText("Couldn’t connect to Katip. Try again.")).toBeTruthy()
  })
})

describe("the switcher's window", () => {
  it("shrinks to the tabs, the same space left all round them, before it's shown", async () => {
    const { shrinkWindow, onReady } = renderSwitcher()

    await waitFor(() => expect(onReady).toHaveBeenCalledOnce())
    // Four tabs in one row, in the 1168 by 668 left inside the padding
    expect(shrinkWindow.mock.calls).toStrictEqual([
      [{ width: 1168 - (4 * TAB_WIDTH + 3 * 8), height: 668 - TAB_HEIGHT }],
    ])
  })

  it("is shown as it is when there are no tabs to lay out", async () => {
    const { shrinkWindow, onReady } = renderSwitcher({ shown: Promise.resolve(null) })

    await waitFor(() => expect(onReady).toHaveBeenCalledOnce())
    expect(shrinkWindow).not.toHaveBeenCalled()
  })
})

describe("a switcher too small for every tab", () => {
  it("shows only the most recent that fit", async () => {
    space = { width: 500, height: 250 }
    renderSwitcher()

    const titles = (await screen.findAllByRole("option")).map((option) =>
      option.getAttribute("aria-label"),
    )

    expect(titles).toStrictEqual(["Mail", "Calendar"])
  })

  it("moves the selection among the tabs shown only", async () => {
    space = { width: 500, height: 250 }
    renderSwitcher()
    await selectedTitle()

    await fireEvent.keyDown(window, { key: "Tab" })

    expect(await selectedTitle()).toBe("Mail")
  })
})

describe("choosing with the keys", () => {
  it("Tab and the right arrow move on, Shift+Tab and the left arrow back, wrapping around", async () => {
    renderSwitcher()
    await selectedTitle()

    const titles: Array<string | null> = []
    for (const key of [
      { key: "Tab" },
      { key: "ArrowRight" },
      { key: "ArrowRight" },
      { key: "Tab", shiftKey: true },
      { key: "ArrowLeft" },
    ]) {
      await fireEvent.keyDown(window, key)
      titles.push(await selectedTitle())
    }

    expect(titles).toStrictEqual(["Docs", "News", "Mail", "News", "Docs"])
  })

  it("the switcher's shortcut pressed again moves on, as Alt+Tab does", async () => {
    const { advance } = renderSwitcher()
    await selectedTitle()

    advance()

    await waitFor(async () => expect(await selectedTitle()).toBe("Docs"))
  })

  it("Enter switches to the selected tab and closes the switcher", async () => {
    const { chosen, close } = renderSwitcher()
    await selectedTitle()

    await fireEvent.keyDown(window, { key: "ArrowRight" })
    await fireEvent.keyDown(window, { key: "Enter" })

    await waitFor(() => expect(close).toHaveBeenCalled())
    expect(chosen).toStrictEqual([TabId.make(3)])
  })

  it("Escape closes the switcher without switching", async () => {
    const { chosen, close } = renderSwitcher()
    await selectedTitle()

    await fireEvent.keyDown(window, { key: "Escape" })

    expect({ closed: close.mock.calls.length, chosen }).toStrictEqual({ closed: 1, chosen: [] })
  })
})

describe("letting go of the shortcut", () => {
  it("leaves the switcher open on the selected tab, whenever its keys are let go of", async () => {
    const { chosen, close } = renderSwitcher()
    await selectedTitle()

    await fireEvent.keyUp(window, { key: "Alt" })
    await fireEvent.keyDown(window, { key: "Tab", altKey: true })
    await fireEvent.keyUp(window, { key: "Alt" })

    expect({
      chosen,
      closed: close.mock.calls.length,
      selected: await selectedTitle(),
    }).toStrictEqual({ chosen: [], closed: 0, selected: "Docs" })
  })
})

describe("a split view", () => {
  // Left from the right side of a split view. Chrome counts both sides as used whenever the view
  // comes to the front, so the other side follows it
  const splitTabs = [
    tab(1, "Draft", null, "Right"),
    tab(3, "Sources", null, "Left"),
    tab(2, "Mail"),
    tab(4, "News"),
  ]
  const renderSplit = () =>
    renderSwitcher({ shown: Promise.resolve({ tabs: splitTabs, picturesEveryPage: true }) })

  it("shows its two tabs side by side, left then right, each saying which side it is", async () => {
    renderSplit()

    const options = (await screen.findAllByRole("option")).map((option) => {
      const description = option.getAttribute("aria-describedby")
      return [
        option.getAttribute("aria-label"),
        description === null ? null : document.getElementById(description)?.textContent,
      ]
    })

    expect(options).toStrictEqual([
      ["Sources", "Left side of a split view"],
      ["Draft", "Right side of a split view"],
      ["Mail", null],
      ["News", null],
    ])
  })

  it("is passed over by the selection to go back to when the switcher is opened over it", async () => {
    renderSplit()

    expect(await selectedTitle()).toBe("Mail")
  })

  it("has either side brought to the front, as any tab is", async () => {
    const { chosen } = renderSplit()
    await selectedTitle()

    await fireEvent.keyDown(window, { key: "ArrowLeft" })
    await fireEvent.keyDown(window, { key: "ArrowLeft" })
    await fireEvent.keyDown(window, { key: "Enter" })

    await waitFor(() => expect(chosen).toStrictEqual([TabId.make(3)]))
  })
})

describe("choosing with the pointer", () => {
  it("clicking a tab switches to it", async () => {
    const { chosen } = renderSwitcher()

    await fireEvent.click(await screen.findByRole("option", { name: "News" }))

    await waitFor(() => expect(chosen).toStrictEqual([TabId.make(4)]))
  })
})

describe("pictures of every page", () => {
  it("are offered when Katip pictures only the page the switcher opened from", async () => {
    renderSwitcher({ shown: Promise.resolve({ tabs: fourTabs, picturesEveryPage: false }) })

    expect(await screen.findByRole("button", { name: "Picture Every Page" })).toBeTruthy()
  })

  it("aren't offered once Katip pictures every page", async () => {
    renderSwitcher()
    await selectedTitle()

    expect(screen.queryByRole("button", { name: "Picture Every Page" })).toBeNull()
  })

  it("stop being offered once access is granted, and the question doesn't close the switcher", async () => {
    let grant: (granted: boolean) => void = () => {}
    const answer = new Promise<boolean>((resolve) => {
      grant = resolve
    })
    const { askToPictureEveryPage, close } = renderSwitcher({
      shown: Promise.resolve({ tabs: fourTabs, picturesEveryPage: false }),
      answer,
    })

    await fireEvent.click(await screen.findByRole("button", { name: "Picture Every Page" }))
    // Chrome's question takes the focus from the window while it is asked
    await fireEvent.blur(window)
    grant(true)

    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Picture Every Page" })).toBeNull(),
    )
    expect({
      asked: askToPictureEveryPage.mock.calls.length,
      closed: close.mock.calls.length,
    }).toStrictEqual({
      asked: 1,
      closed: 0,
    })
  })
})

describe("typing in the switcher", () => {
  const typeQuery = async (text: string) => {
    const field = screen.getByRole("combobox", { name: "Search tabs" })
    await fireEvent.input(field, { target: { value: text } })
  }

  const optionTitles = async () =>
    (await screen.findAllByRole("option")).map((option) => option.getAttribute("aria-label"))

  it("narrows the tabs to those it matches, the first of them selected", async () => {
    renderSwitcher()
    await selectedTitle()

    await typeQuery("cal")

    expect({ titles: await optionTitles(), selected: await selectedTitle() }).toStrictEqual({
      titles: ["Calendar"],
      selected: "Calendar",
    })
  })

  it("goes into the search from the first key, which has the focus as the switcher opens", async () => {
    renderSwitcher()
    await selectedTitle()

    expect(document.activeElement).toBe(screen.getByRole("combobox", { name: "Search tabs" }))
  })

  it("says when no tab matches", async () => {
    renderSwitcher()
    await selectedTitle()

    await typeQuery("zzz")

    expect(await screen.findByText("No tabs match")).toBeTruthy()
  })

  it("is cleared by Esc, which closes the switcher only once nothing is typed", async () => {
    const { close } = renderSwitcher()
    await selectedTitle()
    await typeQuery("cal")

    await fireEvent.keyDown(window, { key: "Escape" })
    const afterFirst = { titles: await optionTitles(), closed: close.mock.calls.length }
    await fireEvent.keyDown(window, { key: "Escape" })

    expect({ afterFirst, closed: close.mock.calls.length }).toStrictEqual({
      afterFirst: { titles: ["Mail", "Calendar", "Docs", "News"], closed: 0 },
      closed: 1,
    })
  })

  it("takes no symbol typed with Option, as the shortcut pressed again would type", async () => {
    renderSwitcher()
    await selectedTitle()

    const typed = await fireEvent.keyDown(screen.getByRole("combobox", { name: "Search tabs" }), {
      key: "ß",
      altKey: true,
    })

    expect(typed).toBe(false)
  })
})
