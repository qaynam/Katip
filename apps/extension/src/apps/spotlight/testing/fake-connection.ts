import type { MediaId } from "#modules/media"
import type { TabId } from "#platform/browser"
import type { SpotlightMode, SpotlightOutcome, SpotlightResult, SpotlightTarget } from "#protocol"
import type {
  SearchResponse,
  SpotlightConnection,
  SpotlightPicture,
} from "../connection/spotlight-connection"

export interface RecordedSearch {
  readonly query: string
  readonly mode: SpotlightMode
}

interface PendingSearch extends RecordedSearch {
  readonly resolve: (response: SearchResponse | null) => void
}

export interface FakeConnection extends SpotlightConnection {
  /** In the order they were made. */
  readonly searches: ReadonlyArray<RecordedSearch>
  readonly chosen: ReadonlyArray<SpotlightResult>
  readonly targets: ReadonlyArray<SpotlightTarget>
  /** What was told of copying each screenshot kept, in order. */
  readonly copiesTold: ReadonlyArray<{
    readonly tabId: TabId
    readonly mediaId: MediaId
    readonly copied: boolean | null
  }>
  /** Answers the oldest unanswered search for `query`. */
  readonly answer: (
    query: string,
    results: ReadonlyArray<SpotlightResult>,
    options?: { readonly unreachable?: boolean },
  ) => Promise<void>
}

export interface FakeConnectionOptions {
  /**
   * When given, every search is answered at once with these results. Otherwise each search waits
   * for {@link FakeConnection.answer}.
   */
  readonly respond?: (query: string, mode: SpotlightMode) => ReadonlyArray<SpotlightResult>
  readonly outcome?: SpotlightOutcome
  /** The page Spotlight was opened over, as pictured. None by default. */
  readonly pictured?: SpotlightPicture
}

/** Stands in for the background, letting a test decide what each response holds and when it comes. */
export const createFakeConnection = (options: FakeConnectionOptions = {}): FakeConnection => {
  const searches: Array<RecordedSearch> = []
  const chosen: Array<SpotlightResult> = []
  const targets: Array<SpotlightTarget> = []
  const copiesTold: Array<{ tabId: TabId; mediaId: MediaId; copied: boolean | null }> = []
  const pending: Array<PendingSearch> = []

  return {
    searches,
    chosen,
    targets,
    copiesTold,
    search: (query, mode) => {
      searches.push({ query, mode })
      const { respond } = options
      if (respond !== undefined) {
        return Promise.resolve({ results: respond(query, mode), spaceTheme: null })
      }
      return new Promise((resolve) => pending.push({ query, mode, resolve }))
    },
    onPictured: (listener) => {
      if (options.pictured !== undefined) listener(options.pictured)
    },
    choose: (result, target) => {
      chosen.push(result)
      targets.push(target)
      return Promise.resolve(options.outcome ?? { _tag: "Succeeded" })
    },
    tellScreenshotCopied: (tabId, mediaId, copied) => {
      copiesTold.push({ tabId, mediaId, copied })
      return Promise.resolve()
    },
    answer: async (query, results, answerOptions = {}) => {
      const index = pending.findIndex((search) => search.query === query)
      if (index === -1) throw new Error(`No search for "${query}"`)
      const [search] = pending.splice(index, 1)
      if (search === undefined) throw new Error(`No search for "${query}"`)
      search.resolve(answerOptions.unreachable === true ? null : { results, spaceTheme: null })
      await Promise.resolve()
    },
  }
}
