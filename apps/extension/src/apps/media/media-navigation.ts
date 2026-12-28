import { Option } from "effect"
import type { MediaId } from "#modules/media"
import { mediaIdOfHash } from "#protocol"

/** Where the media page is, in the page's address: a piece being edited, or all the media. */
export interface MediaNavigation {
  /** Goes to `id`, as a page to come back from with the browser's Back button. */
  readonly open: (id: MediaId) => void
  /** Goes back to all the media. */
  readonly showAll: () => void
  /** Calls `listener` with the piece the address shows, once going back or forward changes it. */
  readonly watch: (listener: (id: MediaId | null) => void) => () => void
}

const OPENED_FROM_ALL = "katip/opened-from-all"

/** Keeps the media page's place in the browser's history, in the address's fragment. */
export const historyNavigation = (): MediaNavigation => ({
  open: (id) => history.pushState(OPENED_FROM_ALL, "", `#${encodeURIComponent(id)}`),
  // Not a new place in the history when the piece was opened from all the media: Back would then
  // lead to the piece again
  showAll: () => {
    if (history.state === OPENED_FROM_ALL) history.back()
    else history.replaceState(null, "", location.pathname)
  },
  watch: (listener) => {
    const told = () => listener(Option.getOrNull(mediaIdOfHash(location.hash)))
    window.addEventListener("popstate", told)
    return () => window.removeEventListener("popstate", told)
  },
})
