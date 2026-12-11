import { describe, expect, it } from "@effect/vitest"
import { Array, Effect, Layer, Option, Ref, Schema, type Scope, Stream } from "effect"
import { type BrowserTab, Tabs, type TabId, type WindowId, Windows } from "#platform/browser"
import { FakeBrowser } from "#platform/browser-testing"
import { FakePermissions } from "#platform/permissions"
import { FakeTabCapture } from "#platform/tab-capture"
import {
  TAB_SWITCHER_PAGE_PATH,
  TAB_SWITCHER_PORT_NAME,
  TabSwitcherClientMessage,
  tabSwitcherPageUrl,
  TabSwitcherServerMessage,
} from "#protocol"
import { backgroundTestLayer, eventually, startBackground } from "./testing/background-harness"
import { tabSwitcherBoundsOver } from "./tab-switcher"

const inBackground = <A, E>(
  effect: Effect.Effect<A, E, Layer.Success<typeof backgroundTestLayer> | Scope.Scope>,
) => effect.pipe(Effect.scoped, Effect.provide(backgroundTestLayer))

// The origin ExtensionInfo.layerTest gives Katip's pages
const ORIGIN = "chrome-extension://katip-test/"

const decodeServerMessage = Schema.decodeUnknownEffect(TabSwitcherServerMessage)
const encodeClientMessage = Schema.encodeEffect(TabSwitcherClientMessage)

const pressShortcutOn = (tab: BrowserTab) =>
  FakeBrowser.use((fake) =>
    fake.emit({ _tag: "CommandTriggered", command: "open-tab-switcher", tab: Option.some(tab) }),
  )

const tabOf = (tabId: TabId) => Tabs.use((tabs) => tabs.get(tabId))

const switcherWindow = FakeBrowser.use((fake) =>
  eventually(
    Effect.map(fake.snapshot, ({ windows, tabs }) =>
      Array.findFirst(windows, (window) =>
        tabs.some(
          (tab) =>
            tab.windowId === window.id &&
            Option.exists(tab.url, (url) => url.startsWith(`${ORIGIN}${TAB_SWITCHER_PAGE_PATH}`)),
        ),
      ),
    ),
  ),
)

/** Connects to the background as the switcher page opened over `callerWindowId` would. */
const connectSwitcher = (callerWindowId: WindowId) =>
  Effect.gen(function* () {
    const port = yield* (yield* FakeBrowser).connect(TAB_SWITCHER_PORT_NAME, {
      external: false,
      url: Option.some(
        tabSwitcherPageUrl(ORIGIN, { callerWindowId, spaceTheme: null, locale: "auto" }),
      ),
      origin: Option.some(ORIGIN),
      tabId: Option.none(),
    })
    const received = yield* Ref.make<ReadonlyArray<TabSwitcherServerMessage>>([])
    yield* port.messages.pipe(
      Stream.mapEffect((raw) => decodeServerMessage(raw)),
      Stream.runForEach((message) => Ref.update(received, (all) => [...all, message])),
      Effect.forkScoped,
    )
    const firstOf = <Tag extends TabSwitcherServerMessage["_tag"]>(tag: Tag) =>
      eventually(
        Effect.map(Ref.get(received), (all) =>
          Array.findFirst(
            all,
            (message): message is Extract<TabSwitcherServerMessage, { _tag: Tag }> =>
              message._tag === tag,
          ),
        ),
      )
    return {
      tabs: firstOf("Tabs"),
      pictured: firstOf("Pictured"),
      picturedSoFar: Effect.map(Ref.get(received), (all) =>
        all.filter((message) => message._tag === "Pictured"),
      ),
      advances: Effect.map(
        Ref.get(received),
        (all) => all.filter((message) => message._tag === "Advance").length,
      ),
      choose: (tabId: TabId) =>
        Effect.andThen(
          Effect.flatMap(encodeClientMessage({ _tag: "Choose", tabId }), (encoded) =>
            port.post(encoded),
          ),
          firstOf("Chosen"),
        ),
    }
  })

describe("opening the tab switcher", () => {
  it.live("its shortcut opens it in a window centered over the window it was pressed in", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        const { tabIds } = yield* fake.seedWindow({
          tabs: [{ url: "https://a.example/" }],
          bounds: { left: 100, top: 50, width: 1440, height: 900 },
        })
        yield* startBackground

        yield* pressShortcutOn(yield* tabOf(tabIds[0]))
        const window = yield* switcherWindow

        expect({ type: window.type, bounds: window.bounds }).toStrictEqual({
          type: Option.some("popup"),
          bounds: Option.some(
            tabSwitcherBoundsOver({ left: 100, top: 50, width: 1440, height: 900 }),
          ),
        })
      }),
    ),
  )

  it.live("pressed again while it is open, the shortcut moves its selection on", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        const { windowId, tabIds } = yield* fake.seedWindow({
          tabs: [{ url: "https://a.example/" }],
        })
        yield* startBackground
        yield* pressShortcutOn(yield* tabOf(tabIds[0]))
        yield* switcherWindow
        const switcher = yield* connectSwitcher(windowId)
        yield* switcher.tabs

        yield* pressShortcutOn(yield* tabOf(tabIds[0]))
        yield* eventually(
          Effect.map(switcher.advances, (count) =>
            count > 0 ? Option.some(count) : Option.none(),
          ),
        )
        const popups = Effect.map(fake.snapshot, ({ windows }) =>
          windows.filter((window) => Option.contains(window.type, "popup")),
        )

        expect((yield* popups).length).toBe(1)
      }),
    ),
  )
})

describe("the tabs it shows", () => {
  it.live("are every window's, the tab left from first, then the most recently used", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        const first = yield* fake.seedWindow({
          tabs: [
            { url: "https://a.example/", title: "A", lastAccessed: 100 },
            { url: "https://b.example/", title: "B", lastAccessed: 300, active: true },
            { url: "https://c.example/", title: "C", lastAccessed: 200 },
          ],
          focused: true,
        })
        yield* fake.seedWindow({
          tabs: [{ url: "https://d.example/", title: "D", lastAccessed: 400 }],
        })
        yield* startBackground

        const { tabs } = yield* (yield* connectSwitcher(first.windowId)).tabs

        expect(tabs.map((tab) => tab.title)).toStrictEqual(["B", "D", "C", "A"])
      }),
    ),
  )

  it.live("leave out the blank tab of a page's picture-in-picture window", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        const { windowId } = yield* fake.seedWindow({
          tabs: [{ url: "https://meet.example/", title: "Meet", active: true }],
          focused: true,
        })
        yield* fake.seedWindow({
          tabs: [{ url: "about:blank", title: "about:blank", lastAccessed: 400 }],
          alwaysOnTop: true,
        })
        yield* startBackground

        const { tabs } = yield* (yield* connectSwitcher(windowId)).tabs

        expect(tabs.map((tab) => tab.title)).toStrictEqual(["Meet"])
      }),
    ),
  )

  it.live("tell which side of a split view each of its tabs shows on", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        const { windowId, splitViewIds } = yield* fake.seedWindow({
          tabs: [
            { url: "https://a.example/", title: "A", lastAccessed: 300, active: true },
            { url: "https://b.example/", title: "B", lastAccessed: 100, split: "docs" },
            { url: "https://c.example/", title: "C", lastAccessed: 200, split: "docs" },
          ],
        })
        yield* startBackground

        const { tabs } = yield* (yield* connectSwitcher(windowId)).tabs

        expect(tabs.map((tab) => [tab.title, tab.split])).toStrictEqual([
          ["A", null],
          ["C", { id: splitViewIds.docs, side: "Right" }],
          ["B", { id: splitViewIds.docs, side: "Left" }],
        ])
      }),
    ),
  )

  it.live(
    "picture the page the shortcut was pressed on, and only that page without more access",
    () =>
      inBackground(
        Effect.gen(function* () {
          const fake = yield* FakeBrowser
          const { windowId, tabIds } = yield* fake.seedWindow({
            tabs: [
              { url: "https://a.example/", title: "A" },
              { url: "https://b.example/", title: "B", active: true },
            ],
          })
          yield* startBackground

          yield* pressShortcutOn(yield* tabOf(tabIds[1]))
          yield* switcherWindow
          const switcher = yield* connectSwitcher(windowId)
          const shown = yield* switcher.tabs
          const { tabId, image } = yield* switcher.pictured

          expect({
            pictured: [tabId, image],
            others: shown.tabs.filter((tab) => tab.tabId !== tabIds[1]).map((tab) => tab.preview),
            picturesEveryPage: shown.picturesEveryPage,
          }).toStrictEqual({
            pictured: [tabIds[1], `data:image/jpeg;base64,window-${windowId}-capture-0`],
            others: [null],
            picturesEveryPage: false,
          })
        }),
      ),
  )

  it.live(
    "picture each page that has been in front a moment, once Katip may picture every page",
    () =>
      inBackground(
        Effect.gen(function* () {
          const fake = yield* FakeBrowser
          const { windowId, tabIds } = yield* fake.seedWindow({
            tabs: [
              { url: "https://a.example/", title: "A" },
              { url: "https://b.example/", title: "B", active: true },
            ],
          })
          yield* (yield* FakePermissions).grant(["<all_urls>"])
          yield* startBackground

          yield* Tabs.use((tabs) => tabs.update(tabIds[0], { active: true }))
          yield* eventually(
            Effect.map(
              FakeTabCapture.use((capture) => capture.captures),
              (captures) => (captures.length > 0 ? Option.some(captures) : Option.none()),
            ),
          )
          const shown = yield* (yield* connectSwitcher(windowId)).tabs

          expect({
            pictures: shown.tabs.map((tab) => [tab.title, tab.preview]),
            picturesEveryPage: shown.picturesEveryPage,
          }).toStrictEqual({
            pictures: [
              ["A", `data:image/jpeg;base64,window-${windowId}-capture-0`],
              ["B", null],
            ],
            picturesEveryPage: true,
          })
        }),
      ),
  )

  it.live("keep no picture for a page Katip couldn't picture", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        const { windowId, tabIds } = yield* fake.seedWindow({
          tabs: [{ url: "https://a.example/", title: "A" }],
        })
        yield* (yield* FakeTabCapture).refuse(windowId)
        yield* startBackground

        yield* pressShortcutOn(yield* tabOf(tabIds[0]))
        yield* switcherWindow
        const shown = yield* (yield* connectSwitcher(windowId)).tabs

        expect(shown.tabs.map((tab) => tab.preview)).toStrictEqual([null])
      }),
    ),
  )
})

describe("what it draws behind the tabs", () => {
  it.live("is the page the shortcut was pressed on, sent after the tabs once it's pictured", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        const { windowId, tabIds } = yield* fake.seedWindow({
          tabs: [{ url: "https://a.example/", title: "A" }],
        })
        const release = yield* (yield* FakeTabCapture).hold(windowId)
        yield* startBackground

        yield* pressShortcutOn(yield* tabOf(tabIds[0]))
        yield* switcherWindow
        const switcher = yield* connectSwitcher(windowId)
        yield* switcher.tabs
        const beforePictured = (yield* switcher.picturedSoFar).length
        yield* release
        const { image } = yield* switcher.pictured

        expect({ beforePictured, image }).toStrictEqual({
          beforePictured: 0,
          image: `data:image/jpeg;base64,window-${windowId}-capture-0`,
        })
      }),
    ),
  )

  it.live("is nothing when that page couldn't be pictured then, though it was before", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        const { windowId, tabIds } = yield* fake.seedWindow({
          tabs: [{ url: "https://a.example/", title: "A" }],
        })
        yield* startBackground
        yield* pressShortcutOn(yield* tabOf(tabIds[0]))
        const first = yield* switcherWindow
        yield* (yield* connectSwitcher(windowId)).tabs
        yield* Windows.use((windows) => windows.remove(first.id))

        yield* (yield* FakeTabCapture).refuse(windowId)
        yield* pressShortcutOn(yield* tabOf(tabIds[0]))
        const second = yield* switcherWindow
        const switcher = yield* connectSwitcher(windowId)
        const shown = yield* switcher.tabs
        // Long past when a refused picture is given up on
        yield* Effect.sleep("100 millis")

        expect({
          reopened: second.id !== first.id,
          pictured: (yield* switcher.picturedSoFar).length,
          picture: shown.tabs[0]?.preview,
        }).toStrictEqual({
          reopened: true,
          pictured: 0,
          picture: `data:image/jpeg;base64,window-${windowId}-capture-0`,
        })
      }),
    ),
  )
})

describe("choosing a tab", () => {
  it.live("brings it and its window to the front", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        const first = yield* fake.seedWindow({
          tabs: [{ url: "https://a.example/", title: "A" }],
          focused: true,
        })
        const second = yield* fake.seedWindow({
          tabs: [
            { url: "https://c.example/", title: "C" },
            { url: "https://d.example/", title: "D" },
          ],
        })
        yield* startBackground

        yield* (yield* connectSwitcher(first.windowId)).choose(second.tabIds[1])
        const { windows, tabs } = yield* fake.snapshot

        expect({
          focused: windows.find((window) => window.focused)?.id,
          active: tabs.find((tab) => tab.windowId === second.windowId && tab.active)?.id,
        }).toStrictEqual({ focused: second.windowId, active: second.tabIds[1] })
      }),
    ),
  )
})

describe("the switcher's window", () => {
  it("leaves a margin of the window it opens over showing around it", () => {
    expect(tabSwitcherBoundsOver({ left: 0, top: 0, width: 1000, height: 700 })).toStrictEqual({
      left: 48,
      top: 48,
      width: 904,
      height: 604,
    })
  })

  it("grows no larger than a few rows of tabs need, however large that window is", () => {
    expect(tabSwitcherBoundsOver({ left: 0, top: 0, width: 2560, height: 1440 })).toStrictEqual({
      left: 680,
      top: 330,
      width: 1200,
      height: 780,
    })
  })
})
