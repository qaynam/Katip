import { describe, expect, it } from "vitest"
import { makeTranslator } from "#modules/i18n"
import { MediaId, type MediaItem, type ScreenshotContext, uneditedMedia } from "#modules/media"
import { detailRowsOf } from "./details"

const context: ScreenshotContext = {
  favIconUrl: null,
  description: "How to set Katip up",
  language: "ja",
  colorScheme: "Dark",
  viewport: { width: 1280, height: 720 },
  pixelRatio: 2,
  zoom: 1.1,
  scroll: { top: 400, height: 3000 },
  window: { width: 1440, height: 900, state: "maximized" },
  browser: "Brave 156",
  system: "mac arm64",
  locale: "en-US",
  timeZone: "Asia/Tokyo",
  spaceName: "Home",
  canonicalUrl: "https://docs.example/guide/setup",
  siteName: "Katip Docs",
  author: "Katip Team",
  publishedAt: "2026-12-01",
  selectedText: null,
  visibleText: null,
  topText: null,
  links: [],
  fileSize: 1_234_567,
}

const screenshot = (told: ScreenshotContext | null): MediaItem => ({
  id: MediaId.make("guide"),
  kind: "Screenshot",
  title: "Guide",
  pageUrl: "https://docs.example/guide",
  context: told,
  createdAt: Date.UTC(2026, 11, 27, 5, 3, 9),
  width: 2560,
  height: 1440,
  edit: uneditedMedia,
  viewed: true,
})

describe("what's told of a screenshot", () => {
  it("is every part that was told, as people read it, the time as the clock showed it where it was taken", () => {
    expect(detailRowsOf(screenshot(context), makeTranslator("en"))).toStrictEqual([
      { label: "Title", value: "Guide" },
      { label: "Address", value: "https://docs.example/guide", href: "https://docs.example/guide" },
      {
        label: "Canonical URL",
        value: "https://docs.example/guide/setup",
        href: "https://docs.example/guide/setup",
      },
      { label: "Site", value: "Katip Docs" },
      { label: "Author", value: "Katip Team" },
      { label: "Published", value: "Dec 1, 2026" },
      { label: "Description", value: "How to set Katip up" },
      { label: "Taken", value: "Dec 27, 2026, 2:03:09 PM" },
      { label: "Picture", value: "2,560 × 1,440 px · 1.2 MB" },
      { label: "Pixel Ratio", value: "@2x" },
      { label: "Visible Area", value: "1,280 × 720 px" },
      { label: "Window", value: "1,440 × 900 · Maximized" },
      { label: "Scrolled To", value: "400 / 3,000 px" },
      { label: "Zoom", value: "110%" },
      { label: "Appearance", value: "Dark" },
      { label: "Language", value: "Japanese" },
      { label: "Space", value: "Home" },
      { label: "Browser", value: "Brave 156" },
      { label: "System", value: "macOS (arm64)" },
      { label: "Time Zone", value: "Asia/Tokyo" },
    ])
  })

  it("for a screenshot kept without it, is what's known of the picture alone", () => {
    expect(
      detailRowsOf(screenshot(null), makeTranslator("en")).map(({ label }) => label),
    ).toStrictEqual(["Title", "Address", "Taken", "Picture"])
  })

  it("leaves out the canonical URL when it's the address itself, and tells a publishing time in the time zone it was taken in", () => {
    const rows = detailRowsOf(
      screenshot({
        ...context,
        canonicalUrl: "https://docs.example/guide",
        publishedAt: "2026-11-30T20:00:00Z",
      }),
      makeTranslator("en"),
    )

    expect([
      rows.some((row) => row.label === "Canonical URL"),
      rows.find((row) => row.label === "Published")?.value,
    ]).toStrictEqual([false, "Dec 1, 2026"])
  })

  it("tells a publishing time it can't read as the page wrote it", () => {
    const rows = detailRowsOf(
      screenshot({ ...context, publishedAt: "Winter 2026" }),
      makeTranslator("en"),
    )

    expect(rows.find((row) => row.label === "Published")?.value).toBe("Winter 2026")
  })

  it("is told in the display language, the page's language named in it", () => {
    const rows = detailRowsOf(screenshot(context), makeTranslator("ja"))

    expect(rows.find((row) => row.label === "言語")?.value).toBe("日本語")
  })
})
