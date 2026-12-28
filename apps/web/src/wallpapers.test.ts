import { readdirSync, readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { WALLPAPERS } from "./wallpapers.ts"

const served = readdirSync(new URL("../public/wallpapers/", import.meta.url))
const headers = readFileSync(new URL("../public/_headers", import.meta.url), "utf8")

describe("the wallpapers", () => {
  it("credits every photo served, each served in both sizes", () => {
    const credited = WALLPAPERS.flatMap(({ file }) => [`${file}.webp`, `${file}-small.webp`])

    expect(credited.toSorted()).toStrictEqual(served.toSorted())
  })

  it("lets the extension's pages read them, and keeps them cached", () => {
    const rule = headers.split(/\n(?=\S)/).find((block) => block.startsWith("/wallpapers/*"))

    expect(
      rule
        ?.split("\n")
        .map((line) => line.trim())
        .filter((line) => line !== ""),
    ).toStrictEqual([
      "/wallpapers/*",
      "Access-Control-Allow-Origin: *",
      "Cache-Control: public, max-age=31536000, immutable",
    ])
  })
})
