import { Array, Effect, Option } from "effect"
import { SettingsRepository } from "#modules/settings"
import { SPOTLIGHT_LAYOUTS, SPOTLIGHT_SEARCH_HEIGHT, spotlightBoundsOver } from "#modules/spotlight"
import { type BrowserTab, Tabs, type WindowBounds, type WindowId, Windows } from "#platform/browser"
import { KeyboardShortcuts } from "#platform/keyboard-shortcuts"
import { callerWindowOfSpotlight, SPOTLIGHT_PAGE_PATH, spotlightPageUrl } from "#protocol"
import { ExtensionInfo } from "./extension-info"
import { SpotlightHub } from "./spotlight-hub"
import { activeSpaceTheme } from "./spotlight-results"
import { urlOf } from "./tab-admission"
import { pictureShownTab, type TabPicture } from "./tab-switcher"

// The title bar's height differs between systems, which only the page can measure. It sets the
// height exactly once loaded; this keeps the window from opening visibly taller than that
const TITLE_BAR_ALLOWANCE = 28

const isSpotlightPage = (extensionOrigin: string) => (tab: BrowserTab) =>
  urlOf(tab).startsWith(new URL(SPOTLIGHT_PAGE_PATH, extensionOrigin).href)

/**
 * Opens Spotlight over the `callerWindowId` window, at the size and in the place chosen in the
 * settings.
 *
 * @param address - The active tab's address, to open Spotlight with it typed so as to edit it, as
 *   the address bar does. What's chosen then opens in that tab rather than a new one.
 *
 * @remarks
 * If Spotlight is already open for that window, brings it to the front instead of opening another,
 * unless an address is to be edited, which needs one opened with it. One open for a different
 * window is closed, then opened again.
 * Never opens over a window without Spaces (popups and devtools).
 * On macOS it opens behind the calling window, and the page brings it to the front once it has
 * drawn its first frame.
 */
export const openSpotlight = Effect.fn("openSpotlight")(function* (
  callerWindowId: WindowId,
  address: string | null = null,
) {
  const windows = yield* Windows
  const tabs = yield* Tabs
  const { origin } = yield* ExtensionInfo
  // Read all at once, though only the open Spotlight is needed when it serves the caller already:
  // read one after another, each would hold the opening of the window up by a round trip to the
  // browser
  const [allTabs, caller, [shown], settings, spaceTheme, opensBehind] = yield* Effect.all(
    [
      tabs.query({}),
      windows.get(callerWindowId),
      tabs.query({ windowId: callerWindowId, active: true }),
      (yield* SettingsRepository).get,
      activeSpaceTheme(callerWindowId),
      (yield* KeyboardShortcuts).isMac.pipe(Effect.orElseSucceed(() => false)),
    ],
    { concurrency: "unbounded" },
  )
  const opened = Array.findFirst(allTabs, isSpotlightPage(origin))
  if (Option.isSome(opened)) {
    const spotlight = opened.value
    const servesCaller =
      spotlight.windowId === callerWindowId ||
      Option.contains(callerWindowOfSpotlight(urlOf(spotlight)), callerWindowId)
    if (servesCaller && address === null) {
      yield* windows.update(spotlight.windowId, { focused: true })
      return
    }
    yield* windows.remove(spotlight.windowId)
  }
  if (!Option.contains(caller.type, "normal")) return
  // Pictured for Spotlight to draw behind its results: the page a shortcut was pressed on, which
  // the shortcut lets Katip picture, or any page once Katip may picture every page
  if (shown !== undefined) {
    const tabId = shown.id
    yield* (yield* SpotlightHub).picture(
      Effect.map(
        pictureShownTab(shown),
        Option.map((image): TabPicture => ({ tabId, image })),
      ),
    )
  }
  // Read while the window opens, which takes longer. Not once Spotlight has answered its first
  // search: the keys typed as soon as it shows, and Enter after them, would wait for the reading
  yield* (yield* SpotlightHub).readAheadForNext
  const { spotlightSize, spotlightPosition, locale } = settings
  const boundsOver = (callerBounds: WindowBounds) => {
    const full = spotlightBoundsOver(callerBounds, spotlightSize, spotlightPosition)
    return SPOTLIGHT_LAYOUTS[spotlightSize].collapses
      ? { ...full, height: SPOTLIGHT_SEARCH_HEIGHT + TITLE_BAR_ALLOWANCE }
      : full
  }
  yield* windows.create({
    url: spotlightPageUrl(origin, {
      callerWindowId,
      spaceTheme,
      size: spotlightSize,
      locale,
      address,
    }),
    type: "popup",
    // Not opened in front on macOS: there a new window shows black until the page's first frame,
    // which flashes over a light theme, while one opened unfocused goes behind the focused window
    // and draws there unseen. Elsewhere an unfocused window still opens in front, black all the
    // same
    focused: !opensBehind,
    ...Option.getOrElse(Option.map(caller.bounds, boundsOver), () => ({})),
  })
})
