import { Array, Clock, Effect, Match, Option, Schema } from "effect"
import { favoriteOfTab } from "#modules/favorites"
import { type Action, nextZoom } from "#modules/actions"
import { SettingsRepository } from "#modules/settings"
import { SpaceName } from "#modules/space"
import { isFileUrl } from "#modules/spotlight"
import { activeSpaceOf, assignTab, trackedTab } from "#modules/workspace"
import {
  type BrowserTab,
  type SplitViewId,
  Tabs,
  type TabId,
  WebSearch,
  type WindowId,
  Windows,
} from "#platform/browser"
import { Permissions } from "#platform/permissions"
import { TabPages } from "#platform/tab-pages"
import {
  historySearchSettingsUrl,
  type SidebarCommand,
  type SidebarPanel,
  type SpotlightOutcome,
  type SpotlightResult,
  type SpotlightTarget,
} from "#protocol"
import { otherTemporaryTabs, temporaryTabsBelow } from "../sidepanel/logic/temporary-closing"
import { copyTabWithNotice, type CopyFormat } from "./copy-tab"
import { ExtensionInfo } from "./extension-info"
import { KatipState } from "./katip-state"
import { showMediaPage } from "./media-page"
import { canScrollPage, takeFullPageScreenshot, takeScreenshot } from "./screenshots"
import { runSidebarCommand } from "./sidebar-commands"
import { SidebarHub } from "./sidebar-hub"
import { buildSidebarView } from "./sidebar-view-source"
import { urlOf } from "./tab-admission"
import { currentTranslator, translate } from "./translation"

const succeeded: SpotlightOutcome = { _tag: "Succeeded" }

const focusWindow = (windowId: WindowId) =>
  Windows.use((windows) => windows.update(windowId, { focused: true }))

const finishInCaller = (callerWindowId: WindowId) =>
  Effect.as(focusWindow(callerWindowId), succeeded)

const activateTab = Effect.fnUntraced(function* (tabId: TabId) {
  const tab = yield* (yield* Tabs).update(tabId, { active: true })
  yield* focusWindow(tab.windowId)
  return succeeded
})

// Runs the side panel's command rather than its own logic, so pins open and Spaces switch by the
// same rules as from the side panel
const runAsSidebarCommand = Effect.fnUntraced(function* (
  callerWindowId: WindowId,
  command: SidebarCommand,
) {
  const outcome = yield* runSidebarCommand(command)
  if (outcome._tag === "Failed") return outcome satisfies SpotlightOutcome
  yield* focusWindow(callerWindowId)
  return succeeded
})

// Not left to the handling of the creation event, which also places the tab: by then the active
// Space may have changed, and the tab belongs in the Space active when it was opened
const openTabInActiveSpace = Effect.fnUntraced(function* (
  callerWindowId: WindowId,
  url: Option.Option<string>,
  options: { readonly active?: boolean; readonly splitWithTabId?: TabId } = {},
) {
  const state = yield* KatipState
  const tab = yield* (yield* Tabs).create({
    windowId: callerWindowId,
    active: options.active ?? true,
    ...(options.splitWithTabId !== undefined && { splitWithTabId: options.splitWithTabId }),
    ...Option.match(url, { onNone: () => ({}), onSome: (value) => ({ url: value }) }),
  })
  const activeSpaceId = activeSpaceOf(yield* state.workspace.get, callerWindowId)
  if (Option.isSome(activeSpaceId)) {
    const now = yield* Clock.currentTimeMillis
    yield* state.workspace.update((workspace) =>
      assignTab(workspace, tab.id, activeSpaceId.value, now),
    )
  }
  return tab
})

const activeTabOf = (windowId: WindowId) =>
  Tabs.use((tabs) =>
    Effect.map(tabs.query({ windowId, active: true }), (active) => Option.fromNullishOr(active[0])),
  )

/**
 * The tab a page or search chosen with `target` opens in: the active tab of the caller's window
 * for `CurrentTab`, or a new tab in its active Space.
 */
const tabToOpenIn = Effect.fnUntraced(function* (
  callerWindowId: WindowId,
  target: Exclude<SpotlightTarget, "SplitView">,
  url: Option.Option<string>,
) {
  const current = target === "CurrentTab" ? yield* activeTabOf(callerWindowId) : Option.none()
  if (Option.isNone(current)) return yield* openTabInActiveSpace(callerWindowId, url)
  if (Option.isSome(url)) {
    yield* (yield* Tabs).update(current.value.id, { url: url.value })
  }
  return current.value
})

const failed = (reason: string): SpotlightOutcome => ({ _tag: "Failed", reason })

const onActiveTab = Effect.fnUntraced(function* <E, R>(
  callerWindowId: WindowId,
  run: (tab: BrowserTab) => Effect.Effect<SpotlightOutcome, E, R>,
) {
  const [activeTab] = yield* (yield* Tabs).query({ windowId: callerWindowId, active: true })
  if (activeTab === undefined) return failed(yield* translate("background.tab.noTarget"))
  return yield* run(activeTab)
})

const besideActiveTab = <E, R>(
  callerWindowId: WindowId,
  open: (shown: BrowserTab) => Effect.Effect<SpotlightOutcome, E, R>,
) =>
  onActiveTab(callerWindowId, (shown) =>
    Effect.gen(function* () {
      // Not left to Chrome, which refuses to split a pinned tab, as a Favorite is open, or a tab
      // already split, with a reason that says nothing to the reader
      if (shown.pinned) return failed(yield* translate("background.split.withFavorite"))
      if (Option.isSome(shown.splitViewId)) {
        return failed(yield* translate("background.split.alreadySplit"))
      }
      return yield* open(shown)
    }),
  )

// Not left to fail as other pages do, with a reason that says nothing: the switch that lets these
// open is the reader's to turn, so the reason names it
const deniedFileUrl = (url: string) =>
  isFileUrl(url)
    ? Permissions.use((permissions) => permissions.allowsFileUrls).pipe(
        Effect.map((allowed) => !allowed),
        Effect.orElseSucceed(() => false),
      )
    : Effect.succeed(false)

const openUrl = Effect.fnUntraced(function* (
  callerWindowId: WindowId,
  url: string,
  target: SpotlightTarget,
) {
  if (yield* deniedFileUrl(url)) return failed(yield* translate("background.spotlight.fileUrlsOff"))
  if (target === "SplitView") {
    return yield* besideActiveTab(callerWindowId, (shown) =>
      Effect.andThen(
        openTabInActiveSpace(callerWindowId, Option.some(url), { splitWithTabId: shown.id }),
        finishInCaller(callerWindowId),
      ),
    )
  }
  yield* tabToOpenIn(callerWindowId, target, Option.some(url))
  return yield* finishInCaller(callerWindowId)
})

// Not searched in a new tab page: brought forward on one, Brave puts the focus in its address bar,
// and it stayed there once the results came in, so what was typed next went there, not into the
// page. Nor held back until its results show, which kept Spotlight up for as long as the search
// engine took to answer. Nor opened in front, which keeps the blank page in its history
const searchInNewTab = Effect.fnUntraced(function* (
  callerWindowId: WindowId,
  query: string,
  splitWithTabId?: TabId,
) {
  const tab = yield* openTabInActiveSpace(callerWindowId, Option.some("about:blank"), {
    active: false,
    ...(splitWithTabId !== undefined && { splitWithTabId }),
  })
  yield* (yield* WebSearch).query(query, tab.id)
  yield* focusWindow(callerWindowId)
  yield* (yield* Tabs).update(tab.id, { active: true })
  return succeeded
})

const searchWeb = Effect.fnUntraced(function* (
  callerWindowId: WindowId,
  query: string,
  target: SpotlightTarget,
) {
  if (target === "SplitView") {
    return yield* besideActiveTab(callerWindowId, (shown) =>
      searchInNewTab(callerWindowId, query, shown.id),
    )
  }
  const current = target === "CurrentTab" ? yield* activeTabOf(callerWindowId) : Option.none()
  if (Option.isNone(current)) return yield* searchInNewTab(callerWindowId, query)
  yield* (yield* WebSearch).query(query, current.value.id)
  return yield* finishInCaller(callerWindowId)
})

const openHistorySearchSettings = Effect.fnUntraced(function* (callerWindowId: WindowId) {
  const { origin } = yield* ExtensionInfo
  yield* (yield* Tabs).create({
    windowId: callerWindowId,
    active: true,
    url: historySearchSettingsUrl(origin),
  })
  yield* focusWindow(callerWindowId)
  return succeeded
})

const openBrowserPageOfKatip = Effect.fnUntraced(function* (callerWindowId: WindowId) {
  const { browserPageUrl } = yield* ExtensionInfo
  yield* (yield* Tabs).create({ windowId: callerWindowId, active: true, url: browserPageUrl })
  yield* focusWindow(callerWindowId)
  return succeeded
})

const showPanelIn = (callerWindowId: WindowId, panel: SidebarPanel) =>
  Effect.andThen(
    SidebarHub.use((hub) => hub.showPanel(callerWindowId, panel)),
    finishInCaller(callerWindowId),
  )

const copyActiveTab = (callerWindowId: WindowId, format: CopyFormat) =>
  onActiveTab(callerWindowId, (tab) =>
    Effect.gen(function* () {
      if (yield* copyTabWithNotice(tab, format)) return yield* finishInCaller(callerWindowId)
      return failed((yield* currentTranslator).t("actions.copyFailed"))
    }),
  )

const togglePinOf = Effect.fnUntraced(function* (callerWindowId: WindowId, tab: BrowserTab) {
  const tracked = trackedTab(yield* (yield* KatipState).workspace.get, tab.id)
  const isPinned = Option.exists(tracked, ({ pinned }) => pinned !== null)
  return yield* runAsSidebarCommand(
    callerWindowId,
    isPinned ? { _tag: "UnpinTab", tabId: tab.id } : { _tag: "PinTab", tabId: tab.id },
  )
})

const closeTemporaryTabs = Effect.fnUntraced(function* (callerWindowId: WindowId) {
  const spaceId = activeSpaceOf(yield* (yield* KatipState).workspace.get, callerWindowId)
  if (Option.isNone(spaceId)) {
    return failed(yield* translate("background.spotlight.noActiveSpace"))
  }
  return yield* runAsSidebarCommand(callerWindowId, {
    _tag: "CloseTemporaryTabs",
    windowId: callerWindowId,
    spaceId: spaceId.value,
  })
})

const toggleFavoriteOf = Effect.fnUntraced(function* (callerWindowId: WindowId, tab: BrowserTab) {
  const state = yield* KatipState
  const favoriteId = favoriteOfTab(yield* state.favoriteTabs.get, tab.id)
  if (Option.isSome(favoriteId)) {
    return yield* runAsSidebarCommand(callerWindowId, {
      _tag: "RemoveFavorite",
      favoriteId: favoriteId.value,
    })
  }
  const spaceId = activeSpaceOf(yield* state.workspace.get, callerWindowId)
  if (Option.isNone(spaceId)) return failed(yield* translate("background.spotlight.noActiveSpace"))
  return yield* runAsSidebarCommand(callerWindowId, {
    _tag: "AddToFavorites",
    tabId: tab.id,
    spaceId: spaceId.value,
  })
})

const closeTemporaryTabsOf = Effect.fnUntraced(function* (
  callerWindowId: WindowId,
  tab: BrowserTab,
  which: "Others" | "Below",
) {
  const view = yield* buildSidebarView(callerWindowId)
  const entries = Option.match(
    Option.flatMap(view, (shown) =>
      Array.findFirst(shown.spaces, (space) => space.id === shown.activeSpaceId),
    ),
    { onNone: () => [], onSome: (space) => space.temporaryEntries },
  )
  const tabIds =
    which === "Others" ? otherTemporaryTabs(entries, tab.id) : temporaryTabsBelow(entries, tab.id)
  if (tabIds.length === 0) return yield* finishInCaller(callerWindowId)
  return yield* runAsSidebarCommand(callerWindowId, { _tag: "CloseTabs", tabIds })
})

const zoomTab = Effect.fnUntraced(function* (
  callerWindowId: WindowId,
  tab: BrowserTab,
  direction: "In" | "Out",
) {
  const pages = yield* TabPages
  yield* pages.setZoom(tab.id, nextZoom(yield* pages.zoomOf(tab.id), direction))
  return yield* finishInCaller(callerWindowId)
})

// Not the shown tab, which Chrome won't let go of, nor the one beside it in a split view, also on
// screen, nor one playing sound, which would stop
const unloadOtherTabs = Effect.fnUntraced(function* (callerWindowId: WindowId) {
  const tabs = yield* Tabs
  const inWindow = yield* tabs.query({ windowId: callerWindowId })
  const shownSplit = Option.flatMap(
    Option.fromNullishOr(inWindow.find((tab) => tab.active)),
    (tab) => tab.splitViewId,
  )
  const isOnScreen = (tab: BrowserTab) =>
    tab.active || (Option.isSome(shownSplit) && Option.contains(tab.splitViewId, shownSplit.value))
  const unloading = inWindow.filter((tab) => !isOnScreen(tab) && !tab.discarded && !tab.audible)
  yield* Effect.forEach(unloading, (tab) => Effect.ignore(tabs.discard(tab.id)), { discard: true })
  return yield* finishInCaller(callerWindowId)
})

const decodeSpaceName = Schema.decodeUnknownOption(SpaceName)

const createSpace = Effect.fnUntraced(function* (callerWindowId: WindowId, name: string) {
  const named = decodeSpaceName(name)
  return yield* runAsSidebarCommand(callerWindowId, {
    _tag: "CreateSpace",
    windowId: callerWindowId,
    ...(Option.isSome(named) && { name: named.value }),
  })
})

const renameSpace = Effect.fnUntraced(function* (callerWindowId: WindowId, name: string) {
  const spaceId = activeSpaceOf(yield* (yield* KatipState).workspace.get, callerWindowId)
  if (Option.isNone(spaceId)) return failed(yield* translate("background.spotlight.noActiveSpace"))
  const named = decodeSpaceName(name)
  if (Option.isNone(named)) return yield* finishInCaller(callerWindowId)
  return yield* runAsSidebarCommand(callerWindowId, {
    _tag: "RenameSpace",
    spaceId: spaceId.value,
    name: named.value,
  })
})

const takeScreenshotOf = Effect.fnUntraced(function* (callerWindowId: WindowId, tab: BrowserTab) {
  const outcome = yield* takeScreenshot(tab, callerWindowId)
  const { t } = yield* currentTranslator
  switch (outcome._tag) {
    // Not copied here: the clipboard takes only what a page with the focus writes, and Spotlight
    // has it, while the page it was opened over may never have it back
    case "Kept":
      return {
        _tag: "ScreenshotKept",
        tabId: tab.id,
        mediaId: outcome.item.id,
        picture: (yield* (yield* SettingsRepository).get).copyScreenshots ? outcome.picture : null,
      } satisfies SpotlightOutcome
    case "NotAllowed":
      return failed(t("actions.screenshot.notAllowed"))
    case "NotKept":
      return failed(t("actions.screenshot.failed"))
  }
})

// Not awaited: it takes half a second a screen, which Spotlight would stay open for
const takeFullPageScreenshotOf = Effect.fnUntraced(function* (
  callerWindowId: WindowId,
  tab: BrowserTab,
) {
  if (!(yield* canScrollPage(tab))) {
    return failed((yield* currentTranslator).t("actions.screenshot.notAllowed"))
  }
  yield* Effect.forkDetach(takeFullPageScreenshot(tab))
  return yield* finishInCaller(callerWindowId)
})

const onSplitOf = (
  callerWindowId: WindowId,
  command: (splitViewId: SplitViewId) => SidebarCommand,
) =>
  onActiveTab(callerWindowId, (tab) =>
    Option.match(tab.splitViewId, {
      onNone: () => Effect.map(translate("background.split.notFound"), failed),
      onSome: (splitViewId) => runAsSidebarCommand(callerWindowId, command(splitViewId)),
    }),
  )

// Pinning, closing a tab, moving it to a Space and the like follow the same rules as from the
// side panel
const runAction = (callerWindowId: WindowId, action: Action) =>
  Match.valueTags(action, {
    CopyUrl: () => copyActiveTab(callerWindowId, "Url"),
    CopyMarkdownLink: () => copyActiveTab(callerWindowId, "MarkdownLink"),
    TakeScreenshot: () =>
      onActiveTab(callerWindowId, (tab) => takeScreenshotOf(callerWindowId, tab)),
    TakeFullPageScreenshot: () =>
      onActiveTab(callerWindowId, (tab) => takeFullPageScreenshotOf(callerWindowId, tab)),
    TogglePin: () => onActiveTab(callerWindowId, (tab) => togglePinOf(callerWindowId, tab)),
    ToggleFavorite: () =>
      onActiveTab(callerWindowId, (tab) => toggleFavoriteOf(callerWindowId, tab)),
    RenameTab: ({ name }) =>
      onActiveTab(callerWindowId, (tab) =>
        runAsSidebarCommand(callerWindowId, { _tag: "RenameTab", tabId: tab.id, title: name }),
      ),
    DuplicateTab: () =>
      onActiveTab(callerWindowId, (tab) =>
        Effect.andThen(
          Tabs.use((tabs) => tabs.duplicate(tab.id)),
          finishInCaller(callerWindowId),
        ),
      ),
    ReloadTab: () =>
      onActiveTab(callerWindowId, (tab) =>
        Effect.andThen(
          TabPages.use((pages) => pages.reload(tab.id, { bypassCache: false })),
          finishInCaller(callerWindowId),
        ),
      ),
    HardReloadTab: () =>
      onActiveTab(callerWindowId, (tab) =>
        Effect.andThen(
          TabPages.use((pages) => pages.reload(tab.id, { bypassCache: true })),
          finishInCaller(callerWindowId),
        ),
      ),
    // Not opened from here: Spotlight sends it only once what to open beside the tab is chosen,
    // as the SplitView target
    OpenInSplitView: () => Effect.map(translate("background.spotlight.cannotOpen"), failed),
    Unsplit: () => onSplitOf(callerWindowId, (splitViewId) => ({ _tag: "Unsplit", splitViewId })),
    ReverseSplit: () =>
      onSplitOf(callerWindowId, (splitViewId) => ({ _tag: "ReverseSplit", splitViewId })),
    GoBackToPinnedUrl: () =>
      onActiveTab(callerWindowId, (tab) =>
        runAsSidebarCommand(callerWindowId, { _tag: "ResetPinnedTab", tabId: tab.id }),
      ),
    ReplacePinnedUrl: () =>
      onActiveTab(callerWindowId, (tab) =>
        runAsSidebarCommand(callerWindowId, { _tag: "ReplacePinnedUrl", tabId: tab.id }),
      ),
    ZoomIn: () => onActiveTab(callerWindowId, (tab) => zoomTab(callerWindowId, tab, "In")),
    ZoomOut: () => onActiveTab(callerWindowId, (tab) => zoomTab(callerWindowId, tab, "Out")),
    ResetZoom: () =>
      onActiveTab(callerWindowId, (tab) =>
        Effect.andThen(
          TabPages.use((pages) => pages.resetZoom(tab.id)),
          finishInCaller(callerWindowId),
        ),
      ),
    // Not back to the window Spotlight was opened over: the tab is in the new one, now in front
    MoveTabToNewWindow: () =>
      onActiveTab(callerWindowId, (tab) =>
        Effect.as(
          Windows.use((windows) => windows.create({ tabId: tab.id, focused: true })),
          succeeded,
        ),
      ),
    ViewSource: () =>
      onActiveTab(callerWindowId, (tab) =>
        Effect.andThen(
          openTabInActiveSpace(callerWindowId, Option.some(`view-source:${urlOf(tab)}`)),
          finishInCaller(callerWindowId),
        ),
      ),
    CloseTab: () =>
      onActiveTab(callerWindowId, (tab) =>
        runAsSidebarCommand(callerWindowId, { _tag: "CloseTab", tabId: tab.id }),
      ),
    ArchiveTab: () =>
      onActiveTab(callerWindowId, (tab) =>
        runAsSidebarCommand(callerWindowId, { _tag: "ArchiveTab", tabId: tab.id }),
      ),
    CloseOtherTabs: () =>
      onActiveTab(callerWindowId, (tab) => closeTemporaryTabsOf(callerWindowId, tab, "Others")),
    CloseTabsBelow: () =>
      onActiveTab(callerWindowId, (tab) => closeTemporaryTabsOf(callerWindowId, tab, "Below")),
    ToggleMute: () =>
      onActiveTab(callerWindowId, (tab) =>
        Effect.andThen(
          Tabs.use((tabs) => tabs.update(tab.id, { muted: !tab.muted })),
          finishInCaller(callerWindowId),
        ),
      ),
    MoveTabToSpace: ({ spaceId }) =>
      onActiveTab(callerWindowId, (tab) =>
        runAsSidebarCommand(callerWindowId, { _tag: "MoveTabToSpace", tabId: tab.id, spaceId }),
      ),
    CloseTemporaryTabs: () => closeTemporaryTabs(callerWindowId),
    UnloadOtherTabs: () => unloadOtherTabs(callerWindowId),
    CreateSpace: ({ name }) => createSpace(callerWindowId, name),
    RenameSpace: ({ name }) => renameSpace(callerWindowId, name),
    EditSpaceTheme: () => showPanelIn(callerWindowId, "SpaceTheme"),
    // Spotlight opens a closed side panel itself, being the only one able to
    ToggleSidebar: ({ isOpen }) =>
      isOpen
        ? Effect.andThen(
            SidebarHub.use((hub) => hub.closeSidePanel(callerWindowId)),
            finishInCaller(callerWindowId),
          )
        : finishInCaller(callerWindowId),
    OpenArchive: () => showPanelIn(callerWindowId, "Archive"),
    OpenDownloads: () => showPanelIn(callerWindowId, "Downloads"),
    OpenMedia: () => Effect.as(showMediaPage(callerWindowId), succeeded),
    // Spotlight puts itself in history mode instead of sending it: one sent anyway has nothing to
    // open
    SearchHistory: () => Effect.map(translate("background.spotlight.cannotOpen"), failed),
    OpenSettings: () => runAsSidebarCommand(callerWindowId, { _tag: "OpenSettings" }),
  })

/**
 * Opens the result chosen in Spotlight. `callerWindowId` is the window Spotlight was opened over:
 * pages open there, and that window is brought back to the front (for an open tab, the tab's own
 * window is). Commands act on the active tab of that window. A page or search, such as a typed
 * address or a bookmark, opens where `target` says, and so does an open tab or a pin for
 * `SplitView`; the rest open as they always do.
 *
 * @remarks
 * Never fails. When the result can't be opened, returns the reason as `Failed`.
 */
export const runSpotlightChoice = (
  callerWindowId: WindowId,
  result: SpotlightResult,
  target: SpotlightTarget,
) =>
  Match.valueTags(result, {
    OpenTab: ({ tabId }) =>
      target === "SplitView"
        ? onActiveTab(callerWindowId, (shown) =>
            runAsSidebarCommand(callerWindowId, {
              _tag: "SplitTabs",
              tabId,
              withTabId: shown.id,
              side: "Right",
            }),
          )
        : activateTab(tabId),
    Pin: ({ bookmarkId, url }) =>
      target === "SplitView"
        ? openUrl(callerWindowId, url, target)
        : runAsSidebarCommand(callerWindowId, {
            _tag: "OpenPinnedItem",
            windowId: callerWindowId,
            bookmarkId,
          }),
    Favorite: ({ favoriteId }) =>
      runAsSidebarCommand(callerWindowId, {
        _tag: "OpenFavorite",
        windowId: callerWindowId,
        favoriteId,
      }),
    Space: ({ spaceId }) =>
      runAsSidebarCommand(callerWindowId, {
        _tag: "SwitchSpace",
        windowId: callerWindowId,
        spaceId,
      }),
    Bookmark: ({ url }) => openUrl(callerWindowId, url, target),
    History: ({ url }) => openUrl(callerWindowId, url, target),
    Action: ({ action }) => runAction(callerWindowId, action),
    // Spotlight fills in the keyword of a command that searches instead of sending it; one sent
    // anyway has no query to search for, so it opens the site
    SiteCommand: ({ url, searches, iconPageUrl }) =>
      openUrl(callerWindowId, searches ? iconPageUrl : url, target),
    SiteSearch: ({ url }) => openUrl(callerWindowId, url, target),
    BangSuggestion: ({ iconPageUrl }) => openUrl(callerWindowId, iconPageUrl, target),
    TurnOnHistorySearch: () => openHistorySearchSettings(callerWindowId),
    AllowFileUrls: () => openBrowserPageOfKatip(callerWindowId),
    OpenUrl: ({ url }) => openUrl(callerWindowId, url, target),
    SearchWeb: ({ query }) => searchWeb(callerWindowId, query, target),
  }).pipe(
    Effect.catch((error) =>
      Effect.andThen(
        Effect.logWarning("Couldn't open the Spotlight result", result._tag, error),
        Effect.map(translate("background.spotlight.cannotOpen"), failed),
      ),
    ),
  )
