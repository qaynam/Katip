import { Effect, Option, Schema } from "effect"
import { Storage } from "#platform/browser"

// Local storage rather than session: an update Chrome installs as the browser starts is told about
// whenever a side panel next opens, however many restarts later
const UPDATED_TO_KEY = "katip/updates/updated-to"

/** Remembers that Katip was updated to `version`, for the side panel to tell about. */
export const rememberUpdate = (version: string) =>
  Storage.use((storage) => storage.local.set(UPDATED_TO_KEY, version))

/** The version Katip was last updated to, while the side panel hasn't told about it yet. */
export const untoldUpdate = Storage.use((storage) =>
  storage.local.getDecoded(UPDATED_TO_KEY, Schema.String),
).pipe(Effect.orElseSucceed(() => Option.none<string>()))

/** Stops telling about the update Katip was last updated to. */
export const forgetUpdate = Storage.use((storage) => storage.local.remove(UPDATED_TO_KEY))

// Not the release on GitHub: Katip's site lays the same notes out to read, with how many changes
// of each kind
const WHATS_NEW_URL = "https://katip.qaynam.dev/whats-new/"

/** The notes of `version` on Katip's site. */
export const whatsNewPageOf = (version: string): string => `${WHATS_NEW_URL}#v${version}`
