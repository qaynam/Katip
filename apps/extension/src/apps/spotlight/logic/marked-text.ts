import { searchableUrl, termRangesIn } from "#modules/spotlight"
import type { DetailPart } from "./result-display"

/** A piece of a text, marked where it holds what was typed. */
export interface TextPiece {
  readonly text: string
  readonly isMarked: boolean
}

/**
 * `text` in pieces, those where one of `terms` occurs marked, matched as searching matches them.
 *
 * @param terms - What was typed, as `searchTerms` makes it ready.
 */
export const markedPieces = (
  text: string,
  terms: ReadonlyArray<string>,
): ReadonlyArray<TextPiece> => {
  const pieces: Array<TextPiece> = []
  let at = 0
  for (const [start, end] of termRangesIn(text, terms)) {
    if (start > at) pieces.push({ text: text.slice(at, start), isMarked: false })
    pieces.push({ text: text.slice(start, end), isMarked: true })
    at = end
  }
  if (at < text.length || pieces.length === 0)
    pieces.push({ text: text.slice(at), isMarked: false })
  return pieces
}

// Listed without its scheme and www., an address is looked for without them too: typed with them,
// a term would be found nowhere in it
const addressTermsOf = (terms: ReadonlyArray<string>) =>
  terms.map(searchableUrl).filter((term) => term !== "")

/**
 * The line under a result's title in pieces, joined by a dot, with `terms` marked in the address
 * alone: marked in a Space's name or how long ago a page was visited, they would say nothing.
 */
export const markedDetail = (
  parts: ReadonlyArray<DetailPart>,
  terms: ReadonlyArray<string>,
): ReadonlyArray<TextPiece> =>
  parts.flatMap((part, index) => [
    ...(index === 0 ? [] : [{ text: " · ", isMarked: false }]),
    ...(part.isAddress
      ? markedPieces(part.text, addressTermsOf(terms))
      : [{ text: part.text, isMarked: false }]),
  ])
