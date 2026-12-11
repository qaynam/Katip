import { describe, expect, it } from "vitest"
import { SplitViewId, TabId, WindowId } from "#platform/browser"
import type { SplitSide, SwitcherTab } from "#protocol"
import { type GridCell, gridCellsOf, indexToGoBackTo } from "./grid-cells"

const tab = (title: string, split: [number, SplitSide] | null = null): SwitcherTab => ({
  tabId: TabId.make(title.charCodeAt(0)),
  windowId: WindowId.make(1),
  title,
  url: `https://${title.toLowerCase()}.example/`,
  preview: null,
  split: split === null ? null : { id: SplitViewId.make(split[0]), side: split[1] },
})

// Each cell as the tab's title, with "<" after the left side of a split view and ">" before the
// right side, and "_" for an empty cell
const drawn = (cells: ReadonlyArray<GridCell>) =>
  cells.map((cell) => {
    if (cell._tag === "Empty") return "_"
    if (cell.pane === "Left") return `${cell.tab.title}<`
    if (cell.pane === "Right") return `>${cell.tab.title}`
    return cell.tab.title
  })

const [a, b, c, d] = [tab("A"), tab("B"), tab("C"), tab("D")]
const [left, right] = [tab("L", [7, "Left"]), tab("R", [7, "Right"])]

describe("the cells of the switcher's grid", () => {
  it("hold the tabs in the order given, the two sides of a split view left then right in one row", () => {
    expect(drawn(gridCellsOf([a, right, b, left, c], 4, 2))).toStrictEqual([
      "A",
      "L<",
      ">R",
      "B",
      "C",
    ])
  })

  it("start a split view that would go on into the next row there, the next tab on its own taking its place", () => {
    expect(drawn(gridCellsOf([a, b, left, right, c, d], 3, 2))).toStrictEqual([
      "A",
      "B",
      "C",
      "L<",
      ">R",
      "D",
    ])
  })

  it("leave the end of the row empty for such a split view with no tab on its own after it", () => {
    expect(drawn(gridCellsOf([a, b, left, right], 3, 2))).toStrictEqual(["A", "B", "_", "L<", ">R"])
  })

  it("hold no more tabs than fit, the last left out", () => {
    expect(drawn(gridCellsOf([a, left, right, b, c], 2, 2))).toStrictEqual(["A", "B", "L<", ">R"])
  })

  it("draw each side of a split view on its own in a grid one column wide, or when a search left out the other", () => {
    expect([
      drawn(gridCellsOf([left, right], 1, 2)),
      drawn(gridCellsOf([a, right], 4, 1)),
    ]).toStrictEqual([
      ["L", "R"],
      ["A", "R"],
    ])
  })
})

describe("the tab to go back to", () => {
  it("is the first tab not shown where the switcher was opened, as the other side of a split view is", () => {
    const cells = gridCellsOf([left, a, right, b], 4, 1)

    expect([
      indexToGoBackTo(cells, left),
      indexToGoBackTo(gridCellsOf([a, b], 4, 1), a),
    ]).toStrictEqual([2, 1])
  })

  it("is the other side of the split view when no other tab is shown", () => {
    expect(indexToGoBackTo(gridCellsOf([right, left], 4, 1), right)).toBe(0)
  })
})
