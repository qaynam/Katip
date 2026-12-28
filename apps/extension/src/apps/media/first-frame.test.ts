import { describe, expect, it } from "vitest"
import { appearanceOf } from "#modules/theme"
import { SETTINGS_THEME } from "../options/categories"
import page from "./index.html?raw"

describe("the media page's first frame", () => {
  it("is painted the page's background, light or dark, before its script has run", () => {
    expect([
      page.includes(appearanceOf(SETTINGS_THEME, "light").background),
      page.includes(appearanceOf(SETTINGS_THEME, "dark").background),
    ]).toStrictEqual([true, true])
  })
})
