import { Option } from "effect"
import { describe, expect, it } from "vitest"
import { MediaId } from "#modules/media"
import { mediaIdOfHash, mediaPageUrl } from "./media-page"

const ORIGIN = "chrome-extension://katip-test/"

describe("the media page's address", () => {
  it("names the piece it shows in its hash, which the page reads back", () => {
    const url = mediaPageUrl(ORIGIN, Option.some(MediaId.make("a1-b2")))

    expect([url, mediaIdOfHash(new URL(url).hash)]).toStrictEqual([
      "chrome-extension://katip-test/media/index.html#a1-b2",
      Option.some("a1-b2"),
    ])
  })

  it("without a piece, has no hash, and shows none in particular", () => {
    const url = mediaPageUrl(ORIGIN, Option.none())

    expect([url, mediaIdOfHash(new URL(url).hash)]).toStrictEqual([
      "chrome-extension://katip-test/media/index.html",
      Option.none(),
    ])
  })
})
