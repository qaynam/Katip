import { Option, Schema } from "effect"
import { LocalePreference } from "#modules/i18n"
import { SpaceTheme } from "#modules/theme"
import { SplitViewId, TabId, WindowId } from "#platform/browser"
import { SplitSide } from "./sidebar-command"

export const TAB_SWITCHER_PORT_NAME = "katip/tab-switcher"

/** The tab switcher page's path from the extension's root. */
export const TAB_SWITCHER_PAGE_PATH = "switcher/index.html"

const CALLER_WINDOW_PARAM = "windowId"
const SPACE_THEME_PARAM = "theme"
const LOCALE_PARAM = "locale"

/**
 * What the tab switcher page draws its first frame with, from its URL, so that it opens in the
 * Space's colors and in its language rather than changing once they have been read.
 */
export interface TabSwitcherOpening {
  readonly callerWindowId: WindowId
  /** The theme of the Space shown in the calling window; null for a window in no Space. */
  readonly spaceTheme: SpaceTheme | null
  readonly locale: LocalePreference
}

const SpaceThemeParam = Schema.fromJsonString(Schema.NullOr(SpaceTheme))
const encodeSpaceThemeParam = Schema.encodeSync(SpaceThemeParam)

/** The URL of the tab switcher page for `opening`. */
export const tabSwitcherPageUrl = (
  extensionOrigin: string,
  opening: TabSwitcherOpening,
): string => {
  const url = new URL(TAB_SWITCHER_PAGE_PATH, extensionOrigin)
  url.searchParams.set(CALLER_WINDOW_PARAM, String(opening.callerWindowId))
  url.searchParams.set(SPACE_THEME_PARAM, encodeSpaceThemeParam(opening.spaceTheme))
  url.searchParams.set(LOCALE_PARAM, opening.locale)
  return url.href
}

const decodeOpeningParams = Schema.decodeUnknownOption(
  Schema.Struct({
    [CALLER_WINDOW_PARAM]: Schema.FiniteFromString.pipe(Schema.decodeTo(WindowId)),
    [SPACE_THEME_PARAM]: SpaceThemeParam,
    [LOCALE_PARAM]: LocalePreference,
  }),
)

/**
 * What the tab switcher page at `pageUrl` was opened with. None when any of it is missing or
 * malformed, as in a URL typed by hand.
 */
export const tabSwitcherOpeningOf = (pageUrl: string): Option.Option<TabSwitcherOpening> =>
  URL.canParse(pageUrl)
    ? Option.map(
        decodeOpeningParams(Object.fromEntries(new URL(pageUrl).searchParams)),
        (decoded) => ({
          callerWindowId: decoded[CALLER_WINDOW_PARAM],
          spaceTheme: decoded[SPACE_THEME_PARAM],
          locale: decoded[LOCALE_PARAM],
        }),
      )
    : Option.none()

/** A tab as the tab switcher shows it. */
export const SwitcherTab = Schema.Struct({
  tabId: TabId,
  windowId: WindowId,
  /** The page's title, or its address when it has none. */
  title: Schema.String,
  url: Schema.String,
  /** A JPEG data URL of the page as it was last seen; null for a page never pictured. */
  preview: Schema.NullOr(Schema.String),
  /** The side of the split view of `id` the tab shows on; null for a tab shown on its own. */
  split: Schema.NullOr(Schema.Struct({ id: SplitViewId, side: SplitSide })),
})
export type SwitcherTab = typeof SwitcherTab.Type

export const TabSwitcherClientMessage = Schema.TaggedUnion({
  Choose: { tabId: TabId },
})
export type TabSwitcherClientMessage = typeof TabSwitcherClientMessage.Type

export const TabSwitcherServerMessage = Schema.TaggedUnion({
  /**
   * The tabs to switch between, the most recently used first: the active tab of the window the
   * switcher was opened over leads.
   */
  Tabs: {
    tabs: Schema.Array(SwitcherTab),
    /**
     * Whether Katip may picture every page as it is seen. Without that, it pictures only the
     * page a shortcut is pressed on.
     */
    picturesEveryPage: Schema.Boolean,
  },
  /**
   * The page the switcher was opened over, pictured as its shortcut was pressed, which the switcher
   * draws blurred behind its tabs. Follows the tabs once it's taken; never sent when it couldn't
   * be.
   */
  Pictured: {
    tabId: TabId,
    /** A JPEG data URL. */
    image: Schema.String,
  },
  /** The switcher's shortcut was pressed again: the selection moves on to the next tab. */
  Advance: {},
  /** The chosen tab is in front, so the switcher can close. */
  Chosen: {},
})
export type TabSwitcherServerMessage = typeof TabSwitcherServerMessage.Type
