import { Array, Iterable, Number, Option, Order, pipe } from "effect"
import {
  type MatchStrength,
  matchStrength,
  searchableTitle,
  searchableUrl,
  searchPhrase,
  searchTerms,
  typoMatcherFor,
} from "./search-text"
import { urlFromInput } from "./url-input"

export type CandidateKind =
  "OpenTab" | "Pin" | "Favorite" | "Space" | "Bookmark" | "History" | "Action"

/**
 * `All` searches candidates of every kind. `Actions` searches only the action (`Action`)
 * candidates, and `History` only the browsing history (`History`) candidates.
 */
export type SpotlightSearchMode = "All" | "Actions" | "History"

export interface SearchCandidate {
  readonly kind: CandidateKind
  readonly title: string
  /**
   * Other names matched the same way as the title, such as an action's name in a language other
   * than the one shown. A match on one of them still shows `title`.
   */
  readonly keywords?: ReadonlyArray<string>
  /** Empty for a candidate without a URL (a Space). */
  readonly url: string
  /** When it was last used, in epoch milliseconds. */
  readonly lastUsedAt: Option.Option<number>
  /** Whether it is the tab currently shown in the window Spotlight was opened from. */
  readonly isCurrent: boolean
}

export type SpotlightEntry<C> =
  | { readonly _tag: "Candidate"; readonly candidate: C }
  | { readonly _tag: "OpenUrl"; readonly url: string }
  | { readonly _tag: "SearchWeb"; readonly query: string }

export interface SpotlightSearchOptions {
  readonly mode: SpotlightSearchMode
  readonly now: number
  /** The most candidates to return. The open-URL and web search entries don't count toward it. */
  readonly limit: number
}

const strengthScore: Record<MatchStrength, number> = {
  Exact: 100,
  Prefix: 80,
  WordStart: 60,
  Substring: 40,
}

// A step below a substring: a title found only by forgiving a typo matches what was typed less
// surely than one holding it as typed
const TYPO_MATCH_SCORE = 20

// A URL match weighs the same as a title match one strength lower. Not the same weight as the
// title: the same site's host name recurs across URLs, so that site's pages would take the top
// whatever their titles
const URL_MATCH_DISCOUNT = 20

// The bonuses for kind and recent use together stay below one step of match strength (20).
// Reaching it would let when a page was opened outrank how well it matches what was typed, and
// narrowing the search would make the results harder to predict. Among matches of one strength,
// commands come first, as what was typed is more often meant to run one than to find a page; then
// the tabs already open, and the pages that would be opened anew. The kinds are further apart than
// the largest recency bonus, so recent use only orders candidates of the same kind
const kindBonus: Record<CandidateKind, number> = {
  Action: 16,
  OpenTab: 12,
  Pin: 8,
  Favorite: 8,
  Space: 8,
  Bookmark: 4,
  History: 0,
}
const RECENCY_BONUS_MAX = 3
const RECENCY_HALF_LIFE_MS = 24 * 60 * 60 * 1000

const recencyBonus = (lastUsedAt: Option.Option<number>, now: number): number =>
  Option.match(lastUsedAt, {
    onNone: () => 0,
    onSome: (usedAt) =>
      RECENCY_BONUS_MAX * 0.5 ** (Math.max(now - usedAt, 0) / RECENCY_HALF_LIFE_MS),
  })

interface SearchableText {
  /** The title, and the other names matched the same way as the title. */
  readonly titles: ReadonlyArray<string>
  readonly url: string
}

interface SearchTerm {
  readonly text: string
  /** Finds the term in a title with a typo or two. None for a term too short to forgive one. */
  readonly typoMatcher: Option.Option<(title: string) => boolean>
}

const searchTermOf = (text: string): SearchTerm => ({ text, typoMatcher: typoMatcherFor(text) })

const urlMatchStrength = (url: string, term: string): Option.Option<MatchStrength> => {
  const urlTerm = searchableUrl(term)
  return url === "" || urlTerm === "" ? Option.none() : matchStrength(url, urlTerm)
}

// Not URLs: one host name recurs across a site's pages, and a typo forgiven in it would bring up
// every one of them
const typoScore = (text: SearchableText, term: SearchTerm): Option.Option<number> =>
  Option.flatMap(term.typoMatcher, (matches) =>
    text.titles.some(matches) ? Option.some(TYPO_MATCH_SCORE) : Option.none(),
  )

const textScore = (text: SearchableText, term: SearchTerm): Option.Option<number> =>
  pipe(
    [
      ...text.titles.map((title) =>
        Option.map(matchStrength(title, term.text), (strength) => strengthScore[strength]),
      ),
      Option.map(
        urlMatchStrength(text.url, term.text),
        (strength) => strengthScore[strength] - URL_MATCH_DISCOUNT,
      ),
    ],
    Array.getSomes,
    Array.match({
      onEmpty: () => typoScore(text, term),
      onNonEmpty: (scores) => Option.some(Math.max(...scores)),
    }),
  )

const matchScore = (
  candidate: SearchCandidate,
  terms: Array.NonEmptyReadonlyArray<SearchTerm>,
  phrase: SearchTerm,
): Option.Option<number> => {
  const text = {
    titles: [candidate.title, ...(candidate.keywords ?? [])].map(searchableTitle),
    url: searchableUrl(candidate.url),
  }
  // Not terms.map: past a term the candidate lacks, the rest would be matched for nothing, typos
  // and all, and most candidates lack one
  const termScores = Option.all(Iterable.map(terms, (term) => textScore(text, term)))
  return Option.map(
    termScores,
    (scores) =>
      Number.sumAll(scores) +
      (terms.length > 1 ? Option.getOrElse(textScore(text, phrase), () => 0) : 0),
  )
}

// Whether `candidate` holds every term as typed, in a title or the URL, rather than only with a
// typo forgiven
const holdsAsTyped = (candidate: SearchCandidate, terms: ReadonlyArray<string>): boolean => {
  const titles = [candidate.title, ...(candidate.keywords ?? [])].map(searchableTitle)
  const url = searchableUrl(candidate.url)
  return terms.every(
    (term) =>
      titles.some((title) => Option.isSome(matchStrength(title, term))) ||
      Option.isSome(urlMatchStrength(url, term)),
  )
}

const byRecentUse = Order.flip(
  Order.mapInput(
    Option.makeOrder(Order.Number),
    (candidate: SearchCandidate) => candidate.lastUsedAt,
  ),
)

const suggestionsWithoutQuery = <C extends SearchCandidate>(
  candidates: ReadonlyArray<C>,
  limit: number,
): ReadonlyArray<C> => {
  const spaces = candidates.filter((candidate) => candidate.kind === "Space").slice(0, limit)
  const recentTabs = Array.sort(
    candidates.filter((candidate) => candidate.kind === "OpenTab" && !candidate.isCurrent),
    byRecentUse,
  )
  return [...recentTabs.slice(0, limit - spaces.length), ...spaces]
}

const byScoreDescending = Order.flip(
  Order.mapInput(Order.Number, ([, score]: readonly [unknown, number]) => score),
)

const rankMatches = <C extends SearchCandidate>(
  candidates: ReadonlyArray<C>,
  terms: Array.NonEmptyReadonlyArray<string>,
  phrase: string,
  now: number,
): ReadonlyArray<C> => {
  // Made once for the whole search: each typo matcher sets up a table over every character
  const termsToMatch = Array.map(terms, searchTermOf)
  const phraseToMatch: SearchTerm = { text: phrase, typoMatcher: Option.none() }
  return pipe(
    candidates.map((candidate) =>
      Option.map(
        matchScore(candidate, termsToMatch, phraseToMatch),
        (score) =>
          [
            candidate,
            score + kindBonus[candidate.kind] + recencyBonus(candidate.lastUsedAt, now),
          ] as const,
      ),
    ),
    Array.getSomes,
    Array.sort(byScoreDescending),
    Array.map(([candidate]) => candidate),
  )
}

const asEntries = <C>(ranked: ReadonlyArray<C>, limit: number): ReadonlyArray<SpotlightEntry<C>> =>
  ranked.slice(0, limit).map((candidate) => ({ _tag: "Candidate", candidate }))

type SingleKindMode = Exclude<SpotlightSearchMode, "All">

const kindSearchedIn: Record<SingleKindMode, CandidateKind> = {
  Actions: "Action",
  History: "History",
}

const listedWithoutQuery = <C extends SearchCandidate>(
  mode: SingleKindMode,
  candidates: ReadonlyArray<C>,
): ReadonlyArray<C> => (mode === "History" ? Array.sort(candidates, byRecentUse) : candidates)

const searchSingleKind = <C extends SearchCandidate>(
  mode: SingleKindMode,
  input: string,
  candidates: ReadonlyArray<C>,
  options: SpotlightSearchOptions,
): ReadonlyArray<SpotlightEntry<C>> => {
  const ofKind = candidates.filter((candidate) => candidate.kind === kindSearchedIn[mode])
  const terms = searchTerms(input)
  return asEntries(
    Array.isReadonlyArrayNonEmpty(terms)
      ? rankMatches(ofKind, terms, searchPhrase(input), options.now)
      : listedWithoutQuery(mode, ofKind),
    options.limit,
  )
}

/**
 * Returns the entries to list in Spotlight, from top to bottom.
 *
 * @remarks
 * In `All` with an empty input, lists the open tabs (except the one currently shown) by most
 * recent use, followed by the Spaces. When they don't fit the limit, the Spaces stay and the least
 * recently used tabs are dropped.
 * With an input, lists the candidates whose title or URL contains every term, strongest match
 * first, with an entry that searches the web for the input right after the first entry, as the
 * browser's address bar puts its search second. When the input looks like a URL, an entry that
 * opens it is added too: first when the input spells out the scheme or is a path from the root of
 * the disk, otherwise right after the candidates. When no candidate holds the input as typed, only with a typo forgiven, the entries
 * that open it or search for it come first instead, as in the browser's address bar: what was typed
 * is then more likely meant to be searched for.
 *
 * In `Actions`, returns only the action candidates: all of them in the given order for an empty
 * input, otherwise the matching ones, strongest match first. `History` does the same with the
 * history candidates, listing them by most recent use for an empty input. Neither adds an open-URL
 * or web search entry.
 */
export const searchSpotlight = <C extends SearchCandidate>(
  input: string,
  candidates: ReadonlyArray<C>,
  options: SpotlightSearchOptions,
): ReadonlyArray<SpotlightEntry<C>> => {
  if (options.mode !== "All") return searchSingleKind(options.mode, input, candidates, options)
  const terms = searchTerms(input)
  if (!Array.isReadonlyArrayNonEmpty(terms)) {
    return asEntries(suggestionsWithoutQuery(candidates, options.limit), options.limit)
  }

  const ranked = rankMatches(candidates, terms, searchPhrase(input), options.now).slice(
    0,
    options.limit,
  )
  const matches = asEntries(ranked, options.limit)
  const openUrl = Option.map(urlFromInput(input), ({ url, isExplicit }) => ({
    isExplicit,
    entry: { _tag: "OpenUrl", url } as const,
  }))
  const searchWeb = { _tag: "SearchWeb", query: input.trim() } as const
  if (!ranked.some((candidate) => holdsAsTyped(candidate, terms))) {
    return [...Option.toArray(openUrl).map(({ entry }) => entry), searchWeb, ...matches]
  }
  const openUrlFirst = Option.filter(openUrl, ({ isExplicit }) => isExplicit)
  const openUrlLast = Option.filter(openUrl, ({ isExplicit }) => !isExplicit)
  const [first, ...rest] = [
    ...Option.toArray(openUrlFirst).map(({ entry }) => entry),
    ...matches,
    ...Option.toArray(openUrlLast).map(({ entry }) => entry),
  ]
  return [...(first === undefined ? [] : [first]), searchWeb, ...rest]
}
