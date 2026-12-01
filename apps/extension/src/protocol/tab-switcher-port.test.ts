import { describe, expect, it } from "vitest"
import { Option } from "effect"
import { themeOf } from "#modules/theme"
import { WindowId } from "#platform/browser"
import {
  TAB_SWITCHER_PAGE_PATH,
  type TabSwitcherOpening,
  tabSwitcherOpeningOf,
  tabSwitcherPageUrl,
} from "./tab-switcher-port"

const ORIGIN = "chrome-extension://katip-test/"

const opening: TabSwitcherOpening = {
  callerWindowId: WindowId.make(7),
  spaceTheme: themeOf([{ hue: 250, chroma: 0.4 }]),
  locale: "ja",
}

describe("the tab switcher page's URL", () => {
  it("points to the extension's tab switcher page", () => {
    expect(
      tabSwitcherPageUrl(ORIGIN, opening).startsWith(`${ORIGIN}${TAB_SWITCHER_PAGE_PATH}?`),
    ).toBe(true)
  })

  it("gives back the window it opened over, the Space's theme and the language", () => {
    expect(tabSwitcherOpeningOf(tabSwitcherPageUrl(ORIGIN, opening))).toStrictEqual(
      Option.some(opening),
    )
  })

  it("gives back nothing for a URL typed by hand", () => {
    expect(tabSwitcherOpeningOf(`${ORIGIN}${TAB_SWITCHER_PAGE_PATH}`)).toStrictEqual(Option.none())
  })
})
