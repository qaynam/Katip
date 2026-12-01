import { describe, expect, it } from "vitest"
import { fitGrid, gridSizeOf, MAX_TAB_WIDTH, MIN_TAB_WIDTH } from "./grid-layout"

// The space a switcher of the usual size has for its tabs
const WIDTH = 1168
const HEIGHT = 660

describe("laying the tabs out", () => {
  it("fits every count without scrolling", () => {
    expect(
      [1, 2, 5, 7, 10, 12, 15, 40, 200]
        .map((count) => gridSizeOf(fitGrid(WIDTH, HEIGHT, count)))
        .filter((grid) => grid === null || grid.width > WIDTH || grid.height > HEIGHT),
    ).toStrictEqual([])
  })

  it("shows every tab while they fit at the narrowest width, as large as they fit", () => {
    expect(fitGrid(WIDTH, HEIGHT, 10)).toStrictEqual({
      columns: 4,
      tabWidth: 285,
      pictureHeight: 160,
      shown: 10,
    })
  })

  it("draws a few tabs no wider than the widest width, in rows as full as can be", () => {
    expect(fitGrid(WIDTH, HEIGHT, 4)).toStrictEqual({
      columns: 2,
      tabWidth: MAX_TAB_WIDTH,
      pictureHeight: 180,
      shown: 4,
    })
  })

  it("shows only as many of the most recent as fit at the narrowest width when there are more", () => {
    const { tabWidth, shown } = fitGrid(WIDTH, HEIGHT, 200)

    expect({ atLeastNarrowest: (tabWidth ?? 0) >= MIN_TAB_WIDTH, shown }).toStrictEqual({
      atLeastNarrowest: true,
      shown: 15,
    })
  })

  it("draws pictures 16:9, as wide to tall as most pages show", () => {
    expect(
      [2, 10, 15, 200].map((count) => {
        const { tabWidth, pictureHeight } = fitGrid(WIDTH, HEIGHT, count)
        return pictureHeight === Math.floor(((tabWidth ?? 0) * 9) / 16)
      }),
    ).toStrictEqual([true, true, true, true])
  })

  it("shows every tab, in rows of four, while the space isn't known yet", () => {
    expect(fitGrid(0, 0, 10)).toStrictEqual({
      columns: 4,
      tabWidth: null,
      pictureHeight: null,
      shown: 10,
    })
  })
})

describe("the size of a grid", () => {
  it("is what its tabs and the gaps between them take", () => {
    expect(gridSizeOf({ columns: 4, tabWidth: 285, pictureHeight: 160, shown: 10 })).toStrictEqual({
      width: 4 * 285 + 3 * 8,
      height: 3 * (160 + 54) + 2 * 8,
    })
  })
})
