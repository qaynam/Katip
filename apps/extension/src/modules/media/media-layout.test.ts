import { describe, expect, it } from "vitest"
import { type MediaAmount, uneditedMedia } from "./media-item"
import { addressShownOf, mediaLayoutOf } from "./media-layout"

const picture = { width: 1000, height: 600 }

describe("how a picture is laid out when saved", () => {
  it("unedited, is the picture alone at its own size", () => {
    expect(mediaLayoutOf(picture, uneditedMedia)).toStrictEqual({
      width: 1000,
      height: 600,
      picture: { left: 0, top: 0, width: 1000, height: 600 },
      radius: 0,
      shadow: null,
      background: { _tag: "None" },
      backgroundEffect: null,
      frame: null,
      window: { left: 0, top: 0, width: 1000, height: 600 },
    })
  })

  it("pads it on every side by a share of its shorter side, rounding its corners the same way", () => {
    const layout = mediaLayoutOf(picture, {
      ...uneditedMedia,
      padding: "Medium",
      roundness: "Large",
    })

    expect([layout.width, layout.height, layout.picture, layout.radius]).toStrictEqual([
      1096,
      696,
      { left: 48, top: 48, width: 1000, height: 600 },
      30,
    ])
  })

  it("shrinks everything together, the padding and the corners too", () => {
    const layout = mediaLayoutOf(picture, {
      ...uneditedMedia,
      padding: "Medium",
      roundness: "Large",
      scale: 0.5,
    })

    expect([layout.width, layout.height, layout.picture, layout.radius]).toStrictEqual([
      548,
      348,
      { left: 24, top: 24, width: 500, height: 300 },
      15,
    ])
  })

  it("gives it a shadow and a background of the edit's", () => {
    const background = { _tag: "Color", color: "#f3f0e8" } as const
    const layout = mediaLayoutOf(picture, { ...uneditedMedia, shadow: "Medium", background })

    expect([layout.shadow, layout.background]).toStrictEqual([{ blur: 27, drop: 8 }, background])
  })
})

describe("a window drawn around the picture", () => {
  it("puts a title bar above it, sized to the picture's width, with its three buttons", () => {
    const layout = mediaLayoutOf(picture, {
      ...uneditedMedia,
      frame: "MacWindow",
      padding: "Small",
    })

    expect([layout.height, layout.window, layout.picture, layout.frame]).toStrictEqual([
      648 + 26,
      { left: 24, top: 24, width: 1000, height: 626 },
      { left: 24, top: 50, width: 1000, height: 600 },
      {
        kind: "MacWindow",
        scheme: "Light",
        titleBar: 26,
        lights: { size: 12, gap: 8, inset: 13 },
        address: null,
      },
    ])
  })

  it("rounds its corners as a Mac's windows are, with no roundness chosen, or as much as is chosen", () => {
    const radiusOf = (roundness: MediaAmount) =>
      mediaLayoutOf(picture, { ...uneditedMedia, frame: "MacWindow", roundness }).radius

    expect([radiusOf("None"), radiusOf("Small"), radiusOf("Large")]).toStrictEqual([
      mediaLayoutOf(picture, { ...uneditedMedia, roundness: "Small" }).radius,
      mediaLayoutOf(picture, { ...uneditedMedia, roundness: "Small" }).radius,
      mediaLayoutOf(picture, { ...uneditedMedia, roundness: "Large" }).radius,
    ])
  })

  it("for Safari, is taller, with the address field in the middle", () => {
    const frame = mediaLayoutOf(picture, {
      ...uneditedMedia,
      frame: "Safari",
      frameScheme: "Dark",
    }).frame

    expect([frame?.titleBar, frame?.scheme, frame?.address]).toStrictEqual([
      42,
      "Dark",
      { width: 420, height: 24, radius: 8, fontSize: 12 },
    ])
  })

  it("shows the page's host in Safari's address field, without www., or a file's name", () => {
    expect([
      addressShownOf("https://www.example.com/docs?page=2"),
      addressShownOf("file:///Users/me/My%20Notes/%E8%B3%87%E6%96%99.html"),
      addressShownOf("not an address"),
    ]).toStrictEqual(["example.com", "資料.html", ""])
  })
})

describe("a background blurred or in gray", () => {
  const wallpaper = { _tag: "Wallpaper", name: "Aurora" } as const

  it("is blurred by a share of the saved picture's shorter side, and drawn larger to hide the blur's faded edges", () => {
    const layout = mediaLayoutOf(picture, {
      ...uneditedMedia,
      background: wallpaper,
      backgroundBlur: "Medium",
      backgroundGrayscale: true,
    })

    expect(layout.backgroundEffect).toStrictEqual({ blur: 12, scale: 1.12, grayscale: true })
  })

  it("is drawn as it is with neither, and for no background at all", () => {
    expect([
      mediaLayoutOf(picture, { ...uneditedMedia, background: wallpaper }).backgroundEffect,
      mediaLayoutOf(picture, {
        ...uneditedMedia,
        backgroundBlur: "Large",
        backgroundGrayscale: true,
      }).backgroundEffect,
    ]).toStrictEqual([null, null])
  })
})
