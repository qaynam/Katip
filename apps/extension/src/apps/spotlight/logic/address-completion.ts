import type { SpotlightResult } from "#protocol"
import { readableAddress, readableUrl } from "./readable-url"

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

// The first form of an address that goes on from `typed`, or that is just what's typed when
// `orSame`
const formAfter = (typed: string, url: string, orSame: boolean): string | undefined => {
  const typedLower = typed.toLowerCase()
  return typedFormsOf(url).find(
    (form) =>
      (orSame ? form.length >= typed.length : form.length > typed.length) &&
      form.toLowerCase().startsWith(typedLower),
  )
}

// The first page of a web address's site, which has nothing after the host
const sitePageOf = (address: string): string | null => {
  if (!URL.canParse(address)) return null
  const { protocol, host } = new URL(address)
  return protocol === "http:" || protocol === "https:" ? `${protocol}//${host}/` : null
}

const isSameAddress = (one: string, other: string) =>
  URL.canParse(one) && URL.canParse(other) && new URL(one).href === new URL(other).href

const isPageAt = (url: string) => (result: SpotlightResult) => {
  const address = result._tag === "OpenUrl" ? result.url : addressOf(result)
  return address !== null && isSameAddress(address, url)
}

/**
 * The rest of the address of `result` after `typed`, as the browser's address bar fills it in.
 * Empty when `result` has no address, when its address doesn't start with `typed`, or when `typed`
 * has a space, which no address has.
 */
const addressCompletionOf = (typed: string, result: SpotlightResult | undefined): string => {
  if (result === undefined || typed === "" || /\s/.test(typed)) return ""
  const address = addressOf(result)
  if (address === null) return ""
  return formAfter(typed, address, false)?.slice(typed.length) ?? ""
}

/** What Spotlight lists, and fills in after what's typed, while an address is edited. */
export interface AddressSuggestion {
  readonly results: ReadonlyArray<SpotlightResult>
  /** The rest of the top result's address after what's typed; empty when nothing is filled in. */
  readonly completion: string
}

/**
 * The results listed and the rest of the address filled in after `typed`, as the browser's address
 * bar suggests them: while `typed` is part of the site of the top result's address, the site's
 * first page goes to the top, with the web search right below it, and its host is filled in.
 * Typed past the host, the rest of the top result's address is filled in instead.
 *
 * @remarks
 * The site's page is the result for it already among `results` when there is one, and a new
 * `OpenUrl` result otherwise.
 */
export const addressSuggestionOf = (
  typed: string,
  results: ReadonlyArray<SpotlightResult>,
): AddressSuggestion => {
  const [top] = results
  const asListed = { results, completion: addressCompletionOf(typed, top) }
  const address = top === undefined ? null : addressOf(top)
  const sitePage = address === null ? null : sitePageOf(address)
  if (address === null || sitePage === null || typed === "" || /\s/.test(typed)) return asListed
  const form = formAfter(typed, sitePage, true)
  if (isSameAddress(address, sitePage) || form === undefined) return asListed
  const site = results.find(isPageAt(sitePage)) ?? { _tag: "OpenUrl", url: sitePage }
  const rest = results.filter((result) => result !== site)
  const searchWeb = rest.filter((result) => result._tag === "SearchWeb")
  return {
    results: [site, ...searchWeb, ...rest.filter((result) => result._tag !== "SearchWeb")],
    completion: form.slice(typed.length),
  }
}

/**
 * What the field shows for `result` once it's selected with the arrow keys, as the browser's
 * address bar shows a suggestion: its address as {@link readableAddress} shows it, or the words a
 * web search is for. null for a result with neither, for which the field keeps what's typed.
 */
export const fieldTextOf = (result: SpotlightResult | undefined): string | null => {
  if (result === undefined) return null
  if (result._tag === "OpenUrl") return readableAddress(result.url)
  if (result._tag === "SearchWeb") return result.query
  const address = addressOf(result)
  return address === null ? null : readableAddress(address)
}
