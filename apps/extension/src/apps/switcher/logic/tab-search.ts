import { searchableTitle, searchableUrl, searchTerms } from "#modules/spotlight"
import type { SwitcherTab } from "#protocol"

/**
 * The tabs whose title or address holds every word of `query`, in the order given: all of them
 * for a blank query.
 *
 * @remarks
 * Not matched allowing for typos, as the Command Palette does: a tab let in by a near miss would be
 * the one Enter switches to, ahead of the tab meant.
 */
export const tabsMatching = (
  tabs: ReadonlyArray<SwitcherTab>,
  query: string,
): ReadonlyArray<SwitcherTab> => {
  const terms = searchTerms(query)
  if (terms.length === 0) return tabs
  return tabs.filter((tab) => {
    const title = searchableTitle(tab.title)
    const url = searchableUrl(tab.url)
    return terms.every((term) => title.includes(term) || url.includes(term))
  })
}
