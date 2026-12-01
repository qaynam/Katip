import { describe, expect, it } from "vitest"
import { fitGrid, gridSizeOf, TAB_HEIGHT, TAB_WIDTH } from "./grid-layout"

// The space a switcher of the largest size has for its tabs
const WIDTH = 1168
const HEIGHT = 716

describe("laying the tabs out", () => {
  it("draws tabs the same size however many there are", () => {
    expect(
      new Set([1, 4, 9, 20, 200].map((count) => fitGrid(WIDTH, HEIGHT, count).tabWidth)),
    ).toStrictEqual(new Set([TAB_WIDTH]))
  })

  it("fits every count without scrolling", () => {
    expect(
      [1, 2, 5, 7, 10, 15, 20, 40, 200]
        .map((count) => gridSizeOf(fitGrid(WIDTH, HEIGHT, count)))
        .filter((grid) => grid === null || grid.width > WIDTH || grid.height > HEIGHT),
    ).toStrictEqual([])
  })

  it("shows five columns of four rows at the switcher's largest", () => {
    expect(fitGrid(WIDTH, HEIGHT, 200)).toMatchObject({ columns: 5, shown: 20 })
  })

  it("puts a few tabs in one row", () => {
    expect(fitGrid(WIDTH, HEIGHT, 3)).toMatchObject({ columns: 3, shown: 3 })
  })

  it("evens out the rows rather than leave a tab or two on their own", () => {
    expect(fitGrid(WIDTH, HEIGHT, 7)).toMatchObject({ columns: 4, shown: 7 })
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
    expect(gridSizeOf(fitGrid(WIDTH, HEIGHT, 7))).toStrictEqual({
      width: 4 * TAB_WIDTH + 3 * 8,
      height: 2 * TAB_HEIGHT + 8,
    })
  })
})
