import { Array, Clock, Effect, Match, Option, pipe } from "effect"
import {
  type Action,
  actionKeywords,
  actionTitle,
  availableActions,
  type ActionContext,
  type ActionTarget,
} from "#modules/actions"
import {
  BangCatalog,
  type BangIndex,
  bangIndexOf,
  bangSearchIn,
  bangSuggestionsFor,
  emptyBangIndex,
  layeredIndex,
  siteUrlOf,
  triggerBeingTyped,
} from "#modules/bangs"
import { favoriteOfTab, favoritesOf, type Favorite } from "#modules/favorites"
import { makeTranslator } from "#modules/i18n"
import {
  hasNavigatedAway,
  PinnedBookmarks,
  type PinnedBookmark,
  type PinnedSplit,
  type PinnedTree,
} from "#modules/pinned"
import { type PageShortcutSettings, SettingsRepository } from "#modules/settings"
import {
  bangsOfSiteCommands,
  type ListedSiteCommand,
  listedSiteCommands,
  searchesWithQuery,
  SiteCommands,
} from "#modules/site-commands"
import type { Space, SpaceId } from "#modules/space"
import {
  isFileUrl,
  type SearchCandidate,
  searchableTitle,
  searchableUrl,
  searchSpotlight,
  searchTerms,
  type SpotlightEntry,
} from "#modules/spotlight"
import {
  activeSpaceOf,
  isTemporary,
  type TrackedTab,
  trackedTab,
  type Workspace,
} from "#modules/workspace"
import {
  type Bookmark,
  type BookmarkId,
  type BookmarkNode,
  Bookmarks,
  type BrowserApiError,
  type BrowserTab,
  hasTabStrip,
  type TabId,
  Tabs,
  type WindowId,
  Windows,
} from "#platform/browser"
import { History, type HistoryPage } from "#platform/history"
import { KeyboardShortcuts } from "#platform/keyboard-shortcuts"
import { Permissions } from "#platform/permissions"
import type { SpotlightMode, SpotlightResult } from "#protocol"
import { favoriteTabSpaces } from "./favorites"
import { KatipState } from "./katip-state"
import { KeyboardCommand } from "./keyboard-commands"
import { SidebarHub } from "./sidebar-hub"
import { urlOf } from "./tab-admission"
import { currentTranslator } from "./translation"

const RESULT_LIMIT = 40
const HISTORY_LIMIT = 50
const HISTORY_MODE_LIMIT = 50
const RECENT_HISTORY_SIZE = 3000
// The pages the usual search offers from the history: those visited in the last week, as many as
// matching them all stays quick while typing. History mode looks through the rest
const WEEK = 7 * 24 * 60 * 60 * 1000
const WEEK_HISTORY_SIZE = 10_000
// Beyond any history Chrome keeps, which it does for three months
const WHOLE_HISTORY_SIZE = 500_000
const BANG_SUGGESTION_LIMIT = 5

interface ResultCandidate extends SearchCandidate {
  readonly result: SpotlightResult
}

interface PinSource {
  readonly space: Space
  readonly node: PinnedBookmark | PinnedSplit
  readonly folderPath: ReadonlyArray<string>
}

const pinsIn = (
  space: Space,
  tree: PinnedTree,
  folderPath: ReadonlyArray<string>,
): ReadonlyArray<PinSource> =>
  tree.flatMap((node) =>
    Match.valueTags(node, {
      PinnedBookmark: (bookmark) => [{ space, node: bookmark, folderPath }],
      PinnedSplit: (split) => [{ space, node: split, folderPath }],
      PinnedLiveFolder: () => [],
      PinnedFolder: (folder) => pinsIn(space, folder.children, [...folderPath, folder.title]),
    }),
  )

interface FavoriteSource {
  readonly space: Space
  readonly favorite: Favorite
}

const bookmarksOf = (node: PinnedBookmark | PinnedSplit): ReadonlyArray<PinnedBookmark> =>
  node._tag === "PinnedSplit" ? node.items : [node]

const pinnedTitles = (pins: ReadonlyArray<PinSource>): ReadonlyMap<BookmarkId, string> =>
  new Map(pins.flatMap(({ node }) => bookmarksOf(node).map((pin) => [pin.id, pin.title] as const)))

const splitTitle = (split: PinnedSplit) =>
  split.title.trim() === "" ? split.items.map((item) => item.title).join(" | ") : split.title

const tabCandidate =
  (context: {
    readonly callerWindowId: WindowId
    readonly workspace: Workspace
    readonly spaces: ReadonlyMap<SpaceId, Space>
    readonly pinTitles: ReadonlyMap<BookmarkId, string>
    readonly favoriteTabSpaces: ReadonlyMap<TabId, SpaceId>
  }) =>
  (tab: BrowserTab): ResultCandidate => {
    const tracked = trackedTab(context.workspace, tab.id)
    const url = urlOf(tab)
    const pinTitle = Option.flatMap(tracked, ({ pinned }) =>
      Option.flatMap(Option.fromNullishOr(pinned), ({ bookmarkId }) =>
        Option.fromNullishOr(context.pinTitles.get(bookmarkId)),
      ),
    )
    const title = pipe(
      pinTitle,
      Option.orElse(() =>
        Option.flatMap(tracked, ({ titleOverride }) => Option.fromNullishOr(titleOverride)),
      ),
      Option.orElse(() => tab.title),
      Option.getOrElse(() => url),
    )
    const favoriteSpace = Option.fromUndefinedOr(context.favoriteTabSpaces.get(tab.id))
    const space = Option.flatMap(
      Option.orElse(
        Option.map(tracked, ({ spaceId }) => spaceId),
        () => favoriteSpace,
      ),
      (spaceId) => Option.fromNullishOr(context.spaces.get(spaceId)),
    )
    return {
      kind: "OpenTab",
      title,
      url,
      lastUsedAt: Option.orElse(tab.lastAccessed, () =>
        Option.map(tracked, ({ lastActiveAt }) => lastActiveAt),
      ),
      isCurrent: tab.active && tab.windowId === context.callerWindowId,
      result: {
        _tag: "OpenTab",
        tabId: tab.id,
        title,
        url,
        favIconUrl: Option.getOrNull(tab.favIconUrl),
        spaceName: Option.getOrNull(Option.map(space, ({ name }) => name)),
        isFavorite: tab.pinned || Option.isSome(favoriteSpace),
        isInOtherWindow: tab.windowId !== context.callerWindowId,
      },
    }
  }

const pinCandidate = ({ space, node, folderPath }: PinSource): ResultCandidate => {
  const title = node._tag === "PinnedSplit" ? splitTitle(node) : node.title
  const url = node._tag === "PinnedSplit" ? node.items[0].url : node.url
  return {
    kind: "Pin",
    title,
    url,
    lastUsedAt: Option.none(),
    isCurrent: false,
    result: {
      _tag: "Pin",
      bookmarkId: node.id,
      title,
      url,
      spaceName: space.name,
      folderPath,
      isSplit: node._tag === "PinnedSplit",
    },
  }
}

const favoriteCandidate = ({ space, favorite }: FavoriteSource): ResultCandidate => ({
  kind: "Favorite",
  title: favorite.title,
  url: favorite.url,
  lastUsedAt: Option.none(),
  isCurrent: false,
  result: {
    _tag: "Favorite",
    favoriteId: favorite.id,
    title: favorite.title,
    url: favorite.url,
    spaceName: space.name,
  },
})

const spaceCandidate =
  (activeSpaceId: Option.Option<SpaceId>) =>
  (space: Space): ResultCandidate => ({
    kind: "Space",
    title: space.name,
    url: "",
    lastUsedAt: Option.none(),
    isCurrent: false,
    result: {
      _tag: "Space",
      spaceId: space.id,
      name: space.name,
      theme: space.theme,
      isActive: Option.contains(activeSpaceId, space.id),
    },
  })

// Bookmarklets are left out: opened in a new tab, they don't work
const isOpenableUrl = (url: string) => !url.toLowerCase().startsWith("javascript:")

/** Something to find by the words typed, with its title and URL as they're matched. */
interface Searchable<A> {
  readonly item: A
  readonly title: string
  readonly url: string
}

const searchableOf = <A>(item: A, title: string, url: string): Searchable<A> => ({
  item,
  title: searchableTitle(title),
  url: searchableUrl(url),
})

/** The items whose title or URL holds every one of `terms`, in the order given. */
const holding = <A>(
  terms: ReadonlyArray<string>,
  all: ReadonlyArray<Searchable<A>>,
): ReadonlyArray<A> =>
  all.flatMap(({ item, title, url }) =>
    terms.every((term) => title.includes(term) || url.includes(term)) ? [item] : [],
  )

const bookmarksUnder = (node: BookmarkNode): ReadonlyArray<Bookmark> =>
  node._tag === "Bookmark"
    ? [node]
    : Option.getOrElse(node.children, () => []).flatMap(bookmarksUnder)

const searchBookmarks = (query: string, sources: SpotlightSources) =>
  Effect.gen(function* () {
    const terms = searchTerms(query)
    if (terms.length === 0) return []
    return holding(terms, yield* sources.bookmarks)
  }).pipe(
    Effect.catch((error) =>
      Effect.as(
        Effect.logWarning("Spotlight couldn't search bookmarks", error),
        [] as ReadonlyArray<BookmarkNode>,
      ),
    ),
  )

const bookmarkCandidates = (
  found: ReadonlyArray<BookmarkNode>,
  pinnedIds: ReadonlySet<BookmarkId>,
): ReadonlyArray<ResultCandidate> =>
  found.flatMap((node): ReadonlyArray<ResultCandidate> =>
    node._tag === "Bookmark" && !pinnedIds.has(node.id) && isOpenableUrl(node.url)
      ? [
          {
            kind: "Bookmark",
            title: node.title,
            url: node.url,
            lastUsedAt: Option.none(),
            isCurrent: false,
            result: { _tag: "Bookmark", bookmarkId: node.id, title: node.title, url: node.url },
          },
        ]
      : [],
  )

const historyCandidate = (page: HistoryPage): ResultCandidate => {
  const title = page.title.trim() === "" ? page.url : page.title
  return {
    kind: "History",
    title,
    url: page.url,
    lastUsedAt: Option.some(page.lastVisitedAt),
    isCurrent: false,
    result: { _tag: "History", title, url: page.url, lastVisitedAt: page.lastVisitedAt },
  }
}

// Not chrome.history unasked: the permission is optional, and the namespace doesn't exist until it
// is granted
const searchesHistory = Permissions.use((permissions) => permissions.containsPermission("history"))

/** The pages visited in the last week that hold every word of `query`, newest first. */
const searchHistoryFor = Effect.fnUntraced(function* (query: string, sources: SpotlightSources) {
  const terms = searchTerms(query)
  if (terms.length === 0) return []
  if (!(yield* searchesHistory)) return []
  return holding(terms, yield* sources.weekHistory).slice(0, HISTORY_LIMIT)
})

const searchHistory = (query: string, sources: SpotlightSources) =>
  searchHistoryFor(query, sources).pipe(
    Effect.catch((error) =>
      Effect.as(
        Effect.logWarning("Spotlight couldn't search history", error),
        [] as ReadonlyArray<HistoryPage>,
      ),
    ),
  )

/** The tabs, pins, Favorites and Spaces Spotlight offers, and what to leave out of the searches. */
const openCandidateSources = Effect.fnUntraced(function* (callerWindowId: WindowId) {
  const state = yield* KatipState
  const spaces = yield* state.spaces.get
  const workspace = yield* state.workspace.get
  const windowsWithTabStrip = new Set<WindowId>(
    (yield* (yield* Windows).getAll).filter(hasTabStrip).map((window) => window.id),
  )
  const tabs = (yield* (yield* Tabs).query({})).filter((tab) =>
    windowsWithTabStrip.has(tab.windowId),
  )
  const trees = yield* (yield* PinnedBookmarks).loadAllSpaceTrees
  const pins = spaces.flatMap((space) =>
    Option.match(Option.fromNullishOr(trees.get(space.id)), {
      onNone: () => [],
      onSome: (tree) => pinsIn(space, tree, []),
    }),
  )
  const openTabIds = new Set(tabs.map((tab) => tab.id))
  const openPinIds = new Set(
    workspace.tabs.flatMap(({ tabId, pinned }) =>
      pinned !== null && openTabIds.has(tabId) ? [pinned.bookmarkId] : [],
    ),
  )
  // An open pin is offered only as its tab; as a pin too, the same page would be listed twice
  const closedPins = pins.filter(({ node }) =>
    bookmarksOf(node).every((pin) => !openPinIds.has(pin.id)),
  )
  const openFavoriteIds = new Set(
    (yield* state.favoriteTabs.get).flatMap(({ tabId, favoriteId }) =>
      openTabIds.has(tabId) ? [favoriteId] : [],
    ),
  )
  const spaceFavorites = yield* state.spaceFavorites.get
  // Like a pin, an open Favorite is offered only as its tab
  const closedFavorites = spaces.flatMap((space) =>
    favoritesOf(spaceFavorites, space.id)
      .filter((favorite) => !openFavoriteIds.has(favorite.id))
      .map((favorite): FavoriteSource => ({ space, favorite })),
  )
  const pinnedIds = new Set(pins.flatMap(({ node }) => bookmarksOf(node).map((pin) => pin.id)))
  const toTabCandidate = tabCandidate({
    callerWindowId,
    workspace,
    spaces: new Map(spaces.map((space) => [space.id, space])),
    pinTitles: pinnedTitles(pins),
    favoriteTabSpaces: yield* favoriteTabSpaces(tabs),
  })
  return {
    tabs,
    pins,
    closedPins,
    closedFavorites,
    pinnedIds,
    toTabCandidate,
    spaces,
    activeSpaceId: activeSpaceOf(workspace, callerWindowId),
  }
})

// Not one after another: over many pages, Chrome takes tens of milliseconds to search the bookmarks
// and history, and everything else is read and prepared meanwhile. What to leave out of what the
// searches find comes from those reads, so it is left out once all three are in
const gatherCandidates = Effect.fnUntraced(function* (
  callerWindowId: WindowId,
  query: string,
  held: SpotlightSources,
) {
  const [sources, foundBookmarks, visitedPages] = yield* Effect.all(
    [
      openCandidateSources(callerWindowId),
      searchBookmarks(query, held),
      searchHistory(query, held),
    ],
    { concurrency: "unbounded" },
  )
  const { tabs, pins, closedPins, closedFavorites, pinnedIds, toTabCandidate, spaces } = sources
  const bookmarks = bookmarkCandidates(foundBookmarks, pinnedIds)
  // History also holds the pages of open tabs and pins; they're removed so no page is listed twice
  const shownUrls = new Set([
    ...tabs.map(urlOf),
    ...pins.flatMap(({ node }) => bookmarksOf(node).map((pin) => pin.url)),
    ...closedFavorites.map(({ favorite }) => favorite.url),
    ...bookmarks.map((bookmark) => bookmark.url),
  ])
  const history = visitedPages
    .filter((page) => !shownUrls.has(page.url) && isOpenableUrl(page.url))
    .map(historyCandidate)
  return [
    ...tabs.map(toTabCandidate),
    ...closedPins.map(pinCandidate),
    ...closedFavorites.map(favoriteCandidate),
    ...spaces.map(spaceCandidate(sources.activeSpaceId)),
    ...bookmarks,
    ...history,
  ]
})

interface ShortcutEnvironment {
  /** The key assigned to each extension command, by command name. */
  readonly assigned: ReadonlyMap<string, string>
  readonly pageShortcuts: PageShortcutSettings
}

// A copy shortcut turned off keeps its key in Chrome, but showing the key would suggest it works
const shortcutOf = (action: Action, environment: ShortcutEnvironment): string | null => {
  const assigned = (command: string) => environment.assigned.get(command) ?? null
  return Match.valueTags(action, {
    CopyUrl: () =>
      environment.pageShortcuts.copyUrl ? assigned(KeyboardCommand.copyCurrentUrl) : null,
    CopyMarkdownLink: () =>
      environment.pageShortcuts.copyMarkdownLink
        ? assigned(KeyboardCommand.copyCurrentUrlAsMarkdown)
        : null,
    TakeScreenshot: () => null,
    TakeFullPageScreenshot: () => null,
    TogglePin: () => assigned(KeyboardCommand.quickPinToggle),
    ToggleFavorite: () => null,
    RenameTab: () => null,
    DuplicateTab: () => null,
    ReloadTab: () => null,
    HardReloadTab: () => null,
    OpenInSplitView: () => null,
    Unsplit: () => null,
    ReverseSplit: () => null,
    GoBackToPinnedUrl: () => null,
    ReplacePinnedUrl: () => null,
    ZoomIn: () => null,
    ZoomOut: () => null,
    ResetZoom: () => null,
    MoveTabToNewWindow: () => null,
    ViewSource: () => null,
    CloseTab: () => null,
    ArchiveTab: () => null,
    CloseOtherTabs: () => null,
    CloseTabsBelow: () => null,
    ToggleMute: () => null,
    MoveTabToSpace: () => null,
    CloseTemporaryTabs: () => null,
    UnloadOtherTabs: () => null,
    CreateSpace: () => null,
    RenameSpace: () => null,
    EditSpaceTheme: () => null,
    ToggleSidebar: () => assigned(KeyboardCommand.toggleSidePanel),
    OpenArchive: () => null,
    OpenDownloads: () => null,
    OpenMedia: () => null,
    SearchHistory: () => null,
    OpenSettings: () => null,
  })
}

const shortcutEnvironment = Effect.gen(function* () {
  const assigned = yield* (yield* KeyboardShortcuts).assigned.pipe(
    Effect.catch((error) =>
      Effect.as(
        Effect.logWarning("Couldn't read the assigned keys", error),
        new Map<string, string>(),
      ),
    ),
  )
  const { pageShortcuts } = yield* (yield* SettingsRepository).get
  return { assigned, pageShortcuts } satisfies ShortcutEnvironment
})

// Chrome keeps a pinned tab, which is how a Favorite is open, out of split views
const splitOf = (tab: BrowserTab, supportsSplitView: boolean): ActionTarget["split"] => {
  if (!supportsSplitView || tab.pinned) return "Unavailable"
  return Option.isSome(tab.splitViewId) ? "Split" : "Unsplit"
}

const kindOf = (tracked: TrackedTab): "Pinned" | "Temporary" | "LiveItem" => {
  if (tracked.pinned !== null) return "Pinned"
  return isTemporary(tracked) ? "Temporary" : "LiveItem"
}

const isWebPage = (url: string) => /^(https?|file):/i.test(url)

const nameOf = Effect.fnUntraced(function* (tab: BrowserTab, tracked: Option.Option<TrackedTab>) {
  const pageTitle = Option.getOrElse(tab.title, () => urlOf(tab))
  const pinned = Option.flatMap(tracked, (each) => Option.fromNullishOr(each.pinned))
  if (Option.isSome(pinned)) {
    return yield* Bookmarks.use((bookmarks) => bookmarks.get(pinned.value.bookmarkId)).pipe(
      Effect.map((bookmark) => bookmark.title),
      Effect.orElseSucceed(() => pageTitle),
    )
  }
  return Option.getOrElse(
    Option.flatMap(tracked, (each) => Option.fromNullishOr(each.titleOverride)),
    () => pageTitle,
  )
})

const actionTargetOf = Effect.fnUntraced(function* (tab: BrowserTab, workspace: Workspace) {
  const tabs = yield* Tabs
  const tracked = trackedTab(workspace, tab.id)
  return {
    name: yield* nameOf(tab, tracked),
    isWebPage: isWebPage(urlOf(tab)),
    isMuted: tab.muted,
    split: splitOf(tab, tabs.supportsSplitView),
    isFavorite: Option.isSome(favoriteOfTab(yield* (yield* KatipState).favoriteTabs.get, tab.id)),
    membership: Option.map(tracked, (each) => ({
      spaceId: each.spaceId,
      kind: kindOf(each),
      hasLeftPinnedUrl: each.pinned !== null && hasNavigatedAway(each.pinned.pinnedUrl, urlOf(tab)),
    })),
  } satisfies ActionTarget
})

const actionContextOf = Effect.fnUntraced(function* (callerWindowId: WindowId) {
  const state = yield* KatipState
  const workspace = yield* state.workspace.get
  const [activeTab] = yield* (yield* Tabs).query({ windowId: callerWindowId, active: true })
  return {
    activeTab:
      activeTab === undefined
        ? Option.none()
        : Option.some(yield* actionTargetOf(activeTab, workspace)),
    activeSpaceId: activeSpaceOf(workspace, callerWindowId),
    spaces: yield* state.spaces.get,
    isSidebarOpen: yield* (yield* SidebarHub).isSidePanelOpenIn(callerWindowId),
  } satisfies ActionContext
})

const english = makeTranslator("en")

const actionCandidates = Effect.fnUntraced(function* (callerWindowId: WindowId) {
  const context = yield* actionContextOf(callerWindowId)
  const translator = yield* currentTranslator
  const environment = yield* shortcutEnvironment
  return availableActions(context).map((action): ResultCandidate => {
    const title = actionTitle(action, context, translator)
    const otherNames = new Set([
      actionTitle(action, context, english),
      ...actionKeywords(action, translator),
      ...actionKeywords(action, english),
    ])
    otherNames.delete(title)
    return {
      kind: "Action",
      title,
      keywords: [...otherNames],
      url: "",
      lastUsedAt: Option.none(),
      isCurrent: false,
      result: { _tag: "Action", action, title, shortcut: shortcutOf(action, environment) },
    }
  })
})

const siteCommandCandidate = (
  command: ListedSiteCommand,
  englishTitle: string,
): ResultCandidate => ({
  kind: "Action",
  title: command.title,
  keywords: [
    ...(englishTitle === command.title ? [] : [englishTitle]),
    ...(command.keyword === null ? [] : [command.keyword]),
  ],
  url: "",
  lastUsedAt: Option.none(),
  isCurrent: false,
  result: {
    _tag: "SiteCommand",
    title: command.title,
    url: command.url,
    keyword: command.keyword,
    searches: searchesWithQuery(command.url),
    iconPageUrl: command.iconPageUrl,
  },
})

// Like the other commands, those Katip comes with can also be found by their English names
const siteCommandCandidates = Effect.gen(function* () {
  const list = yield* (yield* SiteCommands).get
  const englishTitles = listedSiteCommands(list, english).map((command) => command.title)
  return listedSiteCommands(list, yield* currentTranslator).map((command, at) =>
    siteCommandCandidate(command, englishTitles[at] ?? command.title),
  )
})

// The keywords of the commands come before the bundled bangs, so a keyword can take over a
// trigger of the list
/** The bangs of the commands in the list, and those over the bundled ones when bangs are on. */
const bangIndexesFor = Effect.fnUntraced(function* (commands: ReadonlyArray<ListedSiteCommand>) {
  const own = bangIndexOf(bangsOfSiteCommands(commands))
  if (!(yield* (yield* SettingsRepository).get).bangs) return { own, all: own }
  const bundled = yield* (yield* BangCatalog).contents.pipe(
    Effect.map((contents) => contents.index),
    Effect.catch((error) =>
      Effect.as(Effect.logWarning("Couldn't read the bundled bangs", error), emptyBangIndex),
    ),
  )
  return { own, all: layeredIndex(own, bundled) }
})

/**
 * The bangs offered while a trigger is typed: the commands in the list first, the ones people keep
 * at hand, then the rest. A ! alone offers the list's commands alone, as every bundled bang would
 * match it.
 */
const offeredBangs = (query: string, own: BangIndex, all: BangIndex, limit: number) => {
  if (Option.contains(triggerBeingTyped(query), "")) return own.startingWith("", limit)
  const fromList = bangSuggestionsFor(query, own, limit)
  const rest = bangSuggestionsFor(query, all, limit + fromList.length).filter(
    (match) => !fromList.some((listed) => listed.bang === match.bang),
  )
  return [...fromList, ...rest].slice(0, limit)
}

const bangResults = Effect.fnUntraced(function* (query: string) {
  // Most searches have no bang, and the bundled list is only read for one that might
  if (!query.includes("!")) return []
  const list = yield* (yield* SiteCommands).get
  const { own, all } = yield* bangIndexesFor(listedSiteCommands(list, yield* currentTranslator))
  const search = bangSearchIn(query, all)
  const suggestions = offeredBangs(query, own, all, BANG_SUGGESTION_LIMIT + 1)
    .filter((match) => !Option.exists(search, ({ bang }) => bang === match.bang))
    .slice(0, BANG_SUGGESTION_LIMIT)
  return [
    ...Option.toArray(search).map(({ bang, trigger, query: searched, url }): SpotlightResult => ({
      _tag: "SiteSearch",
      siteName: bang.name,
      trigger,
      query: searched,
      url,
      iconPageUrl: siteUrlOf(bang),
    })),
    ...suggestions.map(({ bang, trigger }): SpotlightResult => ({
      _tag: "BangSuggestion",
      siteName: bang.name,
      trigger,
      iconPageUrl: siteUrlOf(bang),
    })),
  ]
})

const bangResultsOrEmpty = (query: string) =>
  bangResults(query).pipe(
    Effect.catch((error) =>
      Effect.as(Effect.logWarning("Couldn't look up Spotlight's bangs", error), []),
    ),
  )

const opensBesideActiveTab = (candidate: ResultCandidate): boolean =>
  !candidate.isCurrent &&
  Match.valueTags(candidate.result, {
    OpenTab: (tab) => !tab.isFavorite && !tab.isInOtherWindow,
    Pin: (pin) => !pin.isSplit,
    Favorite: () => false,
    Space: () => false,
    Action: () => false,
    Bookmark: () => true,
    History: () => true,
    SiteCommand: () => true,
    SiteSearch: () => true,
    BangSuggestion: () => true,
    TurnOnHistorySearch: () => false,
    AllowFileUrls: () => false,
    OpenUrl: () => true,
    SearchWeb: () => true,
  })

const opensFile = (result: SpotlightResult) => result._tag === "OpenUrl" && isFileUrl(result.url)

// Not left to Chrome, which refuses a file URL to an extension not allowed to open them with a
// reason that says nothing to the reader. When the switch can't be read, Chrome is left to decide
const offeringToAllowFileUrls = Effect.fnUntraced(function* (
  results: ReadonlyArray<SpotlightResult>,
) {
  if (!results.some(opensFile)) return results
  const allowed = yield* Permissions.use((permissions) => permissions.allowsFileUrls).pipe(
    Effect.catch((error) =>
      Effect.as(Effect.logWarning("Couldn't read whether file URLs open", error), true),
    ),
  )
  if (allowed) return results
  return results.map((result): SpotlightResult =>
    opensFile(result) ? { _tag: "AllowFileUrls" } : result,
  )
})

const toResult = (entry: SpotlightEntry<ResultCandidate>): SpotlightResult =>
  Match.valueTags(entry, {
    Candidate: ({ candidate }) => candidate.result,
    OpenUrl: ({ url }): SpotlightResult => ({ _tag: "OpenUrl", url }),
    SearchWeb: ({ query }): SpotlightResult => ({ _tag: "SearchWeb", query }),
  })

/**
 * What one Spotlight finds things in as it's typed in, each read from Chrome once, by the first
 * search that needs it, and kept for the searches after it. The history needs the `history`
 * permission.
 */
export interface SpotlightSources {
  /** The pages visited in the last week, newest first, as they're matched. */
  readonly weekHistory: Effect.Effect<
    ReadonlyArray<Searchable<HistoryPage>>,
    BrowserApiError,
    History
  >
  /**
   * The pages visited most recently, newest first, as many as history mode can rank allowing for
   * typos while typing stays quick.
   */
  readonly recentHistory: Effect.Effect<ReadonlyArray<HistoryPage>, BrowserApiError, History>
  /** Every page in the history, newest first, as they're matched. */
  readonly wholeHistory: Effect.Effect<
    ReadonlyArray<Searchable<HistoryPage>>,
    BrowserApiError,
    History
  >
  /** Every bookmark, as they're matched. */
  readonly bookmarks: Effect.Effect<ReadonlyArray<Searchable<Bookmark>>, BrowserApiError, Bookmarks>
}

const historyPagesSince = (startTime: number, maxResults: number) =>
  History.use((history) => history.search({ text: "", maxResults, startTime }))

const asSearchablePages = (pages: ReadonlyArray<HistoryPage>) =>
  pages.map((page) => searchableOf(page, page.title, page.url))

/**
 * Makes the {@link SpotlightSources} of a Spotlight. Kept apart for each Spotlight rather than
 * shared by them all, which would leave out the pages visited and the bookmarks made since.
 */
export const makeSpotlightSources: Effect.Effect<SpotlightSources> = Effect.gen(function* () {
  const weekHistory = yield* Effect.cached(
    Effect.flatMap(Clock.currentTimeMillis, (now) =>
      Effect.map(historyPagesSince(now - WEEK, WEEK_HISTORY_SIZE), asSearchablePages),
    ),
  )
  const recentHistory = yield* Effect.cached(historyPagesSince(0, RECENT_HISTORY_SIZE))
  const wholeHistory = yield* Effect.cached(
    Effect.map(historyPagesSince(0, WHOLE_HISTORY_SIZE), asSearchablePages),
  )
  const bookmarks = yield* Effect.cached(
    Bookmarks.use((all) => all.getTree).pipe(
      Effect.map((tree) =>
        bookmarksUnder(tree).map((bookmark) =>
          searchableOf(bookmark, bookmark.title, bookmark.url),
        ),
      ),
    ),
  )
  return { weekHistory, recentHistory, wholeHistory, bookmarks }
})

/**
 * Reads what the usual search finds things in, before anything is typed: the history of the last
 * week with the `history` permission, then the bookmarks. Never fails.
 */
export const readAhead = (sources: SpotlightSources) =>
  // Not both at once: Chrome reads the bookmarks on the thread that opens Spotlight's window, and
  // read alongside the history while it opened, they held the window up by about 20 ms
  Effect.andThen(
    Effect.ignore(
      Effect.flatMap(searchesHistory, (granted) =>
        granted ? Effect.asVoid(sources.weekHistory) : Effect.void,
      ),
    ),
    Effect.ignore(sources.bookmarks),
  )

// Not every page ranked allowing for typos: over the whole history that takes longer than between
// keys. The recent pages are, and the older ones that hold the words as typed are added to them
const historyModePages = Effect.fnUntraced(function* (query: string, sources: SpotlightSources) {
  const recentPages = yield* sources.recentHistory
  const terms = searchTerms(query)
  if (terms.length === 0) {
    // Read while history mode lists the recent pages, so what's typed next waits for no reading
    yield* Effect.forkDetach(Effect.ignore(sources.wholeHistory))
    return recentPages
  }
  const recentUrls = new Set(recentPages.map((page) => page.url))
  const older = holding(terms, yield* sources.wholeHistory)
    .filter((page) => !recentUrls.has(page.url))
    .slice(0, HISTORY_MODE_LIMIT)
  return [...recentPages, ...older]
})

const historyModeResults = Effect.fnUntraced(function* (query: string, sources: SpotlightSources) {
  if (!(yield* searchesHistory)) {
    return [{ _tag: "TurnOnHistorySearch" }] satisfies ReadonlyArray<SpotlightResult>
  }
  const pages = yield* historyModePages(query, sources)
  return searchSpotlight(
    query,
    pages.filter((page) => isOpenableUrl(page.url)).map(historyCandidate),
    {
      mode: "History",
      now: yield* Clock.currentTimeMillis,
      limit: HISTORY_MODE_LIMIT,
    },
  ).map(toResult)
})

/** The theme of the Space shown in the `callerWindowId` window, or null for a window in no Space. */
export const activeSpaceTheme = Effect.fnUntraced(function* (callerWindowId: WindowId) {
  const state = yield* KatipState
  const spaces = yield* state.spaces.get
  return pipe(
    activeSpaceOf(yield* state.workspace.get, callerWindowId),
    Option.flatMap((spaceId) => Array.findFirst(spaces, (space) => space.id === spaceId)),
    Option.map((space) => space.theme),
    Option.getOrNull,
  )
})

/**
 * Finds the results to list for `query` in Spotlight opened over the `callerWindowId` window.
 *
 * @param sources - What the Spotlight searched in finds things in, read once for all its searches.
 *
 * @remarks
 * `Actions` returns commands only. `All` adds commands and the browsing history of the last week
 * (the latter only with the `history` permission) only when something has been typed. In `All`, a
 * bang typed with `!` (one of a command's keywords, or one of the bundled list while bangs are on)
 * puts its site search first, and a trigger being typed is followed by the bangs it can become.
 * `Site` returns the site search of the query's bang alone, or nothing when no bang in it is known.
 * `History` returns the whole browsing history alone, the pages of open tabs included, forgiving
 * typos in the pages visited most recently as `All` does; without the `history` permission, it
 * returns {@link SpotlightResult} `TurnOnHistorySearch` alone. `Split` searches as `All` does, for
 * what can be shown beside the active tab in a split view only: Katip's own commands, Spaces,
 * Favorites, pinned split views, the active tab and the tabs of other windows are left out. In
 * either, a file typed is offered as {@link SpotlightResult} `AllowFileUrls` instead while the
 * browser doesn't let Katip open file URLs.
 *
 * Never fails. When tabs or bookmarks can't be read, they're treated as having no results, and
 * only the items for opening the URL and searching the web are returned.
 */
export const findSpotlightResults = Effect.fnUntraced(function* (
  callerWindowId: WindowId,
  query: string,
  mode: SpotlightMode,
  sources: SpotlightSources,
) {
  if (mode === "History") {
    return {
      results: yield* historyModeResults(query, sources).pipe(
        Effect.catch((error) =>
          Effect.as(Effect.logWarning("Spotlight couldn't search history", error), []),
        ),
      ),
      spaceTheme: yield* activeSpaceTheme(callerWindowId),
    }
  }
  if (mode === "Site") {
    const bangs = yield* bangResultsOrEmpty(query)
    return {
      results: bangs.filter((result) => result._tag === "SiteSearch"),
      spaceTheme: yield* activeSpaceTheme(callerWindowId),
    }
  }
  const hasQuery = query.trim() !== ""
  const wantsActions = mode === "Actions" || (mode === "All" && hasQuery)
  const wantsSiteCommands = mode === "Actions" || hasQuery
  const nothing = Effect.succeed<ReadonlyArray<ResultCandidate>>([])
  // Not one after another: no part needs what another reads
  const [actions, siteCommands, bangs, others] = yield* Effect.all(
    [
      wantsActions
        ? actionCandidates(callerWindowId).pipe(
            Effect.catch((error) =>
              Effect.as(Effect.logWarning("Couldn't gather Spotlight commands", error), []),
            ),
          )
        : nothing,
      wantsSiteCommands
        ? siteCommandCandidates.pipe(
            Effect.catch((error) =>
              Effect.as(Effect.logWarning("Couldn't gather the site commands", error), []),
            ),
          )
        : nothing,
      // In command mode too: a bang typed there is chosen into the usual search
      bangResultsOrEmpty(query),
      mode === "All" || mode === "Split"
        ? gatherCandidates(callerWindowId, query, sources).pipe(
            Effect.catch((error) =>
              Effect.as(Effect.logWarning("Couldn't gather Spotlight results", error), []),
            ),
          )
        : nothing,
    ],
    { concurrency: "unbounded" },
  )
  const now = yield* Clock.currentTimeMillis
  // A ! alone is a bang about to be typed: pages with a ! in them, or a web search for it, would
  // only stand between it and the bangs
  if (query.trim() === "!") {
    return { results: bangs, spaceTheme: yield* activeSpaceTheme(callerWindowId) }
  }
  const candidates = [...others, ...actions, ...siteCommands]
  return {
    results: yield* offeringToAllowFileUrls([
      ...bangs,
      ...searchSpotlight(
        query,
        mode === "Split" ? candidates.filter(opensBesideActiveTab) : candidates,
        {
          mode: mode === "Split" ? "All" : mode,
          now,
          // Not cut short in command mode, which lists every command
          limit: mode === "Actions" ? Number.POSITIVE_INFINITY : RESULT_LIMIT,
        },
      ).map(toResult),
    ]),
    spaceTheme: yield* activeSpaceTheme(callerWindowId),
  }
})
