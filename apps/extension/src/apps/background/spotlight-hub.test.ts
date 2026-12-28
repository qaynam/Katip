import { describe, expect, it } from "@effect/vitest"
import {
  Array,
  Deferred,
  Effect,
  Fiber,
  Latch,
  Layer,
  Option,
  Queue,
  Ref,
  Schema,
  type Scope,
  Stream,
} from "effect"
import { TestClock } from "effect/testing"
import type { Action } from "#modules/actions"
import { ArchiveRepository } from "#modules/archive"
import { type MediaId, MediaLibrary, uneditedMedia } from "#modules/media"
import { makeTranslator } from "#modules/i18n"
import { SettingsRepository } from "#modules/settings"
import {
  CommandKeyword,
  CommandTitle,
  CommandUrl,
  DEFAULT_SITE_COMMANDS,
  SiteCommandId,
  SiteCommands,
  withCommandAdded,
  withCommandRemoved,
} from "#modules/site-commands"
import { SpaceName } from "#modules/space"
import { themeOf } from "#modules/theme"
import { activeSpaceOf, trackedTab } from "#modules/workspace"
import {
  BookmarkId,
  type PortSender,
  TabId,
  Tabs,
  WebSearch,
  type WindowId,
  Windows,
} from "#platform/browser"
import { fakeSearchUrl, FakeBrowser, makePortPair } from "#platform/browser-testing"
import { ClipboardRecorder } from "#platform/clipboard"
import { FakeHistory } from "#platform/history"
import { FakeHttp, httpResponse } from "#platform/http"
import { KeyboardShortcuts } from "#platform/keyboard-shortcuts"
import { FakePermissions } from "#platform/permissions"
import { FakeScripting } from "#platform/scripting"
import { FakeMediaStore } from "#platform/media-store"
import { FakeTabCapture, SCREENSHOT_SIZE } from "#platform/tab-capture"
import { FakeTabPages, TabPages } from "#platform/tab-pages"
import {
  ClientMessage,
  RequestId,
  ServerMessage,
  PAGE_NOTICE_PORT_NAME,
  type SidebarCommand,
  SIDEBAR_PORT_NAME,
  SPOTLIGHT_PORT_NAME,
  SpotlightClientMessage,
  type SpotlightMode,
  type SpotlightResult,
  SpotlightServerMessage,
  type SpotlightTarget,
} from "#protocol"
import { ExtensionInfo } from "./extension-info"
import { initialize } from "./initialize"
import { KatipState } from "./katip-state"
import { applicationLayer } from "./program"
import type { ScreenshotNotice } from "./screenshot-toast"
import { announceScreenshot } from "./screenshots"
import { runSidebarCommand } from "./sidebar-commands"
import { SidebarHub } from "./sidebar-hub"
import { runSpotlightChoice } from "./spotlight-choice"
import { SpotlightHub } from "./spotlight-hub"
import { openSpotlight } from "./spotlight-window"
import bundledBangsUrl from "../../modules/bangs/data/bangs.json?url"
import { byIndex } from "./temporary-order"
import { backgroundTestLayer, eventually } from "./testing/background-harness"

const testLayerWith = (shortcuts: Layer.Layer<KeyboardShortcuts>) =>
  SpotlightHub.layer.pipe(
    Layer.provideMerge(applicationLayer),
    Layer.provideMerge(Layer.mergeAll(backgroundTestLayer, ExtensionInfo.layerTest, shortcuts)),
  )

type TestServices = Layer.Success<ReturnType<typeof testLayerWith>>

const inBackground = <A, E>(
  effect: Effect.Effect<A, E, TestServices | Scope.Scope>,
  shortcuts: Layer.Layer<KeyboardShortcuts> = KeyboardShortcuts.layerTest({}),
) => effect.pipe(Effect.scoped, Effect.provide(testLayerWith(shortcuts)))

const spotlightPageSender: PortSender = {
  external: false,
  url: Option.none(),
  origin: Option.none(),
  tabId: Option.none(),
}

const encodeClientMessage = Schema.encodeEffect(SpotlightClientMessage)
const decodeServerMessage = Schema.decodeUnknownEffect(SpotlightServerMessage)

/** Connects to the background as Spotlight opened over the `callerWindowId` window. */
const connectSpotlight = Effect.fnUntraced(function* (callerWindowId: WindowId) {
  const hub = yield* SpotlightHub
  const { client, server } = makePortPair(SPOTLIGHT_PORT_NAME, spotlightPageSender)
  yield* Effect.forkScoped(hub.serve(server, runSpotlightChoice, announceScreenshot))
  const inbox = yield* Queue.unbounded<SpotlightServerMessage>()
  yield* client.messages.pipe(
    Stream.mapEffect((raw) => decodeServerMessage(raw)),
    Stream.runForEach((message) => Queue.offer(inbox, message)),
    Effect.forkScoped,
  )
  const nextRequestId = yield* Ref.make(1)

  const ask = Effect.fnUntraced(function* (
    message: (requestId: RequestId) => SpotlightClientMessage,
  ) {
    const requestId = RequestId.make(yield* Ref.getAndUpdate(nextRequestId, (n) => n + 1))
    yield* client.post(yield* encodeClientMessage(message(requestId)))
    while (true) {
      const reply = yield* Queue.take(inbox)
      if (reply._tag !== "Pictured" && reply.requestId === requestId) return reply
    }
  })

  const search = (query: string, mode: SpotlightMode = "All") =>
    Effect.flatMap(
      ask((requestId) => ({
        _tag: "Search",
        requestId,
        windowId: callerWindowId,
        query,
        mode,
      })),
      (reply) =>
        reply._tag === "SearchResults" ? Effect.succeed(reply) : Effect.die("not a search answer"),
    )

  const choose = (result: SpotlightResult, target: SpotlightTarget = "NewTab") =>
    Effect.flatMap(
      ask((requestId) => ({
        _tag: "Choose",
        requestId,
        windowId: callerWindowId,
        result,
        target,
      })),
      (reply) =>
        reply._tag === "ChoiceSettled"
          ? Effect.succeed(reply.outcome)
          : Effect.die("not a choice answer"),
    )

  // Read only when no question waits for its answer, which would skip the picture
  const pictured = Effect.gen(function* () {
    while (true) {
      const message = yield* Queue.take(inbox)
      if (message._tag === "Pictured") return message
    }
  })

  // Then closes, as Spotlight does once it has told
  const tellCopied = (tabId: TabId, mediaId: MediaId, copied: boolean | null) =>
    Effect.andThen(
      ask((requestId) => ({ _tag: "ScreenshotCopied", requestId, tabId, mediaId, copied })),
      client.disconnect,
    )

  return { search, choose, pictured, tellCopied }
})

const ofTag =
  <Tag extends SpotlightResult["_tag"]>(tag: Tag) =>
  (results: ReadonlyArray<SpotlightResult>) =>
    results.filter(
      (result): result is Extract<SpotlightResult, { _tag: Tag }> => result._tag === tag,
    )

const openTabs = ofTag("OpenTab")
const pins = ofTag("Pin")
const spaces = ofTag("Space")
const bookmarks = ofTag("Bookmark")
const histories = ofTag("History")
const actions = ofTag("Action")

const actionsOfKind = (kind: Action["_tag"]) => (results: ReadonlyArray<SpotlightResult>) =>
  actions(results).filter((result) => result.action._tag === kind)

const encodeSidebarMessage = Schema.encodeEffect(ClientMessage)
const decodeSidebarMessage = Schema.decodeUnknownEffect(ServerMessage)

/** A page in a tab that follows a window as a side panel does, as the welcome tour does. */
const tabPageSender: PortSender = { ...spotlightPageSender, tabId: Option.some(TabId.make(900)) }

/**
 * Subscribes as a side panel, or as `sender` says, and returns an Effect that waits for the next
 * message `pick` keeps.
 */
const watchSidebar = Effect.fnUntraced(function* <A>(
  windowId: WindowId,
  pick: (message: ServerMessage) => Option.Option<A>,
  sender: PortSender = spotlightPageSender,
) {
  const hub = yield* SidebarHub
  const { client, server } = makePortPair(SIDEBAR_PORT_NAME, sender)
  yield* Effect.forkScoped(
    hub.serve(server, () => Effect.succeed({ _tag: "Succeeded", createdBookmarkId: null })),
  )
  const picked = yield* Queue.unbounded<A>()
  yield* client.messages.pipe(
    Stream.mapEffect((raw) => decodeSidebarMessage(raw)),
    Stream.runForEach((message) =>
      Option.match(pick(message), {
        onNone: () => Effect.void,
        onSome: (value) => Queue.offer(picked, value),
      }),
    ),
    Effect.forkScoped,
  )
  yield* client.post(yield* encodeSidebarMessage({ _tag: "Subscribe", windowId }))
  return Queue.take(picked)
})

const watchSidebarNotices = (windowId: WindowId) =>
  watchSidebar(windowId, (message) =>
    message._tag === "Notice" ? Option.some(message.message) : Option.none(),
  )

/** Subscribes as a side panel, and returns an Effect that waits for what it is asked to do next. */
const watchSidebarRequests = (windowId: WindowId, sender?: PortSender) =>
  watchSidebar(
    windowId,
    (message): Option.Option<string> =>
      message._tag === "ShowPanel"
        ? Option.some(`Show ${message.panel}`)
        : message._tag === "CloseSidePanel"
          ? Option.some("Close")
          : Option.none(),
    sender,
  )

const firstSpaceId = KatipState.use((state) =>
  Effect.flatMap(state.spaces.get, (all) =>
    Option.match(Array.head(all), {
      onNone: () => Effect.die("no Space"),
      onSome: (space) => Effect.succeed(space.id),
    }),
  ),
)

const run = (command: SidebarCommand) =>
  Effect.tap(runSidebarCommand(command), (outcome) =>
    outcome._tag === "Failed" ? Effect.die(outcome.reason) : Effect.void,
  )

const BOOKMARKS_BAR = BookmarkId.make("1")

const english = makeTranslator("en")

describe("Spotlight search", () => {
  it.effect(
    "returns the open tabs matching the query, with the name of the Space each belongs to",
    () =>
      inBackground(
        Effect.gen(function* () {
          const fake = yield* FakeBrowser
          const { windowId } = yield* fake.seedWindow({
            tabs: [
              { url: "https://docs.example/", title: "Design document" },
              { url: "https://news.example/", title: "News" },
            ],
          })
          yield* initialize
          const spotlight = yield* connectSpotlight(windowId)

          const { results } = yield* spotlight.search("design")

          expect(openTabs(results).map(({ title, spaceName }) => [title, spaceName])).toStrictEqual(
            [["Design document", "Home"]],
          )
        }),
      ),
  )

  it.effect("returns a Favorite's tab as a Favorite of its Space", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        const { windowId } = yield* fake.seedWindow({
          tabs: [{ url: "https://calendar.example/", title: "Calendar", pinned: true }, {}],
        })
        yield* initialize
        const spotlight = yield* connectSpotlight(windowId)

        const { results } = yield* spotlight.search("calendar")

        expect(
          openTabs(results).map(({ isFavorite, spaceName }) => ({ isFavorite, spaceName })),
        ).toStrictEqual([{ isFavorite: true, spaceName: "Home" }])
      }),
    ),
  )

  it.effect("returns the closed Favorites of every Space, each with its Space's name", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        const {
          windowId,
          tabIds: [mail, chat],
        } = yield* fake.seedWindow({
          tabs: [
            { url: "https://mail.example/", title: "Mail", pinned: true },
            { url: "https://chat.example/", title: "Chat" },
            { active: true },
          ],
        })
        yield* initialize
        yield* run({ _tag: "CreateSpace", windowId, name: SpaceName.make("Work") })
        const work = Option.getOrThrow(
          Array.findFirst(
            yield* KatipState.use((state) => state.spaces.get),
            (space) => space.name === "Work",
          ),
        )
        yield* run({ _tag: "AddToFavorites", tabId: chat, spaceId: work.id })
        yield* Tabs.use((tabs) => tabs.remove([mail, chat]))
        const spotlight = yield* connectSpotlight(windowId)

        const { results } = yield* spotlight.search("example")

        expect(
          ofTag("Favorite")(results).map(({ title, spaceName }) => [title, spaceName]),
        ).toStrictEqual([
          ["Mail", "Home"],
          ["Chat", "Work"],
        ])
      }),
    ),
  )

  it.effect("returns a tab of another window too, marked as in another window", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        const caller = yield* fake.seedWindow({ tabs: [{ title: "Nearby tab" }] })
        yield* fake.seedWindow({ tabs: [{ url: "https://far.example/", title: "Faraway tab" }] })
        yield* initialize
        const spotlight = yield* connectSpotlight(caller.windowId)

        const { results } = yield* spotlight.search("faraway")

        expect(openTabs(results).map(({ isInOtherWindow }) => isInOtherWindow)).toStrictEqual([
          true,
        ])
      }),
    ),
  )

  it.effect("never returns Spotlight's own page", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        const { windowId } = yield* fake.seedWindow({ tabs: [{}] })
        yield* initialize
        yield* openSpotlight(windowId)
        const spotlight = yield* connectSpotlight(windowId)

        const { results } = yield* spotlight.search("spotlight")

        expect(openTabs(results)).toStrictEqual([])
      }),
    ),
  )

  it.effect("never returns the blank tab of a page's picture-in-picture window", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        const { windowId } = yield* fake.seedWindow({ tabs: [{ title: "Meet" }] })
        yield* fake.seedWindow({
          tabs: [{ url: "about:blank", title: "about:blank" }],
          alwaysOnTop: true,
        })
        yield* initialize
        const spotlight = yield* connectSpotlight(windowId)

        const { results } = yield* spotlight.search("blank")

        expect(openTabs(results)).toStrictEqual([])
      }),
    ),
  )

  it.effect("returns a closed pin with the names of its Space and folders", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        const { windowId, tabIds } = yield* fake.seedWindow({
          tabs: [{ url: "https://mail.example/", title: "Mail" }, {}],
        })
        yield* initialize
        const spaceId = yield* firstSpaceId
        const folder = yield* run({ _tag: "CreateFolder", spaceId, parentId: null })
        yield* run({
          _tag: "PlaceTabInPinned",
          tabId: tabIds[0],
          placement: {
            spaceId,
            parentId: folder._tag === "Succeeded" ? folder.createdBookmarkId : null,
            index: 0,
          },
        })
        yield* (yield* Tabs).remove([tabIds[0]])
        const spotlight = yield* connectSpotlight(windowId)

        const { results } = yield* spotlight.search("mail")

        expect(
          pins(results).map(({ title, spaceName, folderPath }) => ({
            title,
            spaceName,
            folderPath,
          })),
        ).toStrictEqual([{ title: "Mail", spaceName: "Home", folderPath: ["New Folder"] }])
      }),
    ),
  )

  it.effect("returns an open pin not as a pin but as a tab with the pin's name", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        const { windowId, tabIds } = yield* fake.seedWindow({
          tabs: [{ url: "https://mail.example/", title: "Inbox (3)" }, {}],
        })
        yield* initialize
        yield* run({ _tag: "PinTab", tabId: tabIds[0] })
        yield* run({ _tag: "RenameTab", tabId: tabIds[0], title: "Work mail" })
        const spotlight = yield* connectSpotlight(windowId)

        const { results } = yield* spotlight.search("work mail")

        expect([openTabs(results).map(({ title }) => title), pins(results)]).toStrictEqual([
          ["Work mail"],
          [],
        ])
      }),
    ),
  )

  it.effect("returns the Spaces, marking the one current in the calling window", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        const { windowId } = yield* fake.seedWindow({ tabs: [{}] })
        yield* initialize
        yield* run({ _tag: "CreateSpace", windowId, name: SpaceName.make("Work") })
        const spotlight = yield* connectSpotlight(windowId)

        const { results } = yield* spotlight.search("")

        expect(spaces(results).map(({ name, isActive }) => [name, isActive])).toStrictEqual([
          ["Home", false],
          ["Work", true],
        ])
      }),
    ),
  )

  it.effect("also returns bookmarks outside Katip, but not a pin's bookmark as a bookmark", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        const { windowId, tabIds } = yield* fake.seedWindow({
          tabs: [{ url: "https://effect.website/blog", title: "Effect blog" }, {}],
        })
        yield* fake.seedBookmarks(BOOKMARKS_BAR, [
          { title: "Effect docs", url: "https://effect.website/docs" },
        ])
        yield* initialize
        yield* run({ _tag: "PinTab", tabId: tabIds[0] })
        const spotlight = yield* connectSpotlight(windowId)

        const { results } = yield* spotlight.search("effect")

        expect(bookmarks(results).map(({ title }) => title)).toStrictEqual(["Effect docs"])
      }),
    ),
  )

  it.effect("never returns bookmarklets", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        const { windowId } = yield* fake.seedWindow({ tabs: [{}] })
        yield* fake.seedBookmarks(BOOKMARKS_BAR, [
          { title: "share this", url: "javascript:void(share())" },
        ])
        yield* initialize
        const spotlight = yield* connectSpotlight(windowId)

        const { results } = yield* spotlight.search("share")

        expect(bookmarks(results)).toStrictEqual([])
      }),
    ),
  )

  it.effect("returns the tabs even when bookmarks can't be searched", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        const { windowId } = yield* fake.seedWindow({
          tabs: [{ url: "https://docs.example/", title: "Design document" }, {}],
        })
        yield* initialize
        const spotlight = yield* connectSpotlight(windowId)
        yield* fake.failNext("bookmarks.getTree")

        const { results } = yield* spotlight.search("design")

        expect(openTabs(results).map(({ title }) => title)).toStrictEqual(["Design document"])
      }),
    ),
  )

  it.effect("returns an item for searching the web for the input, last", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        const { windowId } = yield* fake.seedWindow({ tabs: [{}] })
        yield* initialize
        const spotlight = yield* connectSpotlight(windowId)

        const { results } = yield* spotlight.search("katip")

        expect(results.at(-1)).toStrictEqual({ _tag: "SearchWeb", query: "katip" })
      }),
    ),
  )

  it.effect("includes the theme of the Space current in the calling window", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        const { windowId } = yield* fake.seedWindow({ tabs: [{}] })
        yield* initialize
        const theme = themeOf([{ hue: 200, chroma: 0.5 }])
        yield* run({ _tag: "SetSpaceTheme", spaceId: yield* firstSpaceId, theme })
        const spotlight = yield* connectSpotlight(windowId)

        const { spaceTheme } = yield* spotlight.search("")

        expect(spaceTheme).toStrictEqual(theme)
      }),
    ),
  )

  it.effect(
    "of the searches typed while an earlier request is still being handled, answers only the last",
    () =>
      inBackground(
        Effect.gen(function* () {
          const fake = yield* FakeBrowser
          const { windowId } = yield* fake.seedWindow({
            tabs: [{ url: "https://docs.example/", title: "Design document" }],
          })
          yield* initialize
          const { client, server } = makePortPair(SPOTLIGHT_PORT_NAME, spotlightPageSender)
          const post = (message: SpotlightClientMessage) =>
            Effect.flatMap(encodeClientMessage(message), (encoded) => client.post(encoded))
          const search = (requestId: number, query: string) =>
            post({
              _tag: "Search",
              requestId: RequestId.make(requestId),
              windowId,
              query,
              mode: "All",
            })
          const choiceMayFinish = yield* Latch.make()
          yield* Effect.forkScoped(
            (yield* SpotlightHub).serve(
              server,
              () => Effect.as(choiceMayFinish.await, { _tag: "Succeeded" } as const),
              () => Effect.void,
            ),
          )
          const answers = yield* Queue.unbounded<SpotlightServerMessage>()
          yield* client.messages.pipe(
            Stream.mapEffect((raw) => decodeServerMessage(raw)),
            Stream.runForEach((message) => Queue.offer(answers, message)),
            Effect.forkScoped,
          )

          yield* post({
            _tag: "Choose",
            requestId: RequestId.make(1),
            windowId,
            result: { _tag: "OpenUrl", url: "https://a.example/" },
            target: "NewTab",
          })
          yield* search(2, "d")
          yield* search(3, "de")
          yield* search(4, "des")
          // The hub reads them while still handling the choice, as it does keys typed meanwhile
          yield* Effect.yieldNow
          yield* Latch.open(choiceMayFinish)

          const [first, second] = [yield* Queue.take(answers), yield* Queue.take(answers)]
          expect(first._tag !== "Pictured" && first.requestId).toBe(1)
          expect(second._tag === "SearchResults" && second.requestId).toBe(4)
          expect(second._tag === "SearchResults" && openTabs(second.results)).toMatchObject([
            { title: "Design document" },
          ])
        }),
      ),
  )

  it.effect("answers each search typed after the one before it was answered", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        const { windowId } = yield* fake.seedWindow({
          tabs: [{ url: "https://docs.example/", title: "Design document" }],
        })
        yield* initialize
        const spotlight = yield* connectSpotlight(windowId)

        const answered = [yield* spotlight.search("d"), yield* spotlight.search("de")]

        expect(answered.map(({ results }) => openTabs(results).length)).toStrictEqual([1, 1])
      }),
    ),
  )
})

describe("what Spotlight draws behind its results", () => {
  it.effect("is the page of the window it opened over", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        const { windowId, tabIds } = yield* fake.seedWindow({
          tabs: [{ url: "https://a.example/", active: true }],
        })
        yield* initialize
        yield* openSpotlight(windowId)
        const spotlight = yield* connectSpotlight(windowId)
        yield* spotlight.search("")

        const { tabId, image } = yield* spotlight.pictured

        expect({ tabId, image }).toStrictEqual({
          tabId: tabIds[0],
          image: `data:image/jpeg;base64,window-${windowId}-capture-0`,
        })
      }),
    ),
  )

  it.effect("comes after Spotlight's first results, and only once", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        const { windowId } = yield* fake.seedWindow({
          tabs: [{ url: "https://a.example/", active: true }],
        })
        yield* initialize
        yield* openSpotlight(windowId)
        const { client, server } = makePortPair(SPOTLIGHT_PORT_NAME, spotlightPageSender)
        yield* Effect.forkScoped(
          (yield* SpotlightHub).serve(server, runSpotlightChoice, announceScreenshot),
        )
        const received = yield* Queue.unbounded<SpotlightServerMessage>()
        yield* client.messages.pipe(
          Stream.mapEffect((raw) => decodeServerMessage(raw)),
          Stream.runForEach((message) => Queue.offer(received, message)),
          Effect.forkScoped,
        )
        const search = (requestId: number, query: string) =>
          Effect.flatMap(
            encodeClientMessage({
              _tag: "Search",
              requestId: RequestId.make(requestId),
              windowId,
              query,
              mode: "All",
            }),
            (encoded) => client.post(encoded),
          )

        yield* search(1, "")
        const first = [(yield* Queue.take(received))._tag, (yield* Queue.take(received))._tag]
        yield* search(2, "a")
        const second = (yield* Queue.take(received))._tag
        yield* Effect.yieldNow

        expect([...first, second, yield* Queue.size(received)]).toStrictEqual([
          "SearchResults",
          "Pictured",
          "SearchResults",
          0,
        ])
      }),
    ),
  )
})

describe("choosing a Spotlight result", () => {
  it.effect("choosing an open tab activates it and brings its window to the front", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        const caller = yield* fake.seedWindow({ tabs: [{}], focused: true })
        const other = yield* fake.seedWindow({
          tabs: [{}, { url: "https://far.example/", title: "Faraway tab" }],
        })
        yield* initialize
        const spotlight = yield* connectSpotlight(caller.windowId)
        const [found] = openTabs((yield* spotlight.search("faraway")).results)

        const outcome = yield* spotlight.choose(found ?? (yield* Effect.die("no result")))

        const tab = yield* (yield* Tabs).get(other.tabIds[1])
        const focused = yield* (yield* Windows).getLastFocused
        expect([outcome, tab.active, focused.id]).toStrictEqual([
          { _tag: "Succeeded" },
          true,
          other.windowId,
        ])
      }),
    ),
  )

  it.effect("choosing a closed pin opens the pin's tab in the calling window", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        const { windowId, tabIds } = yield* fake.seedWindow({
          tabs: [{ url: "https://mail.example/", title: "Mail" }, {}],
        })
        yield* initialize
        yield* run({ _tag: "PinTab", tabId: tabIds[0] })
        yield* (yield* Tabs).remove([tabIds[0]])
        const spotlight = yield* connectSpotlight(windowId)
        const [pin] = pins((yield* spotlight.search("mail")).results)

        yield* spotlight.choose(pin ?? (yield* Effect.die("no result")))

        const { results } = yield* spotlight.search("mail")
        expect(openTabs(results).map(({ url, spaceName }) => [url, spaceName])).toStrictEqual([
          ["https://mail.example/", "Home"],
        ])
      }),
    ),
  )

  it.effect("choosing a Space switches the calling window to it", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        const { windowId } = yield* fake.seedWindow({ tabs: [{}] })
        yield* initialize
        yield* run({ _tag: "CreateSpace", windowId, name: SpaceName.make("Work") })
        const spotlight = yield* connectSpotlight(windowId)
        const [home] = spaces((yield* spotlight.search("home")).results)

        yield* spotlight.choose(home ?? (yield* Effect.die("no result")))

        const { results } = yield* spotlight.search("")
        expect(
          spaces(results).flatMap(({ name, isActive }) => (isActive ? [name] : [])),
        ).toStrictEqual(["Home"])
      }),
    ),
  )

  it.effect("choosing a bookmark opens it in a new tab of the calling window's current Space", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        const { windowId } = yield* fake.seedWindow({ tabs: [{}] })
        yield* fake.seedBookmarks(BOOKMARKS_BAR, [
          { title: "Effect docs", url: "https://effect.website/docs" },
        ])
        yield* initialize
        yield* run({ _tag: "CreateSpace", windowId, name: SpaceName.make("Work") })
        const spotlight = yield* connectSpotlight(windowId)
        const [bookmark] = bookmarks((yield* spotlight.search("effect")).results)

        yield* spotlight.choose(bookmark ?? (yield* Effect.die("no result")))

        const { results } = yield* spotlight.search("effect.website")
        expect(
          openTabs(results).map(({ url, spaceName, isInOtherWindow }) => ({
            url,
            spaceName,
            isInOtherWindow,
          })),
        ).toStrictEqual([
          { url: "https://effect.website/docs", spaceName: "Work", isInOtherWindow: false },
        ])
      }),
    ),
  )

  it.effect(
    "choosing the item for opening a URL opens it as the active tab in the calling window",
    () =>
      inBackground(
        Effect.gen(function* () {
          const fake = yield* FakeBrowser
          const { windowId } = yield* fake.seedWindow({ tabs: [{}] })
          yield* initialize
          const spotlight = yield* connectSpotlight(windowId)

          yield* spotlight.choose({ _tag: "OpenUrl", url: "https://example.com/" })

          const [active] = yield* (yield* Tabs).query({ windowId, active: true })
          expect(active?.url).toStrictEqual(Option.some("https://example.com/"))
        }),
      ),
  )

  it.effect("choosing the web search item searches in a new tab of the calling window", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        const { windowId } = yield* fake.seedWindow({ tabs: [{}] })
        yield* initialize
        const spotlight = yield* connectSpotlight(windowId)

        yield* spotlight.choose({ _tag: "SearchWeb", query: "effect ts" })

        const windowTabs = yield* (yield* Tabs).query({ windowId })
        expect(windowTabs.map(({ url, active }) => [url, active])).toStrictEqual([
          [Option.some("chrome://newtab/"), false],
          [Option.some(fakeSearchUrl("effect ts")), true],
        ])
      }),
    ),
  )

  // A search whose results never show, as one still going over the network
  const searchingUntilShown = Effect.fnUntraced(function* (callerWindowId: WindowId) {
    const searched = yield* Deferred.make<TabId>()
    const choosing = yield* Effect.gen(function* () {
      const spotlight = yield* connectSpotlight(callerWindowId)
      yield* spotlight.choose({ _tag: "SearchWeb", query: "effect ts" })
    }).pipe(
      Effect.provideService(
        WebSearch,
        WebSearch.of({ query: (_text, tabId) => Deferred.succeed(searched, tabId) }),
      ),
      Effect.forkScoped,
    )
    return { tabId: yield* Deferred.await(searched), choosing }
  })

  it.effect(
    "a web search's new tab starts on a blank page and comes to the front after its window, its results yet to show",
    () =>
      inBackground(
        Effect.gen(function* () {
          const fake = yield* FakeBrowser
          const { windowId } = yield* fake.seedWindow({ tabs: [{}] })
          const other = yield* fake.seedWindow({ tabs: [{}] })
          yield* initialize
          yield* (yield* Windows).update(other.windowId, { focused: true })
          yield* fake.takeEmittedEvents

          const { tabId, choosing } = yield* searchingUntilShown(windowId)
          yield* Fiber.join(choosing)

          const tab = yield* (yield* Tabs).get(tabId)
          expect([tab.url, tab.active]).toStrictEqual([Option.some("about:blank"), true])
          const order = (yield* fake.takeEmittedEvents).flatMap((event) =>
            event._tag === "WindowFocusChanged" || event._tag === "TabActivated"
              ? [event._tag]
              : [],
          )
          expect(order).toStrictEqual(["WindowFocusChanged", "TabActivated"])
        }),
      ),
  )

  it.effect(
    "a Spotlight opened to edit the address opens the URL chosen in the active tab instead of a new one",
    () =>
      inBackground(
        Effect.gen(function* () {
          const fake = yield* FakeBrowser
          const { windowId } = yield* fake.seedWindow({
            tabs: [{ url: "https://a.example/" }, { url: "https://b.example/", active: true }],
          })
          yield* initialize
          const spotlight = yield* connectSpotlight(windowId)

          yield* spotlight.choose({ _tag: "OpenUrl", url: "https://c.example/" }, "CurrentTab")

          const windowTabs = yield* (yield* Tabs).query({ windowId })
          expect(windowTabs.map(({ url, active }) => [url, active])).toStrictEqual([
            [Option.some("https://a.example/"), false],
            [Option.some("https://c.example/"), true],
          ])
        }),
      ),
  )

  it.effect("a Spotlight opened to edit the address searches the web in the active tab", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        const { windowId } = yield* fake.seedWindow({ tabs: [{ url: "https://a.example/" }] })
        yield* initialize
        const spotlight = yield* connectSpotlight(windowId)

        yield* spotlight.choose({ _tag: "SearchWeb", query: "effect ts" }, "CurrentTab")

        const windowTabs = yield* (yield* Tabs).query({ windowId })
        expect(windowTabs.map(({ url }) => url)).toStrictEqual([
          Option.some(fakeSearchUrl("effect ts")),
        ])
      }),
    ),
  )

  it.effect("after opening a page, returns focus from Spotlight to the calling window", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        const { windowId } = yield* fake.seedWindow({ tabs: [{}] })
        yield* initialize
        yield* openSpotlight(windowId)
        const spotlight = yield* connectSpotlight(windowId)

        yield* spotlight.choose({ _tag: "OpenUrl", url: "https://example.com/" })

        expect((yield* (yield* Windows).getLastFocused).id).toBe(windowId)
      }),
    ),
  )

  it.effect("when the chosen tab has already closed, returns that it couldn't be opened", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        const { windowId, tabIds } = yield* fake.seedWindow({
          tabs: [{}, { url: "https://gone.example/", title: "Closing tab" }],
        })
        yield* initialize
        const spotlight = yield* connectSpotlight(windowId)
        const [found] = openTabs((yield* spotlight.search("closing")).results)
        yield* (yield* Tabs).remove([tabIds[1]])

        const outcome = yield* spotlight.choose(found ?? (yield* Effect.die("no result")))

        expect(outcome._tag).toBe("Failed")
      }),
    ),
  )
})

const namedCommand = (
  kind: "RenameTab" | "CreateSpace" | "RenameSpace",
  name: string,
): SpotlightResult => ({
  _tag: "Action",
  action: { _tag: kind, name },
  title: kind,
  shortcut: null,
})

const firstOf = <A>(found: ReadonlyArray<A>) =>
  Option.match(Array.head(found), {
    onNone: () => Effect.die("no result"),
    onSome: Effect.succeed,
  })

describe("Spotlight commands", () => {
  it.effect(
    "searching commands only lists the available commands in a set order, the site commands last, even with no input",
    () =>
      inBackground(
        Effect.gen(function* () {
          const fake = yield* FakeBrowser
          const { windowId } = yield* fake.seedWindow({ tabs: [{ url: "https://a.example/" }] })
          yield* initialize
          const spotlight = yield* connectSpotlight(windowId)

          const { results } = yield* spotlight.search("", "Actions")

          expect(
            results.map((result) =>
              result._tag === "Action" || result._tag === "SiteCommand"
                ? result.title
                : result._tag,
            ),
          ).toStrictEqual([
            "Copy URL",
            "Copy URL as Markdown Link",
            "Take Screenshot",
            "Take Full-Page Screenshot",
            "Pin Tab",
            "Add to Favorites",
            "Rename Tab",
            "Duplicate Tab",
            "Reload Tab",
            "Hard Reload Tab",
            "Open in Split View",
            "Zoom In",
            "Zoom Out",
            "Reset Zoom",
            "Move Tab to New Window",
            "View Page Source",
            "Close Tab",
            "Archive Tab",
            "Close Other Tabs",
            "Close Tabs Below",
            "Mute Tab",
            "Close All Temporary Tabs",
            "Unload Other Tabs",
            "Create Space",
            "Rename Space",
            "Edit Space Theme",
            "Toggle Sidebar",
            "Open Archive",
            "Open Downloads",
            "Open Media",
            "Search History",
            "Open Settings",
            ...DEFAULT_SITE_COMMANDS.map((command) => english.t(command.title)),
          ])
        }),
      ),
  )

  it.effect("offers moving the tab to each Space other than the one it's in", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        const { windowId, tabIds } = yield* fake.seedWindow({
          tabs: [{ url: "https://a.example/" }],
        })
        yield* initialize
        yield* run({ _tag: "CreateSpace", windowId, name: SpaceName.make("Work") })
        yield* run({ _tag: "CreateSpace", windowId, name: SpaceName.make("Hobbies") })
        yield* (yield* Tabs).update(tabIds[0], { active: true })
        const spotlight = yield* connectSpotlight(windowId)

        const { results } = yield* spotlight.search("", "Actions")

        expect(actionsOfKind("MoveTabToSpace")(results).map(({ title }) => title)).toStrictEqual([
          "Move Tab to Work",
          "Move Tab to Hobbies",
        ])
      }),
    ),
  )

  it.effect("for a muted tab, offers unmuting instead", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        const { windowId } = yield* fake.seedWindow({
          tabs: [{ url: "https://music.example/", muted: true }],
        })
        yield* initialize
        const spotlight = yield* connectSpotlight(windowId)

        const { results } = yield* spotlight.search("", "Actions")

        expect(actionsOfKind("ToggleMute")(results).map(({ title }) => title)).toStrictEqual([
          "Unmute Tab",
        ])
      }),
    ),
  )

  it.effect(
    "in a normal search, a command shown in another language is also found by its English name",
    () =>
      inBackground(
        Effect.gen(function* () {
          const fake = yield* FakeBrowser
          const { windowId } = yield* fake.seedWindow({ tabs: [{ url: "https://a.example/" }] })
          yield* initialize
          yield* (yield* SettingsRepository).update({ locale: "es" })
          const spotlight = yield* connectSpotlight(windowId)

          const { results } = yield* spotlight.search("duplicate")

          expect(actions(results).map(({ title }) => title)).toStrictEqual(["Duplicar pestaña"])
        }),
      ),
  )

  it.effect("a normal search with no input lists no commands", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        const { windowId } = yield* fake.seedWindow({ tabs: [{ url: "https://a.example/" }, {}] })
        yield* initialize
        const spotlight = yield* connectSpotlight(windowId)

        const { results } = yield* spotlight.search("")

        expect(actions(results)).toStrictEqual([])
      }),
    ),
  )

  it.effect("shows the key assigned in Chrome next to the actions that have one", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        const { windowId } = yield* fake.seedWindow({ tabs: [{ url: "https://a.example/" }] })
        yield* initialize
        yield* (yield* SettingsRepository).update({ pageShortcuts: { copyUrl: true } })
        const spotlight = yield* connectSpotlight(windowId)

        const { results } = yield* spotlight.search("", "Actions")

        expect(
          actions(results)
            .filter(({ action }) =>
              ["CopyUrl", "CopyMarkdownLink", "TogglePin", "DuplicateTab"].includes(action._tag),
            )
            .map(({ action, shortcut }) => [action._tag, shortcut]),
        ).toStrictEqual([
          ["CopyUrl", "⌃⇧C"],
          ["CopyMarkdownLink", null],
          ["TogglePin", "⌥D"],
          ["DuplicateTab", null],
        ])
      }),
      KeyboardShortcuts.layerTest({
        assigned: { "copy-current-url": "⌃⇧C", "quick-pin-toggle": "⌥D" },
      }),
    ),
  )

  it.effect("shows the key that opens and closes the side panel next to Toggle Sidebar", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        const { windowId } = yield* fake.seedWindow({ tabs: [{ url: "https://a.example/" }] })
        yield* initialize
        const spotlight = yield* connectSpotlight(windowId)

        const { results } = yield* spotlight.search("", "Actions")

        expect(
          actionsOfKind("ToggleSidebar")(results).map(({ shortcut }) => shortcut),
        ).toStrictEqual(["⌘⌃S"])
      }),
      KeyboardShortcuts.layerTest({ assigned: { _execute_action: "⌘⌃S" } }),
    ),
  )

  it.effect("shows no key next to a copy action whose shortcut is turned off in the settings", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        const { windowId } = yield* fake.seedWindow({ tabs: [{ url: "https://a.example/" }] })
        yield* initialize
        const spotlight = yield* connectSpotlight(windowId)

        const { results } = yield* spotlight.search("", "Actions")

        expect(
          actions(results)
            .filter(({ action }) => action._tag === "CopyUrl" || action._tag === "CopyMarkdownLink")
            .map(({ action, shortcut }) => [action._tag, shortcut]),
        ).toStrictEqual([
          ["CopyUrl", null],
          ["CopyMarkdownLink", null],
        ])
      }),
      KeyboardShortcuts.layerTest({
        assigned: { "copy-current-url": "⌃⇧C", "copy-current-url-as-markdown": "⌃⇧M" },
      }),
    ),
  )
})

describe("choosing a Spotlight command", () => {
  const seedPage = Effect.gen(function* () {
    const fake = yield* FakeBrowser
    const seeded = yield* fake.seedWindow({
      tabs: [{ url: "https://docs.example/guide", title: "Guide [draft]", active: true }],
    })
    yield* initialize
    return seeded
  })

  it.effect("choosing Copy URL copies the active tab's URL and shows a notice on that page", () =>
    inBackground(
      Effect.gen(function* () {
        const { windowId, tabIds } = yield* seedPage
        const spotlight = yield* connectSpotlight(windowId)
        const copyUrl = yield* firstOf(
          actionsOfKind("CopyUrl")((yield* spotlight.search("", "Actions")).results),
        )

        const outcome = yield* spotlight.choose(copyUrl)

        expect({
          outcome,
          written: yield* (yield* ClipboardRecorder).written,
          shown: yield* (yield* FakeScripting).functionExecutions,
        }).toStrictEqual({
          outcome: { _tag: "Succeeded" },
          written: ["https://docs.example/guide"],
          shown: [
            {
              tabId: tabIds[0],
              name: "showPageToast",
              args: [
                {
                  lang: "en",
                  dir: "ltr",
                  tone: "Done",
                  title: "Copied URL",
                  action: {
                    _tag: "Share",
                    label: "Share",
                    title: "Guide [draft]",
                    url: "https://docs.example/guide",
                  },
                },
              ],
            },
          ],
        })
      }),
    ),
  )

  it.effect("when the notice can't be shown on the page, the side panel shows it", () =>
    inBackground(
      Effect.gen(function* () {
        const { windowId, tabIds } = yield* seedPage
        yield* (yield* FakeScripting).failNextInjectionInto(tabIds[0])
        const nextNotice = yield* watchSidebarNotices(windowId)
        const spotlight = yield* connectSpotlight(windowId)
        const copyUrl = yield* firstOf(
          actionsOfKind("CopyUrl")((yield* spotlight.search("", "Actions")).results),
        )

        yield* spotlight.choose(copyUrl)

        expect(yield* nextNotice).toBe("Copied URL")
      }),
    ),
  )

  it.effect("choosing Copy URL as Markdown Link copies it as [title](URL)", () =>
    inBackground(
      Effect.gen(function* () {
        const { windowId } = yield* seedPage
        const spotlight = yield* connectSpotlight(windowId)
        const copyLink = yield* firstOf(
          actionsOfKind("CopyMarkdownLink")((yield* spotlight.search("", "Actions")).results),
        )

        yield* spotlight.choose(copyLink)

        expect(yield* (yield* ClipboardRecorder).written).toStrictEqual([
          "[Guide \\[draft\\]](https://docs.example/guide)",
        ])
      }),
    ),
  )

  it.effect("choosing Mute Tab mutes the active tab", () =>
    inBackground(
      Effect.gen(function* () {
        const { windowId, tabIds } = yield* seedPage
        const spotlight = yield* connectSpotlight(windowId)
        const mute = yield* firstOf(
          actionsOfKind("ToggleMute")((yield* spotlight.search("", "Actions")).results),
        )

        yield* spotlight.choose(mute)

        expect((yield* (yield* Tabs).get(tabIds[0])).muted).toBe(true)
      }),
    ),
  )

  it.effect("choosing Duplicate Tab adds a tab with the same page", () =>
    inBackground(
      Effect.gen(function* () {
        const { windowId } = yield* seedPage
        const spotlight = yield* connectSpotlight(windowId)
        const duplicate = yield* firstOf(
          actionsOfKind("DuplicateTab")((yield* spotlight.search("", "Actions")).results),
        )

        yield* spotlight.choose(duplicate)

        const urls = (yield* (yield* Tabs).query({ windowId })).map((tab) => tab.url)
        expect(urls).toStrictEqual([
          Option.some("https://docs.example/guide"),
          Option.some("https://docs.example/guide"),
        ])
      }),
    ),
  )

  const seedSplit = Effect.gen(function* () {
    const fake = yield* FakeBrowser
    const seeded = yield* fake.seedWindow({
      tabs: [
        { url: "https://a.example/", title: "A", split: "pair", active: true },
        { url: "https://b.example/", title: "B", split: "pair" },
      ],
    })
    yield* initialize
    return seeded
  })

  it.effect("for a tab in a split view, choosing Separate Split Tabs separates it", () =>
    inBackground(
      Effect.gen(function* () {
        const { windowId, tabIds } = yield* seedSplit
        const spotlight = yield* connectSpotlight(windowId)
        const separate = yield* firstOf(
          actionsOfKind("Unsplit")((yield* spotlight.search("", "Actions")).results),
        )

        yield* spotlight.choose(separate)

        expect((yield* (yield* Tabs).get(tabIds[0])).splitViewId).toStrictEqual(Option.none())
      }),
    ),
  )

  it.effect(
    "for a tab in a split view, choosing Reverse Split Tabs swaps its sides, the tab staying in front",
    () =>
      inBackground(
        Effect.gen(function* () {
          const { windowId } = yield* seedSplit
          const spotlight = yield* connectSpotlight(windowId)
          const reverse = yield* firstOf(
            actionsOfKind("ReverseSplit")((yield* spotlight.search("", "Actions")).results),
          )

          const outcome = yield* spotlight.choose(reverse)

          const inWindow = Array.sort(yield* (yield* Tabs).query({ windowId }), byIndex)
          expect([
            outcome,
            inWindow.map((tab) => [tab.title, tab.active, Option.isSome(tab.splitViewId)]),
          ]).toStrictEqual([
            { _tag: "Succeeded" },
            [
              [Option.some("B"), false, true],
              [Option.some("A"), true, true],
            ],
          ])
        }),
      ),
  )

  it.effect(
    "the commands on a split view are found first by their other names, in the language shown and in English",
    () =>
      inBackground(
        Effect.gen(function* () {
          const { windowId } = yield* seedSplit
          yield* (yield* SettingsRepository).update({ locale: "ja" })
          const spotlight = yield* connectSpotlight(windowId)

          const found = yield* Effect.forEach(
            ["分割解消", "unsplit", "左右反転", "swap"],
            (query) =>
              Effect.map(spotlight.search(query), ({ results }) => actions(results).at(0)?.title),
          )

          expect(found).toStrictEqual([
            "分割を解除",
            "分割を解除",
            "分割の左右を入れ替え",
            "分割の左右を入れ替え",
          ])
        }),
      ),
  )

  it.effect("choosing Open Archive has the side panel of that window show the Archive", () =>
    inBackground(
      Effect.gen(function* () {
        const { windowId } = yield* seedPage
        const nextRequest = yield* watchSidebarRequests(windowId)
        const spotlight = yield* connectSpotlight(windowId)
        const openArchive = yield* firstOf(
          actionsOfKind("OpenArchive")((yield* spotlight.search("", "Actions")).results),
        )

        const outcome = yield* spotlight.choose(openArchive)

        expect([outcome, yield* nextRequest]).toStrictEqual([{ _tag: "Succeeded" }, "Show Archive"])
      }),
    ),
  )

  it.effect(
    "choosing Open Archive with no side panel open in that window has the one opened next there show it",
    () =>
      inBackground(
        Effect.gen(function* () {
          const { windowId } = yield* seedPage
          const spotlight = yield* connectSpotlight(windowId)
          const openArchive = yield* firstOf(
            actionsOfKind("OpenArchive")((yield* spotlight.search("", "Actions")).results),
          )
          yield* spotlight.choose(openArchive)

          const nextRequest = yield* watchSidebarRequests(windowId)

          expect(yield* nextRequest).toBe("Show Archive")
        }),
      ),
  )

  it.effect("choosing Open Downloads has the side panel of that window show the downloads", () =>
    inBackground(
      Effect.gen(function* () {
        const { windowId } = yield* seedPage
        const nextRequest = yield* watchSidebarRequests(windowId)
        const spotlight = yield* connectSpotlight(windowId)
        const openDownloads = yield* firstOf(
          actionsOfKind("OpenDownloads")((yield* spotlight.search("", "Actions")).results),
        )

        const outcome = yield* spotlight.choose(openDownloads)

        expect([outcome, yield* nextRequest]).toStrictEqual([
          { _tag: "Succeeded" },
          "Show Downloads",
        ])
      }),
    ),
  )

  it.effect(
    "choosing Open Downloads with no side panel open in that window has the one opened next there show them",
    () =>
      inBackground(
        Effect.gen(function* () {
          const { windowId } = yield* seedPage
          const spotlight = yield* connectSpotlight(windowId)
          const openDownloads = yield* firstOf(
            actionsOfKind("OpenDownloads")((yield* spotlight.search("", "Actions")).results),
          )
          yield* spotlight.choose(openDownloads)

          const nextRequest = yield* watchSidebarRequests(windowId)

          expect(yield* nextRequest).toBe("Show Downloads")
        }),
      ),
  )

  it.effect("offers Toggle Sidebar as open when a side panel is open in the window", () =>
    inBackground(
      Effect.gen(function* () {
        const { windowId } = yield* seedPage
        yield* watchSidebarRequests(windowId)
        const spotlight = yield* connectSpotlight(windowId)

        const toggles = actionsOfKind("ToggleSidebar")(
          (yield* spotlight.search("", "Actions")).results,
        )

        expect(toggles.map(({ action }) => action)).toStrictEqual([
          { _tag: "ToggleSidebar", isOpen: true },
        ])
      }),
    ),
  )

  it.effect(
    "offers Toggle Sidebar as closed when no side panel is open, not taking a page in a tab for one",
    () =>
      inBackground(
        Effect.gen(function* () {
          const { windowId } = yield* seedPage
          yield* watchSidebarRequests(windowId, tabPageSender)
          const spotlight = yield* connectSpotlight(windowId)

          const toggles = actionsOfKind("ToggleSidebar")(
            (yield* spotlight.search("", "Actions")).results,
          )

          expect(toggles.map(({ action }) => action)).toStrictEqual([
            { _tag: "ToggleSidebar", isOpen: false },
          ])
        }),
      ),
  )

  it.effect("choosing Toggle Sidebar while the side panel is open asks it to close", () =>
    inBackground(
      Effect.gen(function* () {
        const { windowId } = yield* seedPage
        const nextRequest = yield* watchSidebarRequests(windowId)
        const spotlight = yield* connectSpotlight(windowId)
        const toggle = yield* firstOf(
          actionsOfKind("ToggleSidebar")((yield* spotlight.search("", "Actions")).results),
        )

        const outcome = yield* spotlight.choose(toggle)

        expect([outcome, yield* nextRequest]).toStrictEqual([{ _tag: "Succeeded" }, "Close"])
      }),
    ),
  )

  it.effect(
    "choosing Toggle Sidebar while it was closed leaves the opening to Spotlight, asking the side panel nothing",
    () =>
      inBackground(
        Effect.gen(function* () {
          const { windowId } = yield* seedPage
          const spotlight = yield* connectSpotlight(windowId)
          const toggle = yield* firstOf(
            actionsOfKind("ToggleSidebar")((yield* spotlight.search("", "Actions")).results),
          )

          const outcome = yield* spotlight.choose(toggle)
          const nextRequest = yield* watchSidebarRequests(windowId)
          const openArchive = yield* firstOf(
            actionsOfKind("OpenArchive")((yield* spotlight.search("", "Actions")).results),
          )
          yield* spotlight.choose(openArchive)

          expect([outcome, yield* nextRequest]).toStrictEqual([
            { _tag: "Succeeded" },
            "Show Archive",
          ])
        }),
      ),
  )

  it.effect("choosing to move to another Space moves the active tab to it", () =>
    inBackground(
      Effect.gen(function* () {
        const { windowId, tabIds } = yield* seedPage
        yield* run({ _tag: "CreateSpace", windowId, name: SpaceName.make("Work") })
        yield* (yield* Tabs).update(tabIds[0], { active: true })
        const spotlight = yield* connectSpotlight(windowId)
        const move = yield* firstOf(
          actionsOfKind("MoveTabToSpace")((yield* spotlight.search("", "Actions")).results),
        )

        yield* spotlight.choose(move)

        const moved = openTabs((yield* spotlight.search("guide")).results)
        expect([move.title, moved.map(({ spaceName }) => spaceName)]).toStrictEqual([
          "Move Tab to Work",
          ["Work"],
        ])
      }),
    ),
  )
})

describe("Spotlight commands for the tab, its page and its Space", () => {
  const tabUrls = (windowId: WindowId) =>
    Effect.map(
      Tabs.use((tabs) => tabs.query({ windowId })),
      (tabs) => tabs.map((tab) => Option.getOrNull(tab.url)),
    )

  const offered = Effect.fnUntraced(function* (
    spotlight: Effect.Success<ReturnType<typeof connectSpotlight>>,
    kind: Action["_tag"],
  ) {
    return yield* firstOf(actionsOfKind(kind)((yield* spotlight.search("", "Actions")).results))
  })

  const seedPages = (urls: Array.NonEmptyReadonlyArray<string>, activeIndex = 0) =>
    Effect.gen(function* () {
      const fake = yield* FakeBrowser
      const seeded = yield* fake.seedWindow({
        tabs: Array.map(urls, (url, index) => ({
          url,
          title: `Page ${index}`,
          active: index === activeIndex,
        })),
      })
      yield* initialize
      return seeded
    })

  it.effect(
    "Add to Favorites makes the tab one of the Space's Favorites, then offers taking it out",
    () =>
      inBackground(
        Effect.gen(function* () {
          const { windowId, tabIds } = yield* seedPages(["https://a.example/"])
          const spotlight = yield* connectSpotlight(windowId)

          const added = yield* spotlight.choose(yield* offered(spotlight, "ToggleFavorite"))
          const pinnedInChrome = (yield* (yield* Tabs).get(tabIds[0])).pinned
          const removing = yield* offered(spotlight, "ToggleFavorite")

          expect([added, pinnedInChrome, removing.title]).toStrictEqual([
            { _tag: "Succeeded" },
            true,
            "Remove from Favorites",
          ])
        }),
      ),
  )

  it.effect("Rename Tab gives the tab the name typed for it, and an empty name takes it back", () =>
    inBackground(
      Effect.gen(function* () {
        const { windowId, tabIds } = yield* seedPages(["https://a.example/"])
        const spotlight = yield* connectSpotlight(windowId)
        const titleOverride = Effect.map(
          KatipState.use((state) => state.workspace.get),
          (workspace) =>
            Option.getOrNull(
              Option.map(trackedTab(workspace, tabIds[0]), (tab) => tab.titleOverride),
            ),
        )
        const offeredName = (yield* offered(spotlight, "RenameTab")).action

        yield* spotlight.choose(namedCommand("RenameTab", "Reading list"))
        const renamed = yield* titleOverride
        yield* spotlight.choose(namedCommand("RenameTab", ""))

        expect([offeredName, renamed, yield* titleOverride]).toStrictEqual([
          { _tag: "RenameTab", name: "Page 0" },
          "Reading list",
          null,
        ])
      }),
    ),
  )

  it.effect("Reload Tab and Hard Reload Tab reload the tab, the latter skipping the cache", () =>
    inBackground(
      Effect.gen(function* () {
        const { windowId, tabIds } = yield* seedPages(["https://a.example/"])
        const spotlight = yield* connectSpotlight(windowId)

        yield* spotlight.choose(yield* offered(spotlight, "ReloadTab"))
        yield* spotlight.choose(yield* offered(spotlight, "HardReloadTab"))

        expect(yield* (yield* FakeTabPages).reloads).toStrictEqual([
          { tabId: tabIds[0], bypassCache: false },
          { tabId: tabIds[0], bypassCache: true },
        ])
      }),
    ),
  )

  it.effect(
    "for a pinned tab moved on from its page, Go Back to Pinned URL opens that page again",
    () =>
      inBackground(
        Effect.gen(function* () {
          const { windowId, tabIds } = yield* seedPages(["https://a.example/"])
          yield* runSidebarCommand({ _tag: "PinTab", tabId: tabIds[0] })
          yield* (yield* Tabs).update(tabIds[0], { url: "https://a.example/elsewhere" })
          const spotlight = yield* connectSpotlight(windowId)

          const outcome = yield* spotlight.choose(yield* offered(spotlight, "GoBackToPinnedUrl"))

          expect([outcome, yield* tabUrls(windowId)]).toStrictEqual([
            { _tag: "Succeeded" },
            ["https://a.example/"],
          ])
        }),
      ),
  )

  it.effect(
    "Zoom In and Zoom Out go a step of the browser's zoom at a time, and Reset Zoom goes back",
    () =>
      inBackground(
        Effect.gen(function* () {
          const { windowId, tabIds } = yield* seedPages(["https://a.example/"])
          const spotlight = yield* connectSpotlight(windowId)
          const zoom = TabPages.use((pages) => pages.zoomOf(tabIds[0]))
          const zooms: Array<number> = []

          for (const kind of ["ZoomIn", "ZoomIn", "ZoomOut", "ResetZoom"] as const) {
            yield* spotlight.choose(yield* offered(spotlight, kind))
            zooms.push(yield* zoom)
          }

          expect(zooms).toStrictEqual([1.1, 1.25, 1.1, 1])
        }),
      ),
  )

  it.effect("Move Tab to New Window moves the tab alone into a new window, in front", () =>
    inBackground(
      Effect.gen(function* () {
        const { windowId, tabIds } = yield* seedPages(["https://a.example/", "https://b.example/"])
        const spotlight = yield* connectSpotlight(windowId)

        yield* spotlight.choose(yield* offered(spotlight, "MoveTabToNewWindow"))

        const moved = yield* (yield* Tabs).get(tabIds[0])
        const focused = yield* (yield* Windows).getLastFocused
        expect([
          moved.windowId !== windowId,
          focused.id === moved.windowId,
          yield* tabUrls(windowId),
        ]).toStrictEqual([true, true, ["https://b.example/"]])
      }),
    ),
  )

  it.effect("View Page Source opens the page's source in a new tab", () =>
    inBackground(
      Effect.gen(function* () {
        const { windowId } = yield* seedPages(["https://a.example/docs"])
        const spotlight = yield* connectSpotlight(windowId)

        yield* spotlight.choose(yield* offered(spotlight, "ViewSource"))

        expect(yield* tabUrls(windowId)).toStrictEqual([
          "https://a.example/docs",
          "view-source:https://a.example/docs",
        ])
      }),
    ),
  )

  it.effect("Archive Tab keeps the tab in the archive and closes it", () =>
    inBackground(
      Effect.gen(function* () {
        const { windowId } = yield* seedPages(["https://a.example/", "https://b.example/"])
        const spotlight = yield* connectSpotlight(windowId)

        yield* spotlight.choose(yield* offered(spotlight, "ArchiveTab"))

        const archived = (yield* (yield* ArchiveRepository).list).map((entry) => entry.url)
        expect([archived, yield* tabUrls(windowId)]).toStrictEqual([
          ["https://a.example/"],
          ["https://b.example/"],
        ])
      }),
    ),
  )

  const urls = [
    "https://a.example/",
    "https://b.example/",
    "https://c.example/",
    "https://d.example/",
  ] as const

  it.effect("Close Other Tabs closes every other temporary tab", () =>
    inBackground(
      Effect.gen(function* () {
        const { windowId } = yield* seedPages(urls, 1)
        const spotlight = yield* connectSpotlight(windowId)

        yield* spotlight.choose(yield* offered(spotlight, "CloseOtherTabs"))

        expect(yield* tabUrls(windowId)).toStrictEqual(["https://b.example/"])
      }),
    ),
  )

  it.effect(
    "Close Tabs Below closes the tabs the side panel lists under it, newest on top or not",
    () =>
      inBackground(
        Effect.gen(function* () {
          const remainingWith = Effect.fnUntraced(function* (newTabsOnTop: boolean) {
            yield* (yield* SettingsRepository).update({ newTabsOnTop })
            const { windowId } = yield* seedPages(urls, 1)
            const spotlight = yield* connectSpotlight(windowId)
            yield* spotlight.choose(yield* offered(spotlight, "CloseTabsBelow"))
            return yield* tabUrls(windowId)
          })

          expect([yield* remainingWith(false), yield* remainingWith(true)]).toStrictEqual([
            ["https://a.example/", "https://b.example/"],
            ["https://b.example/", "https://c.example/", "https://d.example/"],
          ])
        }),
      ),
  )

  it.effect("Unload Other Tabs lets go of the window's other tabs, keeping the one shown", () =>
    inBackground(
      Effect.gen(function* () {
        const { windowId } = yield* seedPages(
          ["https://a.example/", "https://b.example/", "https://c.example/"],
          1,
        )
        const spotlight = yield* connectSpotlight(windowId)

        yield* spotlight.choose(yield* offered(spotlight, "UnloadOtherTabs"))

        const states = (yield* (yield* Tabs).query({ windowId })).map(
          (tab) => `${Option.getOrNull(tab.url)} ${tab.discarded ? "unloaded" : "loaded"}`,
        )
        expect(states).toStrictEqual([
          "https://a.example/ unloaded",
          "https://b.example/ loaded",
          "https://c.example/ unloaded",
        ])
      }),
    ),
  )

  const spaceNames = Effect.map(
    KatipState.use((state) => state.spaces.get),
    (all) => all.map((space) => space.name),
  )

  it.effect("Create Space makes a Space with the name typed and shows it in the window", () =>
    inBackground(
      Effect.gen(function* () {
        const { windowId } = yield* seedPages(["https://a.example/"])
        const spotlight = yield* connectSpotlight(windowId)

        yield* spotlight.choose(namedCommand("CreateSpace", "Work"))

        const state = yield* KatipState
        const shown = activeSpaceOf(yield* state.workspace.get, windowId)
        const all = yield* state.spaces.get
        const shownName = Option.map(shown, (id) => all.find((space) => space.id === id)?.name)
        expect([yield* spaceNames, Option.getOrNull(shownName)]).toStrictEqual([
          ["Home", "Work"],
          "Work",
        ])
      }),
    ),
  )

  it.effect("Rename Space renames the Space shown, and an empty name leaves it as it was", () =>
    inBackground(
      Effect.gen(function* () {
        const { windowId } = yield* seedPages(["https://a.example/"])
        const spotlight = yield* connectSpotlight(windowId)
        const offeredName = (yield* offered(spotlight, "RenameSpace")).action

        yield* spotlight.choose(namedCommand("RenameSpace", "Office"))
        const renamed = yield* spaceNames
        const outcome = yield* spotlight.choose(namedCommand("RenameSpace", " "))

        expect([offeredName, renamed, outcome, yield* spaceNames]).toStrictEqual([
          { _tag: "RenameSpace", name: "Home" },
          ["Office"],
          { _tag: "Succeeded" },
          ["Office"],
        ])
      }),
    ),
  )

  it.effect("Edit Space Theme has the side panel of that window open the theme editor", () =>
    inBackground(
      Effect.gen(function* () {
        const { windowId } = yield* seedPages(["https://a.example/"])
        const nextRequest = yield* watchSidebarRequests(windowId)
        const spotlight = yield* connectSpotlight(windowId)

        const outcome = yield* spotlight.choose(yield* offered(spotlight, "EditSpaceTheme"))

        expect([outcome, yield* nextRequest]).toStrictEqual([
          { _tag: "Succeeded" },
          "Show SpaceTheme",
        ])
      }),
    ),
  )
})

describe("Spotlight screenshots", () => {
  const seedPage = Effect.gen(function* () {
    const fake = yield* FakeBrowser
    const seeded = yield* fake.seedWindow({
      tabs: [{ url: "https://docs.example/guide", title: "Guide: draft", active: true }],
    })
    yield* initialize
    return seeded
  })

  const screenshotCommand = (kind: "TakeScreenshot" | "TakeFullPageScreenshot") =>
    Effect.gen(function* () {
      const { windowId, tabIds } = yield* seedPage
      const spotlight = yield* connectSpotlight(windowId)
      const command = yield* firstOf(
        actionsOfKind(kind)((yield* spotlight.search("", "Actions")).results),
      )
      return { windowId, tabId: tabIds[0], spotlight, command }
    })

  const ranInPage = Effect.map(
    FakeScripting.use((fake) => fake.functionExecutions),
    (executions) => executions.map(({ name, args }) => ({ name, args })),
  )

  const toldOnPage = Effect.flatMap(
    eventually(
      Effect.map(ranInPage, (ran) =>
        Array.findFirst(ran, ({ name }) => name === "showScreenshotToast"),
      ),
    ),
    ({ args }) => Effect.succeed(args[0] as ScreenshotNotice),
  )
  const mediaTabsIn = (windowId: WindowId) =>
    Effect.map(
      Tabs.use((tabs) => tabs.query({ windowId })),
      (all) =>
        all
          .map((tab) => `${Option.getOrNull(tab.url)}${tab.active ? " active" : ""}`)
          .filter((url) => url.includes("/media/")),
    )

  /** Chooses the command, and tells what Spotlight would of copying the screenshot it gets. */
  const takeAndTell = Effect.fnUntraced(function* (
    taken: Effect.Success<ReturnType<typeof screenshotCommand>>,
    copied: (picture: string | null) => boolean | null,
  ) {
    const outcome = yield* taken.spotlight.choose(taken.command)
    if (outcome._tag !== "ScreenshotKept") return yield* Effect.die(outcome)
    yield* taken.spotlight.tellCopied(outcome.tabId, outcome.mediaId, copied(outcome.picture))
    return outcome
  })

  it.live(
    "Take Screenshot keeps a picture of the screen in the media and gives it to Spotlight to copy, then tells of it on the page, with a button to edit it",
    () =>
      inBackground(
        Effect.gen(function* () {
          const taken = yield* screenshotCommand("TakeScreenshot")

          const outcome = yield* takeAndTell(taken, () => true)

          const notice = yield* toldOnPage
          const kept = yield* (yield* MediaLibrary).list
          expect([
            { ...outcome, picture: outcome.picture?.slice(0, "data:image/png".length) },
            kept.map(({ kind, title, pageUrl, width, height, edit }) => ({
              kind,
              title,
              pageUrl,
              width,
              height,
              edit,
            })),
            { ...notice, picture: notice.picture.slice(0, "data:image/png".length) },
            yield* mediaTabsIn(taken.windowId),
          ]).toStrictEqual([
            {
              _tag: "ScreenshotKept",
              tabId: taken.tabId,
              mediaId: kept[0]?.id,
              picture: "data:image/png",
            },
            [
              {
                kind: "Screenshot",
                title: "Guide: draft",
                pageUrl: "https://docs.example/guide",
                ...SCREENSHOT_SIZE,
                edit: uneditedMedia,
              },
            ],
            {
              lang: "en",
              dir: "ltr",
              picture: "data:image/png",
              title: "Took a screenshot",
              status: "Copied to the clipboard",
              isAlert: false,
              edit: {
                label: "Edit",
                portName: PAGE_NOTICE_PORT_NAME,
                message: { _tag: "EditMedia", mediaId: kept[0]?.id },
              },
            },
            [],
          ])
        }),
      ),
  )

  it.live("Take Screenshot says on the page when Spotlight couldn't copy the screenshot", () =>
    inBackground(
      Effect.gen(function* () {
        yield* takeAndTell(yield* screenshotCommand("TakeScreenshot"), () => false)

        const { status, isAlert } = yield* toldOnPage
        expect([status, isAlert]).toStrictEqual(["Couldn’t copy it to the clipboard", true])
      }),
    ),
  )

  it.live(
    "Take Screenshot gives Spotlight nothing to copy when copying is turned off, saying where it's kept",
    () =>
      inBackground(
        Effect.gen(function* () {
          const taken = yield* screenshotCommand("TakeScreenshot")
          yield* (yield* SettingsRepository).update({ copyScreenshots: false })

          const outcome = yield* takeAndTell(taken, (picture) => (picture === null ? null : true))

          const { status, isAlert } = yield* toldOnPage
          expect([outcome.picture, status, isAlert]).toStrictEqual([null, "Kept in Media", false])
        }),
      ),
  )

  it.live("Take Screenshot opens the screenshot to edit in a new tab when that's turned on", () =>
    inBackground(
      Effect.gen(function* () {
        const taken = yield* screenshotCommand("TakeScreenshot")
        yield* (yield* SettingsRepository).update({ openScreenshotsToEdit: true })

        yield* takeAndTell(taken, () => true)

        const [kept] = yield* (yield* MediaLibrary).list
        expect(
          yield* eventually(
            Effect.map(
              mediaTabsIn(taken.windowId),
              Option.liftPredicate((all) => all.length > 0),
            ),
          ),
        ).toStrictEqual([`chrome-extension://katip-test/media/index.html#${kept?.id} active`])
      }),
    ),
  )

  it.effect("Open Media opens the media page, or brings forward the one open in the window", () =>
    inBackground(
      Effect.gen(function* () {
        const { windowId, spotlight } = yield* screenshotCommand("TakeScreenshot")
        const openMedia = yield* firstOf(
          actionsOfKind("OpenMedia")((yield* spotlight.search("", "Actions")).results),
        )
        const tabs = yield* Tabs
        const mediaTabs = Effect.map(tabs.query({ windowId }), (all) =>
          all
            .map((tab) => `${Option.getOrNull(tab.url)}${tab.active ? " active" : ""}`)
            .filter((url) => url.includes("/media/")),
        )

        yield* spotlight.choose(openMedia)
        const opened = yield* mediaTabs
        const [page] = yield* tabs.query({ windowId })
        if (page !== undefined) yield* tabs.update(page.id, { active: true })
        yield* spotlight.choose(openMedia)

        expect([opened, yield* mediaTabs]).toStrictEqual([
          ["chrome-extension://katip-test/media/index.html active"],
          ["chrome-extension://katip-test/media/index.html active"],
        ])
      }),
    ),
  )

  it.effect(
    "Take Screenshot keeps what's told of the page, the browser and the computer, and what the page tells of itself",
    () =>
      inBackground(
        Effect.gen(function* () {
          const { spotlight, command } = yield* screenshotCommand("TakeScreenshot")
          yield* (yield* FakeScripting).answer("readPageFacts", {
            description: "How to set Katip up",
            language: "ja",
            colorScheme: "Dark",
            viewport: { width: 1280, height: 720 },
            pixelRatio: 2,
            scroll: { top: 400, height: 3000 },
            canonicalUrl: "https://docs.example/guide/setup",
            siteName: "Katip Docs",
            author: "Mina Sato",
            publishedAt: "2026-12-01",
            text: {
              selected: "Spaces",
              visible: "Setting Katip up\nSpaces keep each project's tabs apart",
              top: "Spaces keep each project's tabs apart",
              links: [{ text: "Download", href: "https://docs.example/download" }],
            },
          })

          yield* spotlight.choose(command)

          const [kept] = yield* (yield* MediaLibrary).list
          expect(kept?.context).toStrictEqual({
            favIconUrl: null,
            description: "How to set Katip up",
            language: "ja",
            colorScheme: "Dark",
            viewport: { width: 1280, height: 720 },
            pixelRatio: 2,
            zoom: 1,
            scroll: { top: 400, height: 3000 },
            window: { width: 1280, height: 800, state: "normal" },
            browser: null,
            system: "mac arm64",
            locale: expect.any(String),
            timeZone: expect.any(String),
            spaceName: "Home",
            canonicalUrl: "https://docs.example/guide/setup",
            siteName: "Katip Docs",
            author: "Mina Sato",
            publishedAt: "2026-12-01",
            selectedText: "Spaces",
            visibleText: "Setting Katip up\nSpaces keep each project's tabs apart",
            topText: "Spaces keep each project's tabs apart",
            links: [{ text: "Download", href: "https://docs.example/download" }],
            fileSize: 24,
          })
        }),
      ),
  )

  it.effect("Take Screenshot doesn't ask the page for its text when that's turned off", () =>
    inBackground(
      Effect.gen(function* () {
        const { spotlight, command } = yield* screenshotCommand("TakeScreenshot")
        yield* (yield* SettingsRepository).update({ keepPageTextWithScreenshots: false })

        yield* spotlight.choose(command)

        expect((yield* ranInPage)[0]).toStrictEqual({ name: "readPageFacts", args: [false] })
      }),
    ),
  )

  it.effect(
    "Take Screenshot keeps the screenshot without what the page tells, where Katip can't ask it",
    () =>
      inBackground(
        Effect.gen(function* () {
          const { spotlight, command } = yield* screenshotCommand("TakeScreenshot")

          yield* spotlight.choose(command)

          const [kept] = yield* (yield* MediaLibrary).list
          expect([
            kept?.context?.description,
            kept?.context?.viewport,
            kept?.context?.zoom,
          ]).toStrictEqual([null, null, 1])
        }),
      ),
  )

  it.effect("Take Screenshot says it couldn't when the media can't keep the picture", () =>
    inBackground(
      Effect.gen(function* () {
        const { spotlight, command } = yield* screenshotCommand("TakeScreenshot")
        yield* (yield* FakeMediaStore).breakDown

        const outcome = yield* spotlight.choose(command)

        expect(outcome).toStrictEqual({ _tag: "Failed", reason: "Couldn’t take a screenshot" })
      }),
    ),
  )

  it.effect("Take Screenshot says how to let Katip picture a page it may not", () =>
    inBackground(
      Effect.gen(function* () {
        const { windowId, spotlight, command } = yield* screenshotCommand("TakeScreenshot")
        yield* (yield* FakeTabCapture).refuse(windowId)

        const outcome = yield* spotlight.choose(command)

        expect([outcome, yield* ranInPage]).toStrictEqual([
          {
            _tag: "Failed",
            reason:
              "To take a screenshot of this page, open the Command Palette with its keyboard shortcut, or choose Picture Every Page in the tab switcher",
          },
          [],
        ])
      }),
    ),
  )

  it.effect(
    "Take Full-Page Screenshot lets Spotlight close at once, then saves the whole page and says so",
    () =>
      inBackground(
        Effect.gen(function* () {
          const { windowId, tabId, spotlight, command } =
            yield* screenshotCommand("TakeFullPageScreenshot")

          const outcome = yield* spotlight.choose(command)
          const executions = yield* eventually(
            Effect.map(ranInPage, (ran) => Option.liftPredicate(ran, (all) => all.length >= 3)),
          )

          expect([
            outcome,
            yield* (yield* FakeTabCapture).screenshots,
            executions.map(({ name }) => name),
            executions[1]?.args[0],
            (executions[2]?.args[0] as { title: string } | undefined)?.title,
          ]).toStrictEqual([
            { _tag: "Succeeded" },
            [{ _tag: "FullPage", tabId, windowId }],
            ["reachPage", "downloadFromPage", "showPageToast"],
            `data:image/png;base64,tab-${tabId}-full-page`,
            "Saved a full-page screenshot",
          ])
        }),
      ),
  )

  it.effect(
    "Take Full-Page Screenshot says how to let Katip into a page it may not, taking nothing",
    () =>
      inBackground(
        Effect.gen(function* () {
          const { tabId, spotlight, command } = yield* screenshotCommand("TakeFullPageScreenshot")
          yield* (yield* FakeScripting).failNextInjectionInto(tabId)

          const outcome = yield* spotlight.choose(command)

          expect([outcome._tag, yield* (yield* FakeTabCapture).screenshots]).toStrictEqual([
            "Failed",
            [],
          ])
        }),
      ),
  )
})

describe("Spotlight split mode", () => {
  const seedTabs = Effect.gen(function* () {
    const fake = yield* FakeBrowser
    const seeded = yield* fake.seedWindow({
      tabs: [
        { url: "https://calendar.example/", title: "Calendar tab", pinned: true },
        { url: "https://alpha.example/", title: "Alpha tab", active: true },
        { url: "https://beta.example/", title: "Beta tab" },
        { url: "https://gamma.example/", title: "Gamma tab" },
      ],
      focused: true,
    })
    yield* fake.seedWindow({ tabs: [{ url: "https://delta.example/", title: "Delta tab" }] })
    yield* initialize
    return seeded
  })

  const tabsInOrder = (windowId: WindowId) =>
    Effect.map(
      Tabs.use((tabs) => tabs.query({ windowId })),
      (inWindow) =>
        Array.sort(inWindow, byIndex).map((tab) => [
          Option.getOrElse(tab.url, () => ""),
          tab.active,
          Option.isSome(tab.splitViewId),
        ]),
    )

  it.effect(
    "lists the tabs of the window that can be shown beside the active one, leaving out the active tab, Favorites and tabs of other windows",
    () =>
      inBackground(
        Effect.gen(function* () {
          const { windowId } = yield* seedTabs
          const spotlight = yield* connectSpotlight(windowId)

          const listed = yield* Effect.forEach(["", "tab"], (query) =>
            Effect.map(spotlight.search(query, "Split"), ({ results }) =>
              openTabs(results).map(({ title }) => title),
            ),
          )

          expect(listed.map((titles) => titles.toSorted())).toStrictEqual([
            ["Beta tab", "Gamma tab"],
            ["Beta tab", "Gamma tab"],
          ])
        }),
      ),
  )

  it.effect("finds no commands or Spaces, which can't be shown beside a tab", () =>
    inBackground(
      Effect.gen(function* () {
        const { windowId } = yield* seedTabs
        const spotlight = yield* connectSpotlight(windowId)

        const found = yield* Effect.forEach(["duplicate", "home"], (query) =>
          Effect.map(spotlight.search(query, "Split"), ({ results }) =>
            results.map(({ _tag }) => _tag),
          ),
        )

        expect(found).toStrictEqual([["SearchWeb"], ["SearchWeb"]])
      }),
    ),
  )

  it.effect("a typed address opens on the right of the active tab, split with it and shown", () =>
    inBackground(
      Effect.gen(function* () {
        const { windowId } = yield* seedTabs
        const spotlight = yield* connectSpotlight(windowId)

        const outcome = yield* spotlight.choose(
          { _tag: "OpenUrl", url: "https://new.example/" },
          "SplitView",
        )

        expect([outcome, yield* tabsInOrder(windowId)]).toStrictEqual([
          { _tag: "Succeeded" },
          [
            ["https://calendar.example/", false, false],
            ["https://alpha.example/", false, true],
            ["https://new.example/", true, true],
            ["https://beta.example/", false, false],
            ["https://gamma.example/", false, false],
          ],
        ])
      }),
    ),
  )

  it.effect("the page opened beside the active tab joins the Space shown in the window", () =>
    inBackground(
      Effect.gen(function* () {
        const { windowId } = yield* seedTabs
        yield* run({ _tag: "CreateSpace", windowId, name: SpaceName.make("Work") })
        const [work] = (yield* KatipState.use((state) => state.spaces.get)).filter(
          (space) => space.name === "Work",
        )
        yield* run({
          _tag: "SwitchSpace",
          windowId,
          spaceId: work?.id ?? (yield* Effect.die("no Space")),
        })
        const spotlight = yield* connectSpotlight(windowId)

        yield* spotlight.choose({ _tag: "OpenUrl", url: "https://new.example/" }, "SplitView")

        const { results } = yield* spotlight.search("new.example")
        expect(openTabs(results).map(({ spaceName }) => spaceName)).toStrictEqual(["Work"])
      }),
    ),
  )

  it.effect(
    "an open tab chosen moves to the right of the active tab, split with it and shown",
    () =>
      inBackground(
        Effect.gen(function* () {
          const { windowId, tabIds } = yield* seedTabs
          const spotlight = yield* connectSpotlight(windowId)
          const [gamma] = openTabs((yield* spotlight.search("gamma", "Split")).results)

          const outcome = yield* spotlight.choose(
            gamma ?? (yield* Effect.die("no result")),
            "SplitView",
          )

          expect([outcome, gamma?.tabId === tabIds[3], yield* tabsInOrder(windowId)]).toStrictEqual(
            [
              { _tag: "Succeeded" },
              true,
              [
                ["https://calendar.example/", false, false],
                ["https://alpha.example/", false, true],
                ["https://gamma.example/", true, true],
                ["https://beta.example/", false, false],
              ],
            ],
          )
        }),
      ),
  )

  it.effect("a web search opens on the right of the active tab, split with it and shown", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        const { windowId } = yield* fake.seedWindow({
          tabs: [{ url: "https://alpha.example/", active: true }],
        })
        yield* initialize
        const spotlight = yield* connectSpotlight(windowId)

        yield* spotlight.choose({ _tag: "SearchWeb", query: "effect ts" }, "SplitView")

        expect(yield* tabsInOrder(windowId)).toStrictEqual([
          ["https://alpha.example/", false, true],
          [fakeSearchUrl("effect ts"), true, true],
        ])
      }),
    ),
  )

  it.effect("when the active tab is already in a split view, opens nothing and says why", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        const { windowId } = yield* fake.seedWindow({
          tabs: [
            { url: "https://a.example/", split: "pair", active: true },
            { url: "https://b.example/", split: "pair" },
          ],
        })
        yield* initialize
        const spotlight = yield* connectSpotlight(windowId)

        const outcome = yield* spotlight.choose(
          { _tag: "OpenUrl", url: "https://new.example/" },
          "SplitView",
        )

        expect([outcome, (yield* tabsInOrder(windowId)).length]).toStrictEqual([
          { _tag: "Failed", reason: "This tab is already in a split view" },
          2,
        ])
      }),
    ),
  )
})

describe("Spotlight history results", () => {
  const seedHistory = Effect.gen(function* () {
    const fake = yield* FakeBrowser
    const { windowId } = yield* fake.seedWindow({
      tabs: [{ url: "https://katip.example/open", title: "Katip open page" }],
    })
    yield* (yield* FakeHistory).seed([
      { url: "https://katip.example/open", title: "Katip open page", lastVisitedAt: 300 },
      { url: "https://katip.example/docs", title: "Katip docs", lastVisitedAt: 200 },
    ])
    yield* initialize
    return windowId
  })

  it.effect(
    "with the history permission, browsing history pages matching the input are listed too",
    () =>
      inBackground(
        Effect.gen(function* () {
          const windowId = yield* seedHistory
          yield* (yield* FakePermissions).grantPermissions(["history"])
          const spotlight = yield* connectSpotlight(windowId)

          const { results } = yield* spotlight.search("katip")

          expect(histories(results)).toStrictEqual([
            {
              _tag: "History",
              title: "Katip docs",
              url: "https://katip.example/docs",
              lastVisitedAt: 200,
            },
          ])
        }),
      ),
  )

  it.effect("leaves out history with the same URL as an open tab", () =>
    inBackground(
      Effect.gen(function* () {
        const windowId = yield* seedHistory
        yield* (yield* FakePermissions).grantPermissions(["history"])
        const spotlight = yield* connectSpotlight(windowId)

        const { results } = yield* spotlight.search("open page")

        expect([openTabs(results).length, histories(results)]).toStrictEqual([1, []])
      }),
    ),
  )

  it.effect("without the history permission, doesn't read the browsing history", () =>
    inBackground(
      Effect.gen(function* () {
        const windowId = yield* seedHistory
        const spotlight = yield* connectSpotlight(windowId)

        const { results } = yield* spotlight.search("katip")

        expect([histories(results), yield* (yield* FakeHistory).searches]).toStrictEqual([[], []])
      }),
    ),
  )

  it.effect("with no input, reads the history of the last week, before anything is typed", () =>
    inBackground(
      Effect.gen(function* () {
        const windowId = yield* seedHistory
        yield* (yield* FakePermissions).grantPermissions(["history"])
        const spotlight = yield* connectSpotlight(windowId)

        yield* spotlight.search("")
        for (let turn = 0; turn < 10; turn++) yield* Effect.yieldNow

        expect(yield* (yield* FakeHistory).searches).toMatchObject([
          { text: "", startTime: -7 * 24 * 60 * 60 * 1000 },
        ])
      }),
    ),
  )

  it.effect("reads the pages visited in the last week once for all that is typed", () =>
    inBackground(
      Effect.gen(function* () {
        const windowId = yield* seedHistory
        yield* (yield* FakePermissions).grantPermissions(["history"])
        const spotlight = yield* connectSpotlight(windowId)

        const found = [
          yield* spotlight.search("k"),
          yield* spotlight.search("ka"),
          yield* spotlight.search("katip"),
        ].map(({ results }) => histories(results).map(({ url }) => url))

        expect([
          found,
          (yield* (yield* FakeHistory).searches).map(({ text }) => text),
        ]).toStrictEqual([
          [
            ["https://katip.example/docs"],
            ["https://katip.example/docs"],
            ["https://katip.example/docs"],
          ],
          [""],
        ])
      }),
    ),
  )

  it.effect(
    "opened over a window, reads the history of the last week before Spotlight connects, and not again",
    () =>
      inBackground(
        Effect.gen(function* () {
          const windowId = yield* seedHistory
          yield* (yield* FakePermissions).grantPermissions(["history"])

          yield* openSpotlight(windowId)
          for (let turn = 0; turn < 10; turn++) yield* Effect.yieldNow
          const readBeforeConnecting = yield* (yield* FakeHistory).searches
          const spotlight = yield* connectSpotlight(windowId)
          yield* spotlight.search("")
          const { results } = yield* spotlight.search("katip")

          expect([
            readBeforeConnecting.map(({ text, startTime }) => [text, startTime]),
            histories(results).map(({ url }) => url),
            (yield* (yield* FakeHistory).searches).length,
          ]).toStrictEqual([[["", -7 * 24 * 60 * 60 * 1000]], ["https://katip.example/docs"], 1])
        }),
      ),
  )

  it.effect("leaves out pages visited over a week ago, which history mode finds", () =>
    inBackground(
      Effect.gen(function* () {
        const windowId = yield* seedHistory
        yield* (yield* FakePermissions).grantPermissions(["history"])
        yield* TestClock.adjust("8 days")
        const spotlight = yield* connectSpotlight(windowId)

        const usual = yield* spotlight.search("katip docs")
        const historyMode = yield* spotlight.search("katip docs", "History")

        expect([histories(usual.results), histories(historyMode.results)]).toStrictEqual([
          [],
          [
            {
              _tag: "History",
              title: "Katip docs",
              url: "https://katip.example/docs",
              lastVisitedAt: 200,
            },
          ],
        ])
      }),
    ),
  )

  it.effect("choosing a history page opens it in the calling window's current Space", () =>
    inBackground(
      Effect.gen(function* () {
        const windowId = yield* seedHistory
        yield* (yield* FakePermissions).grantPermissions(["history"])
        const spotlight = yield* connectSpotlight(windowId)
        const page = yield* firstOf(histories((yield* spotlight.search("docs")).results))

        yield* spotlight.choose(page)

        const opened = openTabs((yield* spotlight.search("katip.example/docs")).results)
        expect(opened.map(({ url, spaceName }) => [url, spaceName])).toStrictEqual([
          ["https://katip.example/docs", "Home"],
        ])
      }),
    ),
  )
})

describe("Spotlight history mode", () => {
  const seedHistory = Effect.gen(function* () {
    const fake = yield* FakeBrowser
    const { windowId } = yield* fake.seedWindow({
      tabs: [{ url: "https://katip.example/open", title: "Katip open page" }],
    })
    yield* (yield* FakeHistory).seed([
      { url: "https://katip.example/open", title: "Katip open page", lastVisitedAt: 300 },
      { url: "https://katip.example/docs", title: "Katip documentation", lastVisitedAt: 200 },
      { url: "https://news.example/", title: "Morning news", lastVisitedAt: 100 },
    ])
    yield* initialize
    yield* (yield* FakePermissions).grantPermissions(["history"])
    return windowId
  })

  const urlsOf = (results: ReadonlyArray<SpotlightResult>) =>
    results.map((result) => ("url" in result ? `${result._tag} ${result.url}` : result._tag))

  it.effect(
    "searching the history lists browsing history alone, the pages of open tabs included",
    () =>
      inBackground(
        Effect.gen(function* () {
          const windowId = yield* seedHistory
          const spotlight = yield* connectSpotlight(windowId)

          const { results } = yield* spotlight.search("katip", "History")

          expect(urlsOf(results)).toStrictEqual([
            "History https://katip.example/open",
            "History https://katip.example/docs",
          ])
        }),
      ),
  )

  it.effect("finds a page by a word of its title typed with a typo", () =>
    inBackground(
      Effect.gen(function* () {
        const windowId = yield* seedHistory
        const spotlight = yield* connectSpotlight(windowId)

        const { results } = yield* spotlight.search("documantation", "History")

        expect(urlsOf(results)).toStrictEqual(["History https://katip.example/docs"])
      }),
    ),
  )

  it.effect("with no input, lists the pages visited most recently first", () =>
    inBackground(
      Effect.gen(function* () {
        const windowId = yield* seedHistory
        const spotlight = yield* connectSpotlight(windowId)

        const { results } = yield* spotlight.search("", "History")

        expect(urlsOf(results)).toStrictEqual([
          "History https://katip.example/open",
          "History https://katip.example/docs",
          "History https://news.example/",
        ])
      }),
    ),
  )

  it.effect("finds a page visited before the thousands visited since, when typed as it is", () =>
    inBackground(
      Effect.gen(function* () {
        const windowId = yield* seedHistory
        yield* (yield* FakeHistory).seed(
          Array.makeBy(5000, (n) => ({
            url: `https://recent.example/${n}`,
            title: `Recent page ${n}`,
            lastVisitedAt: 1000 + n,
          })),
        )
        const spotlight = yield* connectSpotlight(windowId)

        const { results } = yield* spotlight.search("morning news", "History")

        expect(urlsOf(results)).toStrictEqual(["History https://news.example/"])
      }),
    ),
  )

  it.effect(
    "reads the history once for all that is typed in one Spotlight, searching it itself",
    () =>
      inBackground(
        Effect.gen(function* () {
          const windowId = yield* seedHistory
          const spotlight = yield* connectSpotlight(windowId)

          yield* spotlight.search("", "History")
          yield* spotlight.search("k", "History")
          yield* spotlight.search("ka", "History")

          const searches = yield* (yield* FakeHistory).searches
          const read = searches.map(({ startTime, maxResults }) => `${startTime} ${maxResults}`)
          expect([searches.every(({ text }) => text === ""), new Set(read).size]).toStrictEqual([
            true,
            read.length,
          ])
        }),
      ),
  )

  it.effect("a Spotlight opened later finds the pages visited since the last one", () =>
    inBackground(
      Effect.gen(function* () {
        const windowId = yield* seedHistory
        yield* (yield* connectSpotlight(windowId)).search("", "History")
        yield* (yield* FakeHistory).seed([
          { url: "https://later.example/", title: "Visited later", lastVisitedAt: 400 },
        ])

        const { results } = yield* (yield* connectSpotlight(windowId)).search("", "History")

        expect(urlsOf(results)[0]).toBe("History https://later.example/")
      }),
    ),
  )

  it.effect(
    "without the history permission, offers turning history search on instead, reading no history",
    () =>
      inBackground(
        Effect.gen(function* () {
          const fake = yield* FakeBrowser
          const { windowId } = yield* fake.seedWindow({ tabs: [{ url: "https://a.example/" }] })
          yield* initialize
          const spotlight = yield* connectSpotlight(windowId)

          const { results } = yield* spotlight.search("katip", "History")

          expect([results, yield* (yield* FakeHistory).searches]).toStrictEqual([
            [{ _tag: "TurnOnHistorySearch" }],
            [],
          ])
        }),
      ),
  )

  it.effect(
    "choosing to turn history search on opens the settings where it's turned on, in the calling window",
    () =>
      inBackground(
        Effect.gen(function* () {
          const fake = yield* FakeBrowser
          const { windowId } = yield* fake.seedWindow({ tabs: [{ url: "https://a.example/" }] })
          yield* initialize
          const spotlight = yield* connectSpotlight(windowId)

          const outcome = yield* spotlight.choose({ _tag: "TurnOnHistorySearch" })

          const opened = (yield* (yield* Tabs).query({ windowId, active: true })).map((tab) =>
            Option.getOrNull(tab.url),
          )
          expect([outcome, opened]).toStrictEqual([
            { _tag: "Succeeded" },
            ["chrome-extension://katip-test/options/index.html#spotlight"],
          ])
        }),
      ),
  )
})

describe("Spotlight and files on this computer", () => {
  const tabUrlsOf = (windowId: WindowId) =>
    Effect.map(
      Tabs.use((tabs) => tabs.query({ windowId })),
      (tabs) => tabs.map((tab) => Option.getOrNull(tab.url)),
    )

  it.effect("a path typed is opened as a file, with the spaces in its names kept", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        const { windowId } = yield* fake.seedWindow({ tabs: [{ url: "https://a.example/" }] })
        yield* initialize
        yield* (yield* FakePermissions).allowFileUrls(true)
        const spotlight = yield* connectSpotlight(windowId)

        const { results } = yield* spotlight.search("/Users/me/My Notes/a.html")

        expect(results[0]).toStrictEqual({
          _tag: "OpenUrl",
          url: "file:///Users/me/My%20Notes/a.html",
        })
      }),
    ),
  )

  it.effect(
    "while the browser doesn't let Katip open file URLs, a file typed is offered as allowing them instead",
    () =>
      inBackground(
        Effect.gen(function* () {
          const fake = yield* FakeBrowser
          const { windowId } = yield* fake.seedWindow({ tabs: [{ url: "https://a.example/" }] })
          yield* initialize
          const spotlight = yield* connectSpotlight(windowId)

          const typed = yield* spotlight.search("file:///Users/me/a.html")
          const inSplitMode = yield* spotlight.search("/Users/me/a.html", "Split")

          expect([typed.results[0], inSplitMode.results[0]]).toStrictEqual([
            { _tag: "AllowFileUrls" },
            { _tag: "AllowFileUrls" },
          ])
        }),
      ),
  )

  it.effect(
    "choosing to allow file URLs opens Katip's page among the browser's extensions, in the calling window",
    () =>
      inBackground(
        Effect.gen(function* () {
          const fake = yield* FakeBrowser
          const { windowId } = yield* fake.seedWindow({ tabs: [{ url: "https://a.example/" }] })
          yield* initialize
          const spotlight = yield* connectSpotlight(windowId)

          const outcome = yield* spotlight.choose({ _tag: "AllowFileUrls" })

          const opened = (yield* (yield* Tabs).query({ windowId, active: true })).map((tab) =>
            Option.getOrNull(tab.url),
          )
          expect([outcome, opened]).toStrictEqual([
            { _tag: "Succeeded" },
            ["chrome://extensions/?id=katip-test"],
          ])
        }),
      ),
  )

  it.effect(
    "a file from the history, chosen while the browser doesn't let Katip open file URLs, says how to allow it and opens nothing",
    () =>
      inBackground(
        Effect.gen(function* () {
          const fake = yield* FakeBrowser
          const { windowId } = yield* fake.seedWindow({ tabs: [{ url: "https://a.example/" }] })
          yield* initialize
          const spotlight = yield* connectSpotlight(windowId)

          const outcome = yield* spotlight.choose({
            _tag: "History",
            title: "a.html",
            url: "file:///Users/me/a.html",
            lastVisitedAt: 0,
          })

          expect([outcome, yield* tabUrlsOf(windowId)]).toStrictEqual([
            {
              _tag: "Failed",
              reason: "To open files, allow access to file URLs in Katip's extension settings",
            },
            ["https://a.example/"],
          ])
        }),
      ),
  )

  it.effect("a file from the history opens once the browser lets Katip open file URLs", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        const { windowId } = yield* fake.seedWindow({ tabs: [{ url: "https://a.example/" }] })
        yield* initialize
        yield* (yield* FakePermissions).allowFileUrls(true)
        const spotlight = yield* connectSpotlight(windowId)

        const outcome = yield* spotlight.choose({
          _tag: "History",
          title: "a.html",
          url: "file:///Users/me/a.html",
          lastVisitedAt: 0,
        })

        expect([outcome, yield* tabUrlsOf(windowId)]).toStrictEqual([
          { _tag: "Succeeded" },
          ["https://a.example/", "file:///Users/me/a.html"],
        ])
      }),
    ),
  )
})

describe("Spotlight site commands", () => {
  const siteCommands = ofTag("SiteCommand")

  it.effect("a normal search finds a site command by its title", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        const { windowId } = yield* fake.seedWindow({ tabs: [{}] })
        yield* initialize
        const spotlight = yield* connectSpotlight(windowId)

        const { results } = yield* spotlight.search("linear")

        expect(siteCommands(results)).toStrictEqual([
          {
            _tag: "SiteCommand",
            title: "New Linear Issue",
            url: "https://linear.new",
            keyword: null,
            searches: false,
            iconPageUrl: "https://linear.app/",
          },
        ])
      }),
    ),
  )

  it.effect("a site command removed in the settings is no longer offered", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        const { windowId } = yield* fake.seedWindow({ tabs: [{}] })
        yield* initialize
        yield* (yield* SiteCommands).update((list) =>
          withCommandRemoved(list, { _tag: "Default", id: "linear-issue" }),
        )
        const spotlight = yield* connectSpotlight(windowId)

        const { results } = yield* spotlight.search("linear")

        expect(siteCommands(results)).toStrictEqual([])
      }),
    ),
  )

  it.effect("choosing a site command opens its page in a new tab of the calling window", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        const { windowId } = yield* fake.seedWindow({ tabs: [{}] })
        yield* initialize
        const spotlight = yield* connectSpotlight(windowId)
        const command = yield* firstOf(siteCommands((yield* spotlight.search("linear")).results))

        yield* spotlight.choose(command)

        const [active] = yield* (yield* Tabs).query({ windowId, active: true })
        expect(active?.url).toStrictEqual(Option.some("https://linear.new"))
      }),
    ),
  )
})

describe("Spotlight bangs", () => {
  const siteSearches = ofTag("SiteSearch")
  const suggestions = ofTag("BangSuggestion")

  const bundleBangs = FakeHttp.use((http) =>
    http.route(bundledBangsUrl, () =>
      Effect.succeed(
        httpResponse(
          200,
          JSON.stringify([
            ["GitHub", ["gh", "github"], "https://github.com/search?q=%s"],
            ["GitLab", ["gl", "gitlab"], "https://gitlab.com/search?search=%s"],
          ]),
        ),
      ),
    ),
  )

  const addCommand = (keyword: string, url: string) =>
    SiteCommands.use((commands) =>
      commands.update((list) =>
        withCommandAdded(list, {
          id: SiteCommandId.make(keyword),
          title: CommandTitle.make(`Search ${keyword}`),
          url: CommandUrl.make(url),
          keyword: CommandKeyword.make(keyword),
        }),
      ),
    )

  const spotlightOverOneWindow = Effect.gen(function* () {
    const { windowId } = yield* (yield* FakeBrowser).seedWindow({ tabs: [{}] })
    yield* initialize
    return { windowId, spotlight: yield* connectSpotlight(windowId) }
  })

  it.effect("a bang typed before or after the query puts a search of its site first", () =>
    inBackground(
      Effect.gen(function* () {
        yield* bundleBangs
        const { spotlight } = yield* spotlightOverOneWindow

        const before = (yield* spotlight.search("!gh effect ts")).results
        const after = (yield* spotlight.search("effect ts !gh")).results

        const githubSearch: SpotlightResult = {
          _tag: "SiteSearch",
          siteName: "GitHub",
          trigger: "gh",
          query: "effect ts",
          url: "https://github.com/search?q=effect+ts",
          iconPageUrl: "https://github.com/",
        }
        expect([before[0], after[0]]).toStrictEqual([githubSearch, githubSearch])
      }),
    ),
  )

  it.effect(
    "a trigger being typed is followed by the bangs it can become, the commands in the list first",
    () =>
      inBackground(
        Effect.gen(function* () {
          yield* bundleBangs
          yield* addCommand("gitea", "https://gitea.example/search?q=%s")
          const { spotlight } = yield* spotlightOverOneWindow

          const { results } = yield* spotlight.search("!g")

          expect(
            suggestions(results).map(({ siteName, trigger }) => [siteName, trigger]),
          ).toStrictEqual([
            ["Search gitea", "gitea"],
            ["GitHub", "gh"],
            ["GitLab", "gl"],
          ])
        }),
      ),
  )

  it.effect("a ! alone offers the commands in the list that have a keyword, and nothing else", () =>
    inBackground(
      Effect.gen(function* () {
        yield* bundleBangs
        yield* addCommand("lin", "https://linear.app/search?q=%s")
        const { spotlight } = yield* spotlightOverOneWindow

        const { results } = yield* spotlight.search("!")

        expect(results.map((result) => result._tag)).toStrictEqual(["BangSuggestion"])
        expect(suggestions(results).map(({ trigger }) => trigger)).toStrictEqual(["lin"])
      }),
    ),
  )

  it.effect("a trigger typed in command mode is followed by the bangs it can become too", () =>
    inBackground(
      Effect.gen(function* () {
        yield* bundleBangs
        const { spotlight } = yield* spotlightOverOneWindow

        const { results } = yield* spotlight.search("!g", "Actions")

        expect(suggestions(results).map(({ trigger }) => trigger)).toStrictEqual(["gh", "gl"])
      }),
    ),
  )

  it.effect(
    "in a site's mode, the search finds the site's search alone, not the tabs or the web search",
    () =>
      inBackground(
        Effect.gen(function* () {
          yield* bundleBangs
          const { windowId } = yield* (yield* FakeBrowser).seedWindow({
            tabs: [{ url: "https://notes.example/katip", title: "katip notes" }],
          })
          yield* initialize
          const spotlight = yield* connectSpotlight(windowId)

          const { results } = yield* spotlight.search("!gh katip", "Site")

          expect(results.map((result) => result._tag)).toStrictEqual(["SiteSearch"])
        }),
      ),
  )

  it.effect("with bangs turned off in the settings, the bundled bangs do nothing", () =>
    inBackground(
      Effect.gen(function* () {
        yield* bundleBangs
        yield* (yield* SettingsRepository).update({ bangs: false })
        const { spotlight } = yield* spotlightOverOneWindow

        const { results } = yield* spotlight.search("!gh katip")

        expect([...siteSearches(results), ...suggestions(results)]).toStrictEqual([])
      }),
    ),
  )

  it.effect("a command's keyword is a bang of its own, even with bangs turned off", () =>
    inBackground(
      Effect.gen(function* () {
        yield* (yield* SettingsRepository).update({ bangs: false })
        yield* addCommand("lin", "https://linear.app/search?q=%s")
        const { spotlight } = yield* spotlightOverOneWindow

        const { results } = yield* spotlight.search("!lin login bug")

        expect(siteSearches(results).map(({ siteName, url }) => [siteName, url])).toStrictEqual([
          ["Search lin", "https://linear.app/search?q=login+bug"],
        ])
      }),
    ),
  )

  it.effect("a command's keyword takes the place of the same trigger in the bundled bangs", () =>
    inBackground(
      Effect.gen(function* () {
        yield* bundleBangs
        yield* addCommand("gh", "https://github.example/search?q=%s")
        const { spotlight } = yield* spotlightOverOneWindow

        const { results } = yield* spotlight.search("!gh katip")

        expect(siteSearches(results).map(({ url }) => url)).toStrictEqual([
          "https://github.example/search?q=katip",
        ])
      }),
    ),
  )

  it.effect("a search without a ! doesn't read the bundled bangs", () =>
    inBackground(
      Effect.gen(function* () {
        yield* bundleBangs
        const { spotlight } = yield* spotlightOverOneWindow

        yield* spotlight.search("katip")

        expect(yield* (yield* FakeHttp).requests).toStrictEqual([])
      }),
    ),
  )

  it.effect("when the bundled bangs can't be read, a command's keyword still works", () =>
    inBackground(
      Effect.gen(function* () {
        yield* addCommand("lin", "https://linear.app/search?q=%s")
        const { spotlight } = yield* spotlightOverOneWindow

        const { results } = yield* spotlight.search("!lin bug")

        expect(siteSearches(results).map(({ url }) => url)).toStrictEqual([
          "https://linear.app/search?q=bug",
        ])
      }),
    ),
  )

  it.effect("choosing a site search opens its page in a new tab of the calling window", () =>
    inBackground(
      Effect.gen(function* () {
        yield* bundleBangs
        const { windowId, spotlight } = yield* spotlightOverOneWindow
        const search = yield* firstOf(siteSearches((yield* spotlight.search("!gh katip")).results))

        yield* spotlight.choose(search)

        const [active] = yield* (yield* Tabs).query({ windowId, active: true })
        expect(active?.url).toStrictEqual(Option.some("https://github.com/search?q=katip"))
      }),
    ),
  )
})
