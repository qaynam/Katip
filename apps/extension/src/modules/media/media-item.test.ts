import { describe, expect, it } from "vitest"
import { frameChangeOf, uneditedMedia } from "./media-item"

describe("putting a window around a picture", () => {
  it("gives the picture medium padding the first time, if it had none", () => {
    expect(frameChangeOf(uneditedMedia, "Safari")).toStrictEqual({
      frame: "Safari",
      padding: "Medium",
    })
  })

  it("leaves the padding as it is once chosen, when switching windows, or when taking it off", () => {
    expect([
      frameChangeOf({ ...uneditedMedia, padding: "Small" }, "MacWindow"),
      frameChangeOf({ ...uneditedMedia, frame: "MacWindow" }, "Safari"),
      frameChangeOf({ ...uneditedMedia, frame: "Safari", padding: "Medium" }, "None"),
    ]).toStrictEqual([{ frame: "MacWindow" }, { frame: "Safari" }, { frame: "None" }])
  })
})
