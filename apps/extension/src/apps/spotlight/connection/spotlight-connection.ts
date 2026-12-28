import type { MediaId } from "#modules/media"
import type { SpaceTheme } from "#modules/theme"
import type { TabId } from "#platform/browser"
import type { SpotlightMode, SpotlightOutcome, SpotlightResult, SpotlightTarget } from "#protocol"

export interface SearchResponse {
  /** In display order, top first. */
  readonly results: ReadonlyArray<SpotlightResult>
  /** The theme of the current Space in the window that opened Spotlight. */
  readonly spaceTheme: SpaceTheme | null
}

export interface SpotlightConnection {
  /**
   * Never rejects. Resolves to null when the search didn't reach the background, the connection
   * closed before the response, or the background skipped it for a later search. Searches may
   * overlap; the caller decides which response belongs to the latest input.
   */
  readonly search: (query: string, mode: SpotlightMode) => Promise<SearchResponse | null>
  /**
   * Opens `result`, a page or search where `target` says. Never rejects. Resolves to null when the
   * choice didn't reach the background, or the connection closed before the outcome, leaving
   * unknown whether it opened.
   */
  readonly choose: (
    result: SpotlightResult,
    target: SpotlightTarget,
  ) => Promise<SpotlightOutcome | null>
  /**
   * Tells whether the screenshot of `tabId` kept as `mediaId` was copied, null when it wasn't to
   * be, for the notice on its page to say. Never rejects; resolves once heard, or once it can't be.
   */
  readonly tellScreenshotCopied: (
    tabId: TabId,
    mediaId: MediaId,
    copied: boolean | null,
  ) => Promise<void>
  /**
   * Calls `listener` with the page Spotlight was opened over once Katip has pictured it, at once if
   * it already has. Never calls it when Katip couldn't picture it.
   */
  readonly onPictured: (listener: (picture: SpotlightPicture) => void) => void
}

/** A picture of the page of a tab, taken as Spotlight opened. */
export interface SpotlightPicture {
  readonly tabId: TabId
  /** A JPEG data URL. */
  readonly image: string
}
