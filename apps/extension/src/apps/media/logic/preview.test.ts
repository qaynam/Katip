import { describe, expect, it } from "vitest"
import { MediaId, mediaLayoutOf, uneditedMedia } from "#modules/media"
import { cssBackgroundOf, previewOf } from "./preview"

const square = { width: 1, height: 1 }
const nothingLoaded = { backdropOf: () => null, photoOf: () => null }

describe("the preview of an edited picture", () => {
  it("paints the background as the saved picture does: none, a color, a gradient or a backdrop", () => {
    const backdropId = MediaId.make("beach")
    expect([
      cssBackgroundOf({ _tag: "None" }, square, nothingLoaded),
      cssBackgroundOf({ _tag: "Color", color: "#f3f0e8" }, square, nothingLoaded),
      cssBackgroundOf(
        { _tag: "Gradient", from: "#ffffff", to: "#000000", angle: 135 },
        square,
        nothingLoaded,
      ),
      cssBackgroundOf({ _tag: "Image", backdropId }, square, {
        ...nothingLoaded,
        backdropOf: (id) => `blob:${id}`,
      }),
    ]).toStrictEqual([
      null,
      "#f3f0e8",
      "linear-gradient(135deg, #ffffff, #000000)",
      'url("blob:beach") center / cover no-repeat',
    ])
  })

  it("paints a wallpaper as glows over its base, the last glow on top, sized by the longer side", () => {
    const painted = cssBackgroundOf(
      { _tag: "Wallpaper", name: "Aurora" },
      { width: 2000, height: 1000 },
      nothingLoaded,
    )

    expect(painted).toBe(
      [
        "radial-gradient(circle 70cqw at 50% 100%, #1a8cff, transparent)",
        "radial-gradient(circle 60cqw at 85% 30%, #7b5cff, transparent)",
        "radial-gradient(circle 65cqw at 15% 20%, #1fd1b2, transparent)",
        "#0b1a2e",
      ].join(", "),
    )
  })

  it("paints a photo over its color, and the color alone until the photo is loaded", () => {
    const photo = { _tag: "Photo", name: "Flow" } as const

    expect([
      cssBackgroundOf(photo, square, { ...nothingLoaded, photoOf: (name) => `blob:${name}` }),
      cssBackgroundOf(photo, square, nothingLoaded),
    ]).toStrictEqual(['url("blob:Flow") center / cover no-repeat, #1d2991', "#1d2991"])
  })

  it("paints no background for a backdrop that isn't kept anymore", () => {
    expect(
      cssBackgroundOf({ _tag: "Image", backdropId: MediaId.make("gone") }, square, nothingLoaded),
    ).toBeNull()
  })

  it("is as large as fits, never larger than the saved picture, nor taller than its room", () => {
    const preview = previewOf(
      mediaLayoutOf({ width: 1000, height: 500 }, uneditedMedia),
      nothingLoaded,
    )

    expect([preview.frameWidth, preview.aspectRatio]).toStrictEqual([
      "min(100%, 1000px, calc(min(100cqh, 70svh) * 2))",
      "1000 / 500",
    ])
  })

  it("places the window, its corners, its shadow and its title bar in shares of the preview", () => {
    const preview = previewOf(
      mediaLayoutOf(
        { width: 1000, height: 600 },
        {
          ...uneditedMedia,
          padding: "Medium",
          roundness: "Large",
          shadow: "Small",
          frame: "MacWindow",
        },
      ),
      nothingLoaded,
    )

    expect([
      preview.window.left,
      preview.window.width,
      preview.radius,
      preview.shadow,
      preview.frame?.titleBar,
    ]).toStrictEqual([
      `${(48 / 1096) * 100}%`,
      `${(1000 / 1096) * 100}%`,
      `${(30 / 1096) * 100}cqw`,
      `0 ${(4 / 1096) * 100}cqw ${(12 / 1096) * 100}cqw rgb(0 0 0 / 0.35)`,
      `${(26 / 1096) * 100}cqw`,
    ])
  })

  it("draws the background through a blur in shares of the preview and a gray filter, larger", () => {
    const preview = previewOf(
      mediaLayoutOf(
        { width: 1000, height: 600 },
        {
          ...uneditedMedia,
          background: { _tag: "Wallpaper", name: "Aurora" },
          backgroundBlur: "Small",
          backgroundGrayscale: true,
        },
      ),
      nothingLoaded,
    )

    expect(preview.backgroundEffect).toStrictEqual({
      filter: `blur(${(5 / 1000) * 100}cqw) grayscale(1)`,
      transform: "scale(1.048)",
    })
  })
})
