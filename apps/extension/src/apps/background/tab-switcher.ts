import {
  Array,
  Context,
  Deferred,
  Effect,
  Fiber,
  Layer,
  Option,
  Order,
  Ref,
  Schema,
  Stream,
} from "effect"
import { SettingsRepository } from "#modules/settings"
import {
  type BrowserPort,
  type BrowserTab,
  Tabs,
  type TabId,
  type WindowBounds,
  type WindowId,
  Windows,
} from "#platform/browser"
import { KeyboardShortcuts } from "#platform/keyboard-shortcuts"
import { Permissions } from "#platform/permissions"
import { TabCapture } from "#platform/tab-capture"
import {
  SPOTLIGHT_PAGE_PATH,
  type SwitcherTab,
  TAB_SWITCHER_PAGE_PATH,
  TabSwitcherClientMessage,
  tabSwitcherOpeningOf,
  tabSwitcherPageUrl,
  TabSwitcherServerMessage,
} from "#protocol"
import { ExtensionInfo } from "./extension-info"
import { activeSpaceTheme } from "./spotlight-results"
import { urlOf } from "./tab-admission"
import { TabPreviews } from "./tab-previews"

/** The access that lets Katip picture any page, not only the one a shortcut is pressed on. */
export const EVERY_PAGE = "<all_urls>"

// The switcher leaves this much of the calling window showing around it, and grows no larger than
// a grid of four columns and three rows of tabs needs
const MARGIN = 48
const MAX_WIDTH = 1200
const MAX_HEIGHT = 780
const MIN_WIDTH = 480
const MIN_HEIGHT = 320

/** Where the tab switcher's window goes over a window at `caller`: centered, a margin inside it. */
export const tabSwitcherBoundsOver = (caller: WindowBounds): WindowBounds => {
  const width = Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, caller.width - MARGIN * 2))
  const height = Math.max(MIN_HEIGHT, Math.min(MAX_HEIGHT, caller.height - MARGIN * 2))
  return {
    left: caller.left + Math.round((caller.width - width) / 2),
    top: caller.top + Math.round((caller.height - height) / 2),
    width,
    height,
  }
}

const isPageOf = (path: string, extensionOrigin: string) => (url: string) =>
  url.startsWith(new URL(path, extensionOrigin).href)

// A page picturing these would picture Katip's own windows floating over the page instead
const isKatipPopup = (extensionOrigin: string) => (url: string) =>
  isPageOf(SPOTLIGHT_PAGE_PATH, extensionOrigin)(url) ||
  isPageOf(TAB_SWITCHER_PAGE_PATH, extensionOrigin)(url)

/** The tabs in the order the switcher shows them: the most recently used first. */
export const inSwitcherOrder = (
  tabs: ReadonlyArray<BrowserTab>,
  callerWindowId: WindowId,
): ReadonlyArray<BrowserTab> => {
  // Not left to when each was last used alone: the active tab of every window was used when it
  // became active, and the one shown in the calling window is the one left from
  const isLeftFrom = (tab: BrowserTab) => tab.active && tab.windowId === callerWindowId
  return Array.sort(
    tabs,
    Order.combine(
      Order.mapInput(Order.Boolean, (tab: BrowserTab) => !isLeftFrom(tab)),
      Order.mapInput(Order.flip(Order.Number), (tab: BrowserTab) =>
        Option.getOrElse(tab.lastAccessed, () => 0),
      ),
    ),
  )
}

/** Whether Katip may picture every page as it is seen. */
export const picturesEveryPage = Permissions.use((permissions) =>
  permissions.containsOrigin(EVERY_PAGE),
).pipe(Effect.orElseSucceed(() => false))

/**
 * Pictures the page of `tab`, as long as it's the one shown in its window, and returns the
 * picture. Failing to, as without access to the page, keeps whatever picture it had.
 */
export const pictureShownTab = Effect.fnUntraced(
  function* (tab: { readonly id: TabId; readonly windowId: WindowId }) {
    const image = yield* (yield* TabCapture).captureVisible(tab.windowId)
    // What's pictured is the tab active by the time Chrome takes it, which may have changed since
    const [shown] = yield* (yield* Tabs).query({ windowId: tab.windowId, active: true })
    if (shown?.id !== tab.id) return Option.none<string>()
    yield* (yield* TabPreviews).save(tab.id, image)
    return Option.some(image)
  },
  Effect.catch((error) =>
    Effect.as(Effect.logDebug("Couldn't picture a tab", error), Option.none<string>()),
  ),
)

// Chrome draws a tab that has just come to the front over a moment, and the picture would
// otherwise be of the page half drawn
const SETTLE = "400 millis"

/**
 * Pictures the page of `tab` once it has been in front for a moment, when Katip may picture every
 * page. Does nothing for a tab another one replaced in front by then.
 */
const pictureOnceSettled = Effect.fnUntraced(
  function* (tab: { readonly id: TabId; readonly windowId: WindowId }) {
    yield* Effect.sleep(SETTLE)
    if (!(yield* picturesEveryPage)) return
    const { origin } = yield* ExtensionInfo
    const shown = yield* (yield* Tabs).get(tab.id).pipe(Effect.option)
    if (Option.isNone(shown) || !shown.value.active || isKatipPopup(origin)(urlOf(shown.value))) {
      return
    }
    yield* pictureShownTab(tab)
  },
  (effect) => Effect.ignore(effect),
)

// More than a switcher of the largest size shows: the pictures of tabs further down would be read
// and sent only to go unused
const PREVIEWS_SENT = 24

// Chrome keeps the two tabs of a split view next to each other, the left one first
const splitOf = (tab: BrowserTab, tabs: ReadonlyArray<BrowserTab>): SwitcherTab["split"] => {
  if (Option.isNone(tab.splitViewId)) return null
  const id = tab.splitViewId.value
  const partner = tabs.find(
    (other) => other.id !== tab.id && Option.contains(other.splitViewId, id),
  )
  return partner === undefined ? null : { id, side: tab.index < partner.index ? "Left" : "Right" }
}

const switcherTabsOver = Effect.fnUntraced(function* (callerWindowId: WindowId) {
  const { origin } = yield* ExtensionInfo
  const normalWindows = new Set(
    (yield* (yield* Windows).getAll)
      .filter((window) => Option.contains(window.type, "normal"))
      .map((window) => window.id),
  )
  const tabs = inSwitcherOrder(
    (yield* (yield* Tabs).query({})).filter(
      (tab) => normalWindows.has(tab.windowId) && !isKatipPopup(origin)(urlOf(tab)),
    ),
    callerWindowId,
  )
  const previews = yield* (yield* TabPreviews).previewsOf(
    tabs.slice(0, PREVIEWS_SENT).map((tab) => tab.id),
  )
  return tabs.map((tab): SwitcherTab => ({
    tabId: tab.id,
    windowId: tab.windowId,
    title: Option.getOrElse(tab.title, () => urlOf(tab)),
    url: urlOf(tab),
    preview: previews.get(tab.id) ?? null,
    split: splitOf(tab, tabs),
  }))
})

const decodeClientMessage = Schema.decodeUnknownEffect(TabSwitcherClientMessage)
const encodeServerMessage = Schema.encodeEffect(TabSwitcherServerMessage)

// A reply only fails to send once the switcher has closed, so a failed reply is dropped
const reply = (port: BrowserPort, message: TabSwitcherServerMessage) =>
  encodeServerMessage(message).pipe(
    Effect.orDie,
    Effect.flatMap((encoded) => port.post(encoded)),
    Effect.ignore,
  )

/** A picture of the page of a tab, as a JPEG data URL. */
export interface TabPicture {
  readonly tabId: TabId
  readonly image: string
}

export class TabSwitcherHub extends Context.Service<
  TabSwitcherHub,
  {
    /**
     * Serves a tab switcher's connection until it disconnects: sends it the tabs, then switches to
     * each tab it chooses.
     *
     * @param switchTo - Brings the chosen tab to the front. Failures must be handled inside it.
     */
    serve<R>(
      port: BrowserPort,
      switchTo: (tabId: TabId) => Effect.Effect<void, never, R>,
    ): Effect.Effect<void, never, R>
    /** Moves the selection of every open switcher on to the next tab. */
    readonly advance: Effect.Effect<void>
    /**
     * Runs `picturing` on its own, and sends what it pictured to the next switcher to connect once
     * it's done, for the switcher to draw behind its tabs.
     */
    picture<R>(
      picturing: Effect.Effect<Option.Option<TabPicture>, never, R>,
    ): Effect.Effect<void, never, R>
    /**
     * Pictures the page of `tab` once it has been in front for a moment, when Katip may picture
     * every page, in place of any picture of its window still waiting to be taken.
     */
    pictureWhenSettled(tab: {
      readonly id: TabId
      readonly windowId: WindowId
    }): Effect.Effect<void>
  }
>()("katip/background/TabSwitcherHub") {
  static readonly layer = Layer.effect(
    TabSwitcherHub,
    Effect.gen(function* () {
      // The services listing the tabs needs are captured here, so serve requires only what
      // switchTo does
      const listContext = yield* Effect.context<
        Effect.Services<ReturnType<typeof switcherTabsOver>> | Permissions
      >()
      const pictureContext =
        yield* Effect.context<Effect.Services<ReturnType<typeof pictureOnceSettled>>>()
      // Chrome takes at most two pictures a second, so with tabs switched faster than that, the
      // pictures waiting would come out of a tab already left, and be thrown away
      const waitingPictures = yield* Ref.make<ReadonlyMap<WindowId, Fiber.Fiber<void>>>(new Map())
      const ports = yield* Ref.make<ReadonlySet<BrowserPort>>(new Set())
      const picturing = yield* Ref.make<
        Option.Option<Deferred.Deferred<Option.Option<TabPicture>>>
      >(Option.none())

      const picture = <R>(effect: Effect.Effect<Option.Option<TabPicture>, never, R>) =>
        Effect.gen(function* () {
          const done = yield* Deferred.make<Option.Option<TabPicture>>()
          yield* Ref.set(picturing, Option.some(done))
          yield* Effect.forkDetach(Deferred.into(effect, done))
        })

      // Sent after the tabs rather than waited for before them: Chrome can take a while to picture
      // a page, more so with a picture taken just before, and the switcher would show nothing
      // until then
      const sendPicture = (
        port: BrowserPort,
        pending: Deferred.Deferred<Option.Option<TabPicture>>,
      ) =>
        Effect.flatMap(Deferred.await(pending), (pictured) =>
          Option.match(pictured, {
            onNone: () => Effect.void,
            onSome: ({ tabId, image }) => reply(port, { _tag: "Pictured", tabId, image }),
          }),
        )

      const serve = <R>(
        port: BrowserPort,
        switchTo: (tabId: TabId) => Effect.Effect<void, never, R>,
      ) =>
        Effect.gen(function* () {
          const opening = Option.flatMap(port.sender, (sender) =>
            Option.flatMap(sender.url, tabSwitcherOpeningOf),
          )
          if (Option.isNone(opening)) return yield* port.disconnect
          // Taken by the switcher that connects: one opened later without a picture of its own
          // would otherwise draw this one's page behind its tabs
          const pending = yield* Ref.getAndSet(picturing, Option.none())
          const tabs = yield* switcherTabsOver(opening.value.callerWindowId).pipe(
            Effect.provideContext(listContext),
            Effect.catchCause((cause) =>
              Effect.as(Effect.logWarning("Couldn't list the tabs to switch to", cause), []),
            ),
          )
          const everyPage = yield* picturesEveryPage.pipe(Effect.provideContext(listContext))
          yield* reply(port, { _tag: "Tabs", tabs, picturesEveryPage: everyPage })
          yield* Ref.update(ports, (all) => new Set([...all, port]))
          if (Option.isSome(pending)) yield* Effect.forkChild(sendPicture(port, pending.value))
          yield* port.messages.pipe(
            Stream.runForEach((raw) =>
              Effect.flatMap(Effect.option(decodeClientMessage(raw)), (message) =>
                Option.match(message, {
                  onNone: () => Effect.void,
                  onSome: ({ tabId }) =>
                    Effect.andThen(switchTo(tabId), reply(port, { _tag: "Chosen" })),
                }),
              ),
            ),
          )
        }).pipe(
          Effect.ensuring(
            Ref.update(ports, (all) => new Set([...all].filter((open) => open !== port))),
          ),
        )

      const advance = Effect.flatMap(Ref.get(ports), (all) =>
        Effect.forEach(all, (port) => reply(port, { _tag: "Advance" }), { discard: true }),
      )

      const pictureWhenSettled = (tab: { readonly id: TabId; readonly windowId: WindowId }) =>
        Effect.gen(function* () {
          const waiting = (yield* Ref.get(waitingPictures)).get(tab.windowId)
          if (waiting !== undefined) yield* Fiber.interrupt(waiting)
          const fiber = yield* Effect.forkDetach(
            pictureOnceSettled(tab).pipe(Effect.provideContext(pictureContext)),
          )
          yield* Ref.update(waitingPictures, (all) => new Map(all).set(tab.windowId, fiber))
        })

      return TabSwitcherHub.of({ serve, advance, picture, pictureWhenSettled })
    }),
  )
}

/** Brings `tabId` to the front, in its own window. Does nothing for a tab closed meanwhile. */
export const switchToTab = (tabId: TabId) =>
  Effect.gen(function* () {
    const tab = yield* (yield* Tabs).update(tabId, { active: true })
    yield* (yield* Windows).update(tab.windowId, { focused: true })
  }).pipe(Effect.catch((error) => Effect.logWarning("Couldn't switch to the chosen tab", error)))

/**
 * Opens the tab switcher over the window of `activeTab`, the tab the shortcut was pressed on, and
 * pictures that tab's page as it goes.
 *
 * @remarks
 * Pressed again while the switcher is open, the shortcut moves its selection on instead, as
 * Alt+Tab does. Never opens over a window without Spaces (popups and devtools).
 * On macOS it opens behind the calling window, and the page brings it to the front once it has
 * drawn its first frame.
 */
export const openTabSwitcher = Effect.fn("openTabSwitcher")(function* (
  activeTab: Option.Option<BrowserTab>,
) {
  const windows = yield* Windows
  const hub = yield* TabSwitcherHub
  const { origin } = yield* ExtensionInfo
  const opened = Array.findFirst(yield* (yield* Tabs).query({}), (tab) =>
    isPageOf(TAB_SWITCHER_PAGE_PATH, origin)(urlOf(tab)),
  )
  if (Option.isSome(opened)) {
    yield* hub.advance
    yield* windows.update(opened.value.windowId, { focused: true })
    return
  }
  const callerWindowId = Option.isSome(activeTab)
    ? activeTab.value.windowId
    : (yield* windows.getLastFocused).id
  const caller = yield* windows.get(callerWindowId)
  if (!Option.contains(caller.type, "normal")) return
  // The shortcut lets Katip picture the page it was pressed on, whatever access it has, and it is
  // still the page shown until the switcher is
  if (Option.isSome(activeTab)) {
    const tabId = activeTab.value.id
    yield* hub.picture(
      Effect.map(
        pictureShownTab(activeTab.value),
        Option.map((image): TabPicture => ({ tabId, image })),
      ),
    )
  }
  const { locale } = yield* (yield* SettingsRepository).get
  // Not opened in front on macOS, for the reason Spotlight isn't (see spotlight-window.ts)
  const opensBehind = yield* (yield* KeyboardShortcuts).isMac.pipe(
    Effect.orElseSucceed(() => false),
  )
  yield* windows.create({
    url: tabSwitcherPageUrl(origin, {
      callerWindowId,
      spaceTheme: yield* activeSpaceTheme(callerWindowId),
      locale,
    }),
    type: "popup",
    focused: !opensBehind,
    ...Option.getOrElse(Option.map(caller.bounds, tabSwitcherBoundsOver), () => ({})),
  })
})
