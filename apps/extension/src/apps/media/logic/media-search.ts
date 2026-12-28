import { Option } from "effect"
import type { MediaItem } from "#modules/media"
import { searchableTitle, searchableUrl, searchTerms, typoMatcherFor } from "#modules/spotlight"

interface SearchedText {
  /** All of it, for terms found as they are typed. */
  readonly whole: string
  /** Each line apart, for terms found with typos, which are looked for word by word. */
  readonly lines: ReadonlyArray<string>
}

// Not made ready again on every keystroke: the text on a screen runs long, and edits keep the
// context as it was
const searchedTexts = new WeakMap<object, SearchedText>()

const searchedTextOf = (item: MediaItem): SearchedText => {
  const context = item.context
  const known = context === null ? undefined : searchedTexts.get(context)
  if (known !== undefined) return known
  const lines = [
    searchableTitle(item.title),
    searchableUrl(item.pageUrl),
    ...[
      context?.description,
      context?.siteName,
      context?.author,
      context?.canonicalUrl,
      ...(context?.links ?? []).flatMap((link) => [link.text, link.href]),
      ...(context?.selectedText ?? "").split("\n"),
      ...(context?.visibleText ?? "").split("\n"),
    ].map((text) => searchableTitle(text ?? "")),
  ].filter((line) => line !== "")
  const text = { whole: lines.join("\n"), lines }
  if (context !== null) searchedTexts.set(context, text)
  return text
}

/** How many typos a term is found with in a text: none, one or more, or null when it isn't. */
const termFinder = (term: string) => {
  const typoMatcher = typoMatcherFor(term)
  return (text: SearchedText): number | null => {
    if (text.whole.includes(term)) return 0
    return Option.exists(typoMatcher, (matchesTypo) => text.lines.some(matchesTypo)) ? 1 : null
  }
}

/**
 * The media that hold every word of the query in their text, title, address or what their page
 * tells of itself, forgiving a typo or two in longer words as the Command Palette does. Those with
 * every word as it's typed come first, then those with the fewest words typed wrong, each in the
 * order given.
 */
export const searchMedia = (
  items: ReadonlyArray<MediaItem>,
  query: string,
): ReadonlyArray<MediaItem> => {
  const finders = searchTerms(query).map(termFinder)
  if (finders.length === 0) return items
  return items
    .flatMap((item) => {
      const text = searchedTextOf(item)
      let typos = 0
      for (const find of finders) {
        const found = find(text)
        if (found === null) return []
        typos += found
      }
      return [{ item, typos }]
    })
    .toSorted((a, b) => a.typos - b.typos)
    .map(({ item }) => item)
}
