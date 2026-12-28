import { describe, expect, it } from "vitest"
import { MediaId, type MediaItem, type ScreenshotContext, uneditedMedia } from "#modules/media"
import { searchMedia } from "./media-search"

const told: ScreenshotContext = {
  favIconUrl: null,
  description: "How to set Katip up",
  language: "en",
  colorScheme: "Light",
  viewport: null,
  pixelRatio: null,
  zoom: null,
  scroll: null,
  window: null,
  browser: null,
  system: null,
  locale: null,
  timeZone: null,
  spaceName: null,
  canonicalUrl: null,
  siteName: "Katip Docs",
  author: "Mina Sato",
  publishedAt: null,
  selectedText: "Press ⌘K to open the Command Palette",
  visibleText: "Spaces keep each project's tabs apart\nＦａｖｏｒｉｔｅｓ stay in every Space",
  topText: null,
  links: [{ text: "Release notes", href: "https://github.com/katip/katip/releases" }],
  fileSize: 1,
}

const screenshot = (
  context: ScreenshotContext | null,
  id = "guide",
  title = "Guide",
): MediaItem => ({
  id: MediaId.make(id),
  kind: "Screenshot",
  title,
  pageUrl: "https://docs.example/guide",
  context,
  createdAt: 0,
  width: 1,
  height: 1,
  edit: uneditedMedia,
  viewed: true,
})

const found = (query: string, context: ScreenshotContext | null = told) =>
  searchMedia([screenshot(context)], query).length === 1

describe("searching the media", () => {
  it("finds a screenshot by the text that was on the screen, selected, or in its links", () => {
    expect([
      found("project's tabs"),
      found("command palette"),
      found("release notes"),
      found("github.com/katip"),
    ]).toStrictEqual([true, true, true, true])
  })

  it("finds it by the page's title, address and what the page tells of itself", () => {
    expect([
      found("guide"),
      found("docs.example"),
      found("set katip up"),
      found("katip docs"),
      found("mina"),
    ]).toStrictEqual([true, true, true, true, true])
  })

  it("finds it only when every word is somewhere in it, in any order", () => {
    expect([found("palette spaces"), found("palette firefox")]).toStrictEqual([true, false])
  })

  it("reads wide letters as the narrow ones they look like, and any case as the same", () => {
    expect([found("FAVORITES"), found("ｇｕｉｄｅ")]).toStrictEqual([true, true])
  })

  it("finds every screenshot for nothing typed, and one kept without text by its title alone", () => {
    expect([found("   "), found("guide", null), found("palette", null)]).toStrictEqual([
      true,
      true,
      false,
    ])
  })

  it("forgives a typo or two in a longer word, as the Command Palette does, but none in a short one", () => {
    expect([found("comand"), found("palete"), found("relaese"), found("tbas")]).toStrictEqual([
      true,
      true,
      true,
      false,
    ])
  })

  it("puts those with every word as it's typed first, then the fewest typed wrong, keeping the order otherwise", () => {
    const misspelled = screenshot(null, "misspelled", "Palete notes")
    const newer = screenshot(null, "newer", "Palette notes")
    const older = screenshot(null, "older", "Palette and notes")

    expect(
      searchMedia([misspelled, newer, older], "palette notes").map((item) => item.id),
    ).toStrictEqual(["newer", "older", "misspelled"])
  })
})
