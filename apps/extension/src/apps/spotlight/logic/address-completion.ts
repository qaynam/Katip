import type { SpotlightResult } from "#protocol"
import { readableUrl } from "./readable-url"

const addressOf = (result: SpotlightResult): string | null => {
  switch (result._tag) {
    case "OpenTab":
    case "Pin":
    case "Favorite":
    case "Bookmark":
    case "History":
      return result.url
    default:
      return null
  }
}

// The ways an address is typed from its start: whole, without its scheme, and as listed
const typedFormsOf = (url: string): ReadonlyArray<string> => [
  url,
  url.replace(/^https?:\/\//, "").replace(/\/$/, ""),
  readableUrl(url),
]

/**
 * The rest of the address of `result` after `typed`, as the browser's address bar fills it in.
 * Empty when `result` has no address, when its address doesn't start with `typed`, or when `typed`
 * has a space, which no address has.
 */
export const addressCompletionOf = (typed: string, result: SpotlightResult | undefined): string => {
  if (result === undefined || typed === "" || /\s/.test(typed)) return ""
  const address = addressOf(result)
  if (address === null) return ""
  const typedLower = typed.toLowerCase()
  const form = typedFormsOf(address).find(
    (candidate) =>
      candidate.length > typed.length && candidate.toLowerCase().startsWith(typedLower),
  )
  return form === undefined ? "" : form.slice(typed.length)
}

/**
 * What the field shows for `result` once it's selected with the arrow keys, as the browser's
 * address bar shows a suggestion: its address, or the words a web search is for. null for a result
 * with neither, for which the field keeps what's typed.
 */
export const fieldTextOf = (result: SpotlightResult | undefined): string | null => {
  if (result === undefined) return null
  if (result._tag === "OpenUrl") return result.url
  if (result._tag === "SearchWeb") return result.query
  return addressOf(result)
}
