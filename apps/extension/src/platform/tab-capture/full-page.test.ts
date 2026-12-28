import { describe, expect, it } from "vitest"
import { framePlanOf, type PageMeasure } from "./full-page"

const page = (overrides: Partial<PageMeasure>): PageMeasure => ({
  viewportWidth: 1280,
  viewportHeight: 800,
  scrollHeight: 800,
  scrollLeft: 0,
  scrollTop: 0,
  pixelRatio: 2,
  ...overrides,
})

describe("the pictures of a full-page screenshot", () => {
  it("are one for a page no taller than the screen", () => {
    expect(framePlanOf(page({ scrollHeight: 600 }))).toStrictEqual({ tops: [0], height: 800 })
  })

  it("go down a screen at a time, the last one scrolled to the bottom over the one before", () => {
    expect(framePlanOf(page({ scrollHeight: 2000 }))).toStrictEqual({
      tops: [0, 800, 1200],
      height: 2000,
    })
  })

  it("end where the screenshot would grow taller than a canvas can be drawn", () => {
    expect(framePlanOf(page({ scrollHeight: 100_000 })).height).toBe(16_383)
  })

  it("end where a wide screen would make the screenshot more pixels than a canvas holds", () => {
    expect(framePlanOf(page({ viewportWidth: 5120, scrollHeight: 100_000 })).height).toBe(13_107)
  })

  it("are 60 at the most, taking half a minute", () => {
    const plan = framePlanOf(page({ viewportHeight: 100, scrollHeight: 100_000, pixelRatio: 1 }))

    expect([plan.tops.length, plan.height]).toStrictEqual([60, 6000])
  })
})
