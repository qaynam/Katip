import { readdirSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { PhotoName } from "./media-item"
import { PHOTOS, photoUrlOf } from "./media-photos"

const servedFiles = readdirSync(new URL("../../../../web/public/wallpapers/", import.meta.url))

describe("photos", () => {
  it("offers exactly the photos the site serves, each in both sizes", () => {
    const offered = PhotoName.literals.flatMap((name) =>
      [photoUrlOf(name, "Full"), photoUrlOf(name, "Small")].map((url) => url.split("/").at(-1)),
    )

    expect(offered.toSorted()).toStrictEqual(servedFiles.toSorted())
  })

  it("loads them from the wallpapers on Katip's site", () => {
    expect([photoUrlOf("CloudSea", "Full"), photoUrlOf("CloudSea", "Small")]).toStrictEqual([
      "https://katip.qaynam.dev/wallpapers/cloud-sea.webp",
      "https://katip.qaynam.dev/wallpapers/cloud-sea-small.webp",
    ])
  })

  it("gives each photo a color to show until it's loaded", () => {
    expect(Object.values(PHOTOS).every((photo) => /^#[0-9a-f]{6}$/.test(photo.tone))).toBe(true)
  })
})
