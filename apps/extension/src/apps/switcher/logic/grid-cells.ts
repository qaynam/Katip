import type { SplitSide, SwitcherTab } from "#protocol"

/** A tab in the switcher's grid. */
export interface TabCell {
  readonly _tag: "Tab"
  readonly tab: SwitcherTab
  /**
   * The side of the split view the tab shows on, which the grid draws as one card with the tab of
   * the other side beside it; null for a tab drawn on its own.
   */
  readonly pane: SplitSide | null
}

/** A place in the switcher's grid: a tab, or one left empty. */
export type GridCell = TabCell | { readonly _tag: "Empty" }

type Unit = readonly [SwitcherTab] | readonly [left: SwitcherTab, right: SwitcherTab]

// A search may find only one side of a split view, which then stands on its own
const unitsOf = (tabs: ReadonlyArray<SwitcherTab>): ReadonlyArray<Unit> => {
  const taken = new Set<SwitcherTab>()
  return tabs.flatMap((tab): ReadonlyArray<Unit> => {
    if (taken.has(tab)) return []
    const { split } = tab
    const partner =
      split === null
        ? undefined
        : tabs.find((other) => other !== tab && other.split?.id === split.id)
    if (split === null || partner === undefined) return [[tab]]
    taken.add(partner)
    return [split.side === "Left" ? [tab, partner] : [partner, tab]]
  })
}

const alone = (tab: SwitcherTab): GridCell => ({ _tag: "Tab", tab, pane: null })

/**
 * The cells of a grid `columns` wide and `rows` tall holding `tabs` in the order given, the two
 * tabs of a split view side by side in one row, left then right, as their window shows them. The
 * tabs that don't fit are the last.
 *
 * @remarks
 * A split view that would start at the end of a row, to go on into the next, swaps places with the
 * first tab after it on its own; with none, the end of the row is left empty. In a grid one column
 * wide, every tab stands on its own.
 */
export const gridCellsOf = (
  tabs: ReadonlyArray<SwitcherTab>,
  columns: number,
  rows: number,
): ReadonlyArray<GridCell> => {
  const capacity = columns * rows
  const waiting = [...unitsOf(tabs)]
  const cells: Array<GridCell> = []
  while (cells.length < capacity) {
    const [next] = waiting
    if (next === undefined) break
    if (next.length === 1 || columns < 2) {
      waiting.shift()
      cells.push(...next.map(alone))
    } else if (cells.length % columns === columns - 1) {
      const single = waiting.findIndex((unit) => unit.length === 1)
      const [moved] = single === -1 ? [] : waiting.splice(single, 1)
      cells.push(moved === undefined ? { _tag: "Empty" } : alone(moved[0]))
    } else {
      waiting.shift()
      cells.push({ _tag: "Tab", tab: next[0], pane: "Left" })
      cells.push({ _tag: "Tab", tab: next[1], pane: "Right" })
    }
  }
  const shown = cells.slice(0, capacity)
  while (shown.at(-1)?._tag === "Empty") shown.pop()
  return shown
}

/**
 * Where in `cells` the tab to go back to from `leftFrom` is: the first tab not shown with it,
 * as the other side of its split view is; failing that, the first other tab.
 */
export const indexToGoBackTo = (cells: ReadonlyArray<GridCell>, leftFrom: SwitcherTab): number => {
  const showsWithLeftFrom = (tab: SwitcherTab) =>
    tab.tabId === leftFrom.tabId || (leftFrom.split !== null && tab.split?.id === leftFrom.split.id)
  const elsewhere = cells.findIndex((cell) => cell._tag === "Tab" && !showsWithLeftFrom(cell.tab))
  if (elsewhere !== -1) return elsewhere
  return Math.max(
    0,
    cells.findIndex((cell) => cell._tag === "Tab" && cell.tab.tabId !== leftFrom.tabId),
  )
}
