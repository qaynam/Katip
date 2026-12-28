import {
  Clock,
  Context,
  type Duration,
  Effect,
  Layer,
  Match,
  Option,
  Ref,
  Semaphore,
  Stream,
} from "effect"
import { ArchiveRepository } from "#modules/archive"
import { BangCatalog } from "#modules/bangs"
import { takeFavoriteSnapshot } from "#modules/favorites"
import { LiveFolders, originPatternOf } from "#modules/live-folders"
import { MediaLibrary } from "#modules/media"
import { PinnedBookmarks, SpaceFolders } from "#modules/pinned"
import { SettingsRepository } from "#modules/settings"
import { SiteCommands } from "#modules/site-commands"
import { SoundSettings } from "#modules/sound"
import { desiredGroupsFor, TabGroupSync } from "#modules/tab-group-sync"
import { rememberUpdate } from "#modules/updates"
import { takeSnapshot } from "#modules/workspace"
import { Array, Order } from "effect"
import { BrowserEvents, Tabs, type BrowserEvent, type BrowserTab } from "#platform/browser"
import { Permissions } from "#platform/permissions"
import {
  EXPORT_PORT_NAME,
  IMPORT_PORT_NAME,
  PAGE_NOTICE_PORT_NAME,
  SIDEBAR_PORT_NAME,
  SPOTLIGHT_PORT_NAME,
  TAB_SWITCHER_PORT_NAME,
} from "#protocol"
import { AUTO_ARCHIVE_ALARM, runAutoArchive, scheduleAutoArchive } from "./auto-archive"
import { noticeBackgroundTab, servePageNotice } from "./background-tab-notice"
import { pruneStaleBindings } from "./bindings"
import { handleBrowserEvent, isBookmarkEvent } from "./browser-event-handler"
import { exportFileContent, serveDataExport } from "./data-export"
import { serveDataImport } from "./data-import"
import { makeDebounced } from "./debounced"
import { AcceptsExternalConnection } from "./external-connection"
import { ExtensionInfo } from "./extension-info"
import { favoriteTabSpaces, settleFavoritePins } from "./favorites"
import { initialize } from "./initialize"
import { KatipState, saveFavoriteRestoreSnapshot, saveRestoreSnapshot } from "./katip-state"
import {
  LIVE_FOLDER_REFRESH_ALARM,
  refreshDueLiveFolders,
  refreshLiveFoldersWhere,
  scheduleLiveFolderRefresh,
} from "./live-folder-refresh"
import { runKeyboardCommand } from "./keyboard-commands"
import { notifyArrival, openNotifiedItem } from "./live-item-notifications"
import { openOnboarding } from "./onboarding"
import { PageSound } from "./page-sound"
import { runSidebarCommand } from "./sidebar-commands"
import { SidebarHub } from "./sidebar-hub"
import { runSpotlightChoice } from "./spotlight-choice"
import { SpotlightHub } from "./spotlight-hub"
import { announceScreenshot } from "./screenshots"
import { urlOf } from "./tab-admission"
import { TabPreviews } from "./tab-previews"
import { TabSounds } from "./tab-sounds"
import { switchToTab, TabSwitcherHub } from "./tab-switcher"
import { numberedSpaceName, translate } from "./translation"

const byWindowThenIndex = Order.combine(
  Order.mapInput(Order.Number, (tab: BrowserTab) => tab.windowId),
  Order.mapInput(Order.Number, (tab: BrowserTab) => tab.index),
)

const saveSnapshot = Effect.gen(function* () {
  const state = yield* KatipState
  const tabs = Array.sort(yield* (yield* Tabs).query({}), byWindowThenIndex)
  const liveTabs = tabs.map((tab) => ({ tabId: tab.id, url: urlOf(tab), pinned: tab.pinned }))
  yield* saveRestoreSnapshot(takeSnapshot(yield* state.workspace.get, liveTabs))
  yield* saveFavoriteRestoreSnapshot(takeFavoriteSnapshot(yield* state.favoriteTabs.get, liveTabs))
})

// Existing groups are left alone when syncing is off: ungrouping them would wreck a tab strip the
// user arranged by hand
const syncTabGroupsIfEnabled = Effect.gen(function* () {
  const settings = yield* (yield* SettingsRepository).get
  if (!settings.syncTabGroups) return
  const state = yield* KatipState
  const tabs = yield* (yield* Tabs).query({})
  const desired = desiredGroupsFor(
    yield* state.spaces.get,
    yield* state.workspace.get,
    tabs,
    yield* favoriteTabSpaces(tabs),
  )
  yield* (yield* TabGroupSync)
    .sync(desired)
    .pipe(
      Effect.catchTag("TabGroupSyncIncomplete", (error) =>
        Effect.logWarning("Couldn't finish part of the tab group sync", error.failures),
      ),
    )
})

const reconcileWithBookmarks = Effect.gen(function* () {
  const state = yield* KatipState
  const folders = yield* SpaceFolders
  const numbered = yield* numberedSpaceName
  yield* state.spaces.updateEffect((spaces) => folders.reconcileSpaces(spaces, numbered))
  yield* pruneStaleBindings
})

const timedOut = Effect.map(translate("background.operation.timedOut"), (reason) => ({
  _tag: "Failed" as const,
  reason,
}))

const logFailure =
  (label: string) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.asVoid(effect).pipe(Effect.catchCause((cause) => Effect.logError(label, cause)))

// Not for Chrome reinstalling the version already there, as it does when the extension is
// reloaded during development
const rememberUpdateFrom = (previousVersion: Option.Option<string>) =>
  logFailure("Couldn't remember the update to tell about")(
    Effect.gen(function* () {
      const { version } = yield* ExtensionInfo
      if (Option.contains(previousVersion, version)) return
      yield* rememberUpdate(version)
    }),
  )

const WINDOW_CLOSING_QUIET_MS = 5_000

/** How long a single state-changing operation may take. */
export const OperationTimeLimit = Context.Reference<Duration.Input>(
  "katip/background/OperationTimeLimit",
  { defaultValue: () => "10 seconds" },
)

/**
 * The background itself. After reconciling at startup, it keeps handling browser events, side
 * panel connections, and settings changes.
 *
 * Every state-changing operation is serialized by one semaphore: if events and commands read and
 * wrote the state interleaved, one would overwrite the other's changes.
 */
export const program = Effect.gen(function* () {
  const lock = yield* Semaphore.make(1)
  const timeLimit = yield* OperationTimeLimit
  const settlePins = Effect.provideContext(
    logFailure("Couldn't pin the shown Spaces' Favorites")(settleFavoritePins),
    yield* Effect.context<Effect.Services<typeof settleFavoritePins>>(),
  )
  // State-changing operations run one at a time, so a single Chrome API call that never returns
  // would block every later operation, switching tabs included. Past the time limit the operation
  // is cut off and lets go of the lock, so the next one can run. Every operation ends by pinning the
  // Favorites' tabs of the Spaces shown, not only those that switch Spaces: telling whether Katip or
  // someone else pinned or unpinned such a tab relies on each being pinned exactly while its Space
  // is shown, whenever no operation is running
  const serialize = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Semaphore.withPermits(
      lock,
      1,
    )(Effect.timeout(Effect.flatten(Effect.tap(Effect.exit(effect), () => settlePins)), timeLimit))
  const hub = yield* SidebarHub
  const spotlight = yield* SpotlightHub
  const tabSwitcher = yield* TabSwitcherHub
  const tabPreviews = yield* TabPreviews
  const events = yield* BrowserEvents

  const publishViews = yield* makeDebounced(hub.publish, "30 millis")
  const syncGroups = yield* makeDebounced(serialize(syncTabGroupsIfEnabled), "200 millis")
  // Quitting the browser sends a TabRemoved for every tab, marked as closed with its window. A
  // snapshot taken after that would overwrite the one needed at restart with an empty one, and
  // the reopened tabs couldn't return to their pins and Spaces. So right after a window closes,
  // no new snapshot is taken and the previous one is kept
  const lastWindowClosingAt = yield* Ref.make(Number.NEGATIVE_INFINITY)
  const saveSnapshotUnlessClosing = Effect.gen(function* () {
    const sinceClosing = (yield* Clock.currentTimeMillis) - (yield* Ref.get(lastWindowClosingAt))
    if (sinceClosing < WINDOW_CLOSING_QUIET_MS) return
    yield* saveSnapshot
  })
  const persistSnapshot = yield* makeDebounced(serialize(saveSnapshotUnlessClosing), "1 second")
  const afterChange = Effect.all([publishViews, syncGroups, persistSnapshot], { discard: true })
  const reconcileBookmarks = yield* makeDebounced(
    Effect.andThen(serialize(reconcileWithBookmarks), afterChange),
    "100 millis",
  )

  // Refreshes run outside the lock that state-changing operations take, so the views are published
  // whenever one starts or ends. A refresh can start as soon as a side panel connects, so this
  // subscribes before connections are accepted
  yield* (yield* LiveFolders).refreshEvents.pipe(
    Stream.runForEach(() => publishViews),
    Effect.forkScoped,
  )
  yield* (yield* LiveFolders).arrivals.pipe(
    Stream.runForEach((arrival) =>
      logFailure("Couldn't notify about new live folder items")(notifyArrival(arrival)),
    ),
    Effect.forkScoped,
  )

  const tabSounds = yield* TabSounds
  yield* tabSounds.changes.pipe(
    Stream.runForEach(() => publishViews),
    Effect.forkScoped,
  )
  // Before connections are accepted, like the refreshes above: a page that woke the service
  // worker by starting is waiting for its answer
  yield* (yield* PageSound).reports.pipe(Stream.runForEach(tabSounds.handle), Effect.forkScoped)
  const syncSounds = logFailure("Couldn't send the tabs' sound to their outputs")(tabSounds.sync)
  yield* (yield* SoundSettings).changes.pipe(
    Stream.runForEach(() => syncSounds),
    logFailure("Stopped following the sound settings"),
    Effect.forkScoped,
  )
  // A site gained or lost access: its pages get the page script, or stop getting it
  yield* (yield* Permissions).originChanges.pipe(
    Stream.runForEach(() => syncSounds),
    Effect.forkScoped,
  )
  const followTabSounds = (event: BrowserEvent) =>
    Match.value(event).pipe(
      Match.tag("TabRemoved", ({ tabId }) => tabSounds.forget(tabId)),
      Match.tag("TabUpdated", ({ changes, tab }) =>
        changes.url === undefined ? Effect.void : tabSounds.followNavigation(tab),
      ),
      Match.orElse(() => Effect.void),
    )

  // Not in turn with the changes: a picture waits a moment for the page to be drawn, and nothing
  // else waits on it
  const followTabPreviews = (event: BrowserEvent) =>
    Match.value(event).pipe(
      Match.tag("TabActivated", ({ tabId, windowId }) =>
        tabSwitcher.pictureWhenSettled({ id: tabId, windowId }),
      ),
      Match.tag("TabUpdated", ({ changes, tab }) =>
        changes.status === "complete" && tab.active
          ? tabSwitcher.pictureWhenSettled(tab)
          : Effect.void,
      ),
      Match.tag("TabRemoved", ({ tabId }) => tabPreviews.forget(tabId)),
      Match.orElse(() => Effect.void),
    )

  const handleEvent = (event: BrowserEvent) =>
    Match.value(event).pipe(
      Match.tag("TabRemoved", (removed) =>
        Effect.andThen(
          removed.isWindowClosing
            ? Effect.flatMap(Clock.currentTimeMillis, (now) => Ref.set(lastWindowClosingAt, now))
            : Effect.void,
          serialize(handleBrowserEvent(removed)),
        ),
      ),
      // After the tab has joined its Space rather than in turn with the changes: nothing waits on
      // the page showing the notice
      Match.tag("TabCreated", (created) =>
        Effect.andThen(
          serialize(handleBrowserEvent(created)),
          logFailure("Couldn't tell of a tab opened in the background")(
            noticeBackgroundTab(created.tab),
          ),
        ),
      ),
      Match.tag("AlarmFired", ({ alarm }) =>
        Match.value(alarm.name).pipe(
          Match.when(AUTO_ARCHIVE_ALARM, () => serialize(runAutoArchive)),
          Match.when(LIVE_FOLDER_REFRESH_ALARM, () => serialize(refreshDueLiveFolders)),
          Match.orElse(() => Effect.void),
        ),
      ),
      Match.tag("CommandTriggered", ({ command, tab }) =>
        serialize(runKeyboardCommand(command, tab)),
      ),
      Match.tag("NotificationClicked", ({ notificationId }) =>
        serialize(openNotifiedItem(notificationId)),
      ),
      // Not the onboarding on updates: people who already use Katip have set it up. The side panel
      // tells about the update instead
      Match.tag("RuntimeInstalled", ({ reason, previousVersion }) =>
        reason === "install"
          ? openOnboarding
          : reason === "update"
            ? rememberUpdateFrom(previousVersion)
            : Effect.void,
      ),
      Match.orElse((other) =>
        isBookmarkEvent(other) ? reconcileBookmarks : serialize(handleBrowserEvent(other)),
      ),
    )

  const refreshLiveFoldersOnOpen = logFailure("Couldn't start refreshing live folders")(
    serialize(refreshDueLiveFolders),
  )

  const acceptsExternal = yield* AcceptsExternalConnection
  yield* events.connections.pipe(
    // Not one conditional expression: TypeScript then takes the services one branch needs as those
    // of all, and fails once another branch needs one that branch doesn't
    Stream.runForEach((port) =>
      Effect.gen(function* () {
        if (Option.exists(port.sender, (sender) => sender.external && !acceptsExternal(sender))) {
          return yield* port.disconnect
        }
        if (port.name === SIDEBAR_PORT_NAME) {
          yield* Effect.forkScoped(refreshLiveFoldersOnOpen)
          yield* Effect.forkScoped(
            hub.serve(port, (command) =>
              serialize(runSidebarCommand(command)).pipe(
                Effect.catchTag("TimeoutError", () =>
                  Effect.andThen(
                    Effect.logError("A command didn't finish in time", command),
                    timedOut,
                  ),
                ),
                Effect.tap(() => afterChange),
              ),
            ),
          )
          return
        }
        if (port.name === SPOTLIGHT_PORT_NAME) {
          yield* Effect.forkScoped(
            spotlight.serve(
              port,
              (windowId, result, target) =>
                serialize(runSpotlightChoice(windowId, result, target)).pipe(
                  Effect.catchTag("TimeoutError", () =>
                    Effect.andThen(
                      Effect.logError("A Spotlight choice didn't finish in time"),
                      timedOut,
                    ),
                  ),
                  Effect.tap(() => afterChange),
                ),
              announceScreenshot,
            ),
          )
          return
        }
        if (port.name === TAB_SWITCHER_PORT_NAME) {
          yield* Effect.forkScoped(
            tabSwitcher.serve(port, (tabId) =>
              serialize(switchToTab(tabId)).pipe(
                Effect.catchTag("TimeoutError", () =>
                  Effect.logError("Switching to a tab didn't finish in time"),
                ),
                Effect.tap(() => afterChange),
              ),
            ),
          )
          return
        }
        if (port.name === EXPORT_PORT_NAME) {
          yield* Effect.forkScoped(serveDataExport(port, serialize(exportFileContent)))
          return
        }
        if (port.name === IMPORT_PORT_NAME) {
          yield* Effect.forkScoped(serveDataImport(port, serialize, afterChange))
          return
        }
        if (port.name === PAGE_NOTICE_PORT_NAME) {
          yield* Effect.forkScoped(servePageNotice(port))
          return
        }
        yield* port.disconnect
      }),
    ),
    Effect.forkScoped(),
  )

  // Not stopped when reconciling at startup fails: the side panel and shortcuts would stop
  // responding entirely, and the user couldn't tell what happened
  yield* logFailure("Couldn't reconcile at startup")(serialize(initialize))
  yield* logFailure("Couldn't schedule auto archive")(scheduleAutoArchive)
  yield* logFailure("Couldn't schedule live folder refreshes")(scheduleLiveFolderRefresh)
  yield* afterChange

  // Not left to the next periodic refresh: once access is granted, live folders that failed for
  // lack of it are refreshed at once, and once it's revoked, they show the missing access at once
  yield* (yield* Permissions).originChanges.pipe(
    Stream.runForEach(({ origins }) =>
      logFailure("Couldn't start refreshing live folders")(
        serialize(refreshLiveFoldersWhere((source) => origins.includes(originPatternOf(source)))),
      ),
    ),
    Effect.forkScoped,
  )

  // Events are handled only after reconciling: deciding a tab's Space relies on the restore
  // records having been loaded
  yield* events.events.pipe(
    Stream.runForEach((event) =>
      Effect.andThen(
        logFailure(`Couldn't handle ${event._tag}`)(handleEvent(event)),
        Effect.andThen(
          Effect.all([followTabSounds(event), followTabPreviews(event)], { discard: true }),
          afterChange,
        ),
      ),
    ),
    Effect.forkScoped(),
  )

  yield* (yield* SettingsRepository).changes.pipe(
    Stream.runForEach(() =>
      Effect.andThen(
        logFailure("Couldn't schedule auto archive")(scheduleAutoArchive),
        afterChange,
      ),
    ),
    logFailure("Stopped following settings changes"),
    Effect.forkScoped(),
  )

  return yield* Effect.never
})

/** The services {@link program} uses, apart from the Chrome APIs. */
// Not merged side by side: Spotlight's search asks the side panel hub whether a side panel is
// open, so it is built on that hub
export const applicationLayer = Layer.mergeAll(SpotlightHub.layer, TabSwitcherHub.layer).pipe(
  Layer.provideMerge(SidebarHub.layer),
  Layer.provideMerge(
    Layer.mergeAll(
      KatipState.layer,
      PinnedBookmarks.layer,
      SettingsRepository.layer,
      SiteCommands.layer,
      BangCatalog.layer,
      ArchiveRepository.layer,
      TabGroupSync.layer,
      LiveFolders.layer,
      TabSounds.layer.pipe(Layer.provideMerge(SoundSettings.layer)),
      TabPreviews.layer,
      MediaLibrary.layer,
    ),
  ),
)

export { ExtensionInfo }
