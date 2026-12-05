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
import {
  ClientMessage,
  RequestId,
  ServerMessage,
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
import { runSidebarCommand } from "./sidebar-commands"
import { SidebarHub } from "./sidebar-hub"
import { runSpotlightChoice } from "./spotlight-choice"
import { SpotlightHub } from "./spotlight-hub"
import { openSpotlight } from "./spotlight-window"
import bundledBangsUrl from "../../modules/bangs/data/bangs.json?url"
import { byIndex } from "./temporary-order"
import { backgroundTestLayer } from "./testing/background-harness"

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
  yield* Effect.forkScoped(hub.serve(server, runSpotlightChoice))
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

  return { search, choose, pictured }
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
            (yield* SpotlightHub).serve(server, () =>
              Effect.as(choiceMayFinish.await, { _tag: "Succeeded" } as const),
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
        yield* Effect.forkScoped((yield* SpotlightHub).serve(server, runSpotlightChoice))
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

  // The search goes on until the test lets its results show, as a real one does over the network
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
    "a web search's new tab comes to the front only once its results show, after its window",
    () =>
      inBackground(
        Effect.gen(function* () {
          const fake = yield* FakeBrowser
          const { windowId } = yield* fake.seedWindow({ tabs: [{}] })
          const other = yield* fake.seedWindow({ tabs: [{}] })
          yield* initialize
          yield* (yield* Windows).update(other.windowId, { focused: true })
          const { tabId, choosing } = yield* searchingUntilShown(windowId)

          yield* TestClock.adjust("1 second")
          expect((yield* (yield* Tabs).get(tabId)).active).toBe(false)

          yield* fake.takeEmittedEvents
          yield* fake.updatePage(tabId, { url: fakeSearchUrl("effect ts"), status: "loading" })
          yield* TestClock.adjust("50 millis")
          yield* Fiber.join(choosing)
          expect((yield* (yield* Tabs).get(tabId)).active).toBe(true)
          const order = (yield* fake.takeEmittedEvents).flatMap((event) =>
            event._tag === "WindowFocusChanged" || event._tag === "TabActivated"
              ? [event._tag]
              : [],
          )
          expect(order).toStrictEqual(["WindowFocusChanged", "TabActivated"])
        }),
      ),
  )

  it.effect("a web search's new tab comes to the front anyway when its results take long", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        const { windowId } = yield* fake.seedWindow({ tabs: [{}] })
        yield* initialize
        const { tabId, choosing } = yield* searchingUntilShown(windowId)

        yield* TestClock.adjust("2 seconds")
        yield* Fiber.join(choosing)

        expect((yield* (yield* Tabs).get(tabId)).active).toBe(true)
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
            "Pin Tab",
            "Duplicate Tab",
            "Split with New Tab",
            "Close Tab",
            "Mute Tab",
            "Close All Temporary Tabs",
            "Toggle Sidebar",
            "Open Archive",
            "Open Downloads",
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
            .slice(0, 4)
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

  it.effect(
    "choosing Split with New Tab splits the active tab with a new tab on its right, shown",
    () =>
      inBackground(
        Effect.gen(function* () {
          const { windowId, tabIds } = yield* seedPage
          const spotlight = yield* connectSpotlight(windowId)
          const split = yield* firstOf(
            actionsOfKind("SplitWithNewTab")((yield* spotlight.search("", "Actions")).results),
          )

          yield* spotlight.choose(split)

          const inWindow = Array.sort(yield* (yield* Tabs).query({ windowId }), byIndex)
          const splitViewId = inWindow[0]?.splitViewId ?? Option.none()
          expect(Option.isSome(splitViewId)).toBe(true)
          expect(
            inWindow.map((tab) => [tab.id === tabIds[0], tab.active, tab.splitViewId]),
          ).toStrictEqual([
            [true, false, splitViewId],
            [false, true, splitViewId],
          ])
        }),
      ),
  )

  it.effect("for a tab in a split view, choosing Separate Split Tabs separates it", () =>
    inBackground(
      Effect.gen(function* () {
        const { windowId, tabIds } = yield* seedPage
        const spotlight = yield* connectSpotlight(windowId)
        const split = yield* firstOf(
          actionsOfKind("SplitWithNewTab")((yield* spotlight.search("", "Actions")).results),
        )
        yield* spotlight.choose(split)
        const separate = yield* firstOf(
          actionsOfKind("Unsplit")((yield* spotlight.search("", "Actions")).results),
        )

        yield* spotlight.choose(separate)

        expect((yield* (yield* Tabs).get(tabIds[0])).splitViewId).toStrictEqual(Option.none())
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
