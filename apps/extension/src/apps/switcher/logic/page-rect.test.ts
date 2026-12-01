import { describe, expect, it } from "vitest"
import { pageRectIn } from "./page-rect"

const window = { left: 100, top: 50, width: 1440, height: 900 }

describe("where a page shows on the screen", () => {
  it("is at the bottom of its window, at its left with the side panel on the right", () => {
    expect(pageRectIn(window, { width: 1100, height: 820 }, "right")).toStrictEqual({
      left: 100,
      top: 130,
      width: 1100,
      height: 820,
    })
  })

  it("is past the side panel with the side panel on the left", () => {
    expect(pageRectIn(window, { width: 1100, height: 820 }, "left")).toStrictEqual({
      left: 440,
      top: 130,
      width: 1100,
      height: 820,
    })
  })
})
