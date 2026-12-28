export {
  type CandidateKind,
  type SearchCandidate,
  searchSpotlight,
  type SpotlightEntry,
  type SpotlightSearchMode,
  type SpotlightSearchOptions,
} from "./spotlight-search"
export {
  searchableTitle,
  searchableUrl,
  searchTerms,
  termRangesIn,
  type TextRange,
  typoMatcherFor,
} from "./search-text"
export { isFileUrl, type UrlInput, urlFromInput } from "./url-input"
export {
  DEFAULT_SPOTLIGHT_POSITION,
  SPOTLIGHT_LAYOUTS,
  SPOTLIGHT_ROW_HEIGHT,
  SPOTLIGHT_SEARCH_HEIGHT,
  type SpotlightLayout,
  SpotlightPosition,
  SpotlightSize,
} from "./spotlight-size"
export { spotlightBoundsOver } from "./window-placement"
