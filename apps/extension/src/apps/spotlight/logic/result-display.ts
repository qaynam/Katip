import { Array, Match, Option } from "effect"
import { inputForTrigger } from "#modules/bangs"
import type { SpotlightMessageKey, Translator } from "#modules/i18n"
import { swatchOf } from "#modules/theme"
import type { SpotlightResult, SpotlightTarget } from "#protocol"
import { type ActionGlyph, actionGlyphOf } from "./action-glyph"
import { hostOf, readableAddress, readableUrl } from "./readable-url"
import { relativeTimeLabel } from "./relative-time"

export type ResultIcon =
  | {
      readonly _tag: "Favicon"
      readonly pageUrl: string
      readonly favIconUrl: string | null
      readonly title: string
    }
  | { readonly _tag: "Swatch"; readonly color: string }
  | { readonly _tag: "Search" }
  | { readonly _tag: "Glyph"; readonly glyph: ActionGlyph }

/** A piece of the line under a result's title, which shows its pieces joined by a dot. */
export interface DetailPart {
  readonly text: string
  /** Whether it is the result's address, where what was typed is marked as in the title. */
  readonly isAddress: boolean
}

export interface ResultDisplay {
  readonly title: string
  /**
   * Whether what was typed is marked in the title, as in a result found by its title. Not in one
   * whose title is what was typed, such as a web search, where all of it would be marked.
   */
  readonly marksTitle: boolean
  /** The line under the title. */
  readonly detail: string
  /** The line under the title, in the pieces it's joined from. */
  readonly detailParts: ReadonlyArray<DetailPart>
  readonly kindLabel: string
  readonly icon: ResultIcon
  /** The keys assigned to a command, as written for display. null unless a command has keys. */
  readonly shortcut: string | null
}

const addressPart = (url: string): DetailPart => ({ text: readableUrl(url), isAddress: true })

// The pieces missing or empty are left out
const detailOf = (
  parts: ReadonlyArray<DetailPart | string | null>,
): Pick<ResultDisplay, "detail" | "detailParts"> => {
  const detailParts = parts.flatMap((part): ReadonlyArray<DetailPart> => {
    if (part === null) return []
    const piece = typeof part === "string" ? { text: part, isAddress: false } : part
    return piece.text === "" ? [] : [piece]
  })
  return { detail: detailParts.map((part) => part.text).join(" · "), detailParts }
}

const favicon = (pageUrl: string, title: string, favIconUrl: string | null = null): ResultIcon => ({
  _tag: "Favicon",
  pageUrl,
  favIconUrl,
  title,
})

/** A result found by matching what was typed, without keys of its own. */
const found = (display: Omit<ResultDisplay, "marksTitle" | "shortcut">): ResultDisplay => ({
  ...display,
  marksTitle: true,
  shortcut: null,
})

const withoutShortcut = (
  display: Omit<ResultDisplay, "marksTitle" | "shortcut">,
): ResultDisplay => ({
  ...display,
  marksTitle: false,
  shortcut: null,
})

const kindLabels = {
  OpenTab: "spotlight.kind.tab",
  Pin: "spotlight.kind.pin",
  Favorite: "spotlight.kind.favorite",
  Space: "spotlight.kind.space",
  Bookmark: "spotlight.kind.bookmark",
  History: "spotlight.kind.history",
  Action: "spotlight.kind.command",
  SiteCommand: "spotlight.kind.command",
  SiteSearch: "spotlight.kind.siteSearch",
  BangSuggestion: "spotlight.kind.siteSearch",
  TurnOnHistorySearch: "spotlight.kind.command",
  AllowFileUrls: "spotlight.kind.command",
  OpenUrl: "spotlight.kind.openUrl",
  SearchWeb: "spotlight.kind.searchWeb",
} as const satisfies Record<SpotlightResult["_tag"], SpotlightMessageKey>

const openingDetails = {
  NewTab: "spotlight.detail.openInNewTab",
  CurrentTab: "spotlight.detail.openInThisTab",
  SplitView: "spotlight.detail.openOnTheRight",
} as const satisfies Record<SpotlightTarget, SpotlightMessageKey>

// A page without a name of its own comes with its URL in place of one
const titleOrUrl = (title: string, url: string) =>
  title.trim() === "" || title === url ? readableUrl(url) : title

const neutralSwatch = swatchOf({ hue: 0, chroma: 0 })

/**
 * @param now - The time a history page's "days ago" counts from, in epoch milliseconds.
 * @param translator - The language of the detail and kind. Titles show as the background sent them.
 * @param target - Where a URL chosen opens, as the detail of opening one says.
 */
export const displayOf = (
  result: SpotlightResult,
  now: number,
  translator: Translator<SpotlightMessageKey>,
  target: SpotlightTarget = "NewTab",
): ResultDisplay => {
  const { t } = translator
  const kindLabel = t(kindLabels[result._tag])
  const favoritesOf = (spaceName: string | null) =>
    [...(spaceName === null ? [] : [spaceName]), t("spotlight.detail.favorites")].join(" › ")
  const placeOfTab = (tab: Extract<SpotlightResult, { _tag: "OpenTab" }>) =>
    tab.isFavorite
      ? favoritesOf(tab.spaceName)
      : (tab.spaceName ?? t("spotlight.detail.notInSpace"))
  return Match.valueTags(result, {
    OpenTab: (tab) =>
      found({
        title: tab.title,
        ...detailOf([
          placeOfTab(tab),
          tab.isInOtherWindow ? t("spotlight.detail.otherWindow") : null,
          addressPart(tab.url),
        ]),
        kindLabel,
        icon: favicon(tab.url, tab.title, tab.favIconUrl),
      }),
    Pin: (pin) =>
      found({
        title: pin.title,
        ...detailOf([
          [pin.spaceName, ...pin.folderPath].join(" › "),
          pin.isSplit ? t("spotlight.detail.splitView") : addressPart(pin.url),
        ]),
        kindLabel,
        icon: favicon(pin.url, pin.title),
      }),
    Favorite: (favorite) => {
      const title = titleOrUrl(favorite.title, favorite.url)
      return found({
        title,
        ...detailOf([favoritesOf(favorite.spaceName), addressPart(favorite.url)]),
        kindLabel,
        icon: favicon(favorite.url, title),
      })
    },
    Space: (space) =>
      found({
        title: space.name,
        ...detailOf([
          space.isActive ? t("spotlight.detail.currentSpace") : t("spotlight.detail.switchToSpace"),
        ]),
        kindLabel,
        icon: {
          _tag: "Swatch",
          color: Option.getOrElse(
            Option.map(Array.head(space.theme.colors), swatchOf),
            () => neutralSwatch,
          ),
        },
      }),
    Bookmark: (bookmark) => {
      const title = titleOrUrl(bookmark.title, bookmark.url)
      return found({
        title,
        ...detailOf([addressPart(bookmark.url)]),
        kindLabel,
        icon: favicon(bookmark.url, title),
      })
    },
    History: (page) => {
      const title = titleOrUrl(page.title, page.url)
      return found({
        title,
        ...detailOf([
          addressPart(page.url),
          relativeTimeLabel(page.lastVisitedAt, now, translator),
        ]),
        kindLabel,
        icon: favicon(page.url, title),
      })
    },
    Action: (command): ResultDisplay => ({
      title: command.title,
      marksTitle: true,
      ...detailOf([]),
      kindLabel,
      icon: { _tag: "Glyph", glyph: actionGlyphOf(command.action) },
      shortcut: command.shortcut,
    }),
    SiteCommand: (command) =>
      found({
        title: command.title,
        // A command that searches has %s in its URL, which says nothing to the reader; its host
        // and keyword do
        ...detailOf(
          command.searches
            ? [
                command.keyword === null ? null : `!${command.keyword}`,
                Option.getOrNull(hostOf(command.iconPageUrl)),
              ]
            : [addressPart(command.url)],
        ),
        kindLabel,
        icon: favicon(command.iconPageUrl, command.title),
      }),
    SiteSearch: (search) =>
      withoutShortcut({
        title: search.query === "" ? search.siteName : search.query,
        ...detailOf([
          search.query === ""
            ? t("spotlight.detail.openSite", { site: search.siteName })
            : t("spotlight.detail.searchSite", { site: search.siteName }),
        ]),
        kindLabel,
        icon: favicon(search.iconPageUrl, search.siteName),
      }),
    BangSuggestion: (suggestion) =>
      withoutShortcut({
        title: suggestion.siteName,
        ...detailOf([`!${suggestion.trigger}`]),
        kindLabel,
        icon: favicon(suggestion.iconPageUrl, suggestion.siteName),
      }),
    TurnOnHistorySearch: () =>
      withoutShortcut({
        title: t("spotlight.historyOff.title"),
        ...detailOf([t("spotlight.historyOff.detail")]),
        kindLabel,
        icon: { _tag: "Glyph", glyph: "settings" },
      }),
    AllowFileUrls: () =>
      withoutShortcut({
        title: t("spotlight.fileUrlsOff.title"),
        ...detailOf([t("spotlight.fileUrlsOff.detail")]),
        kindLabel,
        icon: { _tag: "Glyph", glyph: "settings" },
      }),
    OpenUrl: ({ url }) =>
      withoutShortcut({
        title: readableAddress(url),
        ...detailOf([t(openingDetails[target])]),
        kindLabel,
        icon: favicon(url, url),
      }),
    SearchWeb: ({ query }) =>
      withoutShortcut({
        title: query,
        ...detailOf([t("spotlight.detail.searchTheWeb")]),
        kindLabel,
        icon: { _tag: "Search" },
      }),
  })
}

/** A site that a bang or a command's keyword searches, which Spotlight can be put in to type a query for. */
export interface BangMode {
  /** The trigger or keyword, written after ! to search the site. */
  readonly trigger: string
  readonly siteName: string
  /** A page of the site, for its favicon. */
  readonly iconPageUrl: string
}

/** The site Tab puts Spotlight in from the result, ready for the query. Null for anything else. */
export const bangModeOf = (result: SpotlightResult): BangMode | null => {
  switch (result._tag) {
    case "BangSuggestion":
      return { trigger: result.trigger, siteName: result.siteName, iconPageUrl: result.iconPageUrl }
    case "SiteSearch":
      return result.query === ""
        ? { trigger: result.trigger, siteName: result.siteName, iconPageUrl: result.iconPageUrl }
        : null
    case "SiteCommand":
      return result.searches && result.keyword !== null
        ? { trigger: result.keyword, siteName: result.title, iconPageUrl: result.iconPageUrl }
        : null
    default:
      return null
  }
}

/**
 * The site choosing the result puts Spotlight in, rather than opening anything. A site search is
 * opened even with nothing typed after its bang, which opens the site itself.
 */
export const bangModeOnChoosing = (result: SpotlightResult): BangMode | null =>
  result._tag === "SiteSearch" ? null : bangModeOf(result)

export const listModeOnChoosing = (result: SpotlightResult): "History" | "Split" | null => {
  if (result._tag !== "Action") return null
  if (result.action._tag === "SearchHistory") return "History"
  if (result.action._tag === "OpenInSplitView") return "Split"
  return null
}

/** Whether choosing the result needs the side panel open, which it may not be yet. */
export const opensSidePanel = (result: SpotlightResult): boolean => {
  if (result._tag !== "Action") return false
  const { action } = result
  return (
    action._tag === "OpenArchive" ||
    action._tag === "OpenDownloads" ||
    action._tag === "EditSpaceTheme" ||
    (action._tag === "ToggleSidebar" && !action.isOpen)
  )
}

/** What Spotlight searches for: in a site's mode, its bang followed by what is typed. */
export const searchTextIn = (mode: BangMode | null, typed: string): string =>
  mode === null ? typed : inputForTrigger(mode.trigger) + typed

/** Whether the result matched the query. Opening a URL and searching the web show up regardless. */
export const isMatchedCandidate = (result: SpotlightResult): boolean =>
  result._tag !== "OpenUrl" && result._tag !== "SearchWeb"
