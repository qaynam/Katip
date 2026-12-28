import { describe, expect, it } from "vitest"
import type { SpotlightResult } from "#protocol"
import { addressSuggestionOf, fieldTextOf } from "./address-completion"

const visited = (url: string): SpotlightResult => ({
  _tag: "History",
  title: "Page",
  url,
  lastVisitedAt: 0,
})

const completionOf = (typed: string, result: SpotlightResult) =>
  addressSuggestionOf(typed, [result]).completion

describe("the rest of an address filled in after what's typed", () => {
  it("follows the address as listed, without its scheme or www.", () => {
    expect(
      ["localhost:2100/h", "exam"].map((typed) =>
        completionOf(
          typed,
          visited(
            typed === "exam" ? "https://www.example.com/" : "http://localhost:2100/help/contact",
          ),
        ),
      ),
    ).toStrictEqual(["elp/contact", "ple.com"])
  })

  it("follows the address as typed with its scheme or www.", () => {
    expect(
      ["https://www.ex", "www.ex"].map((typed) =>
        completionOf(typed, visited("https://www.example.com/")),
      ),
    ).toStrictEqual(["ample.com/", "ample.com"])
  })

  it("keeps the case of what's typed, whatever the address's", () => {
    expect(completionOf("LOCAL", visited("http://localhost:2100/"))).toBe("host:2100")
  })

  it("is nothing when the address doesn't start with what's typed", () => {
    expect(completionOf("help", visited("http://localhost:2100/help"))).toBe("")
  })

  it("is nothing for what's typed with a space, or for a result with no address", () => {
    expect([
      completionOf("local host", visited("http://localhost/")),
      completionOf("se", { _tag: "SearchWeb", query: "search" }),
    ]).toStrictEqual(["", ""])
  })

  it("is filled in as listed, with the escaped letters as the letters", () => {
    expect(
      completionOf("amazon.co.jp/コ", visited("https://www.amazon.co.jp/%E3%82%B3%E3%83%BC")),
    ).toBe("ー")
  })

  it("follows an address other than a web page's to its end", () => {
    expect(completionOf("chrome://set", visited("chrome://settings/passwords"))).toBe(
      "tings/passwords",
    )
  })
})

describe("what's suggested while what's typed is part of the top result's host", () => {
  const page = visited("https://www.amazon.co.jp/ref=nav_logo")
  const searchWeb: SpotlightResult = { _tag: "SearchWeb", query: "ama" }
  const other = visited("https://amazon.example/")

  it("fills in only the host, and lists the site's first page above the web search and the rest", () => {
    expect(addressSuggestionOf("ama", [page, searchWeb, other])).toStrictEqual({
      results: [{ _tag: "OpenUrl", url: "https://www.amazon.co.jp/" }, searchWeb, page, other],
      completion: "zon.co.jp",
    })
  })

  it("lists the result for the site's first page at the top, rather than listing it twice", () => {
    const sitePage = visited("https://www.amazon.co.jp/")

    expect(addressSuggestionOf("ama", [page, searchWeb, sitePage]).results).toStrictEqual([
      sitePage,
      searchWeb,
      page,
    ])
  })

  it("lists the site's first page at the top though the whole host is typed, filling in nothing", () => {
    expect(addressSuggestionOf("amazon.co.jp", [page])).toStrictEqual({
      results: [{ _tag: "OpenUrl", url: "https://www.amazon.co.jp/" }, page],
      completion: "",
    })
  })

  it("lists the results as they come once what's typed goes past the host", () => {
    expect(addressSuggestionOf("amazon.co.jp/r", [page, searchWeb])).toStrictEqual({
      results: [page, searchWeb],
      completion: "ef=nav_logo",
    })
  })
})

describe("what the field shows for a result chosen with the arrow keys", () => {
  it("is its address, the words a web search is for, or nothing for a result with neither", () => {
    expect([
      fieldTextOf(visited("https://claude.ai/")),
      fieldTextOf({ _tag: "OpenUrl", url: "https://example.com/" }),
      fieldTextOf({ _tag: "SearchWeb", query: "cloudflare" }),
      fieldTextOf({ _tag: "TurnOnHistorySearch" }),
      fieldTextOf({ _tag: "AllowFileUrls" }),
    ]).toStrictEqual(["https://claude.ai/", "https://example.com/", "cloudflare", null, null])
  })

  it("shows the letters of a file's name, as the address bar does", () => {
    expect(
      fieldTextOf({ _tag: "OpenUrl", url: "file:///Users/me/%E8%B3%87%E6%96%99/a%20b.pdf" }),
    ).toBe("file:///Users/me/資料/a%20b.pdf")
  })

  it("shows the escaped letters of an address as the letters", () => {
    expect(fieldTextOf(visited("https://www.amazon.co.jp/s?k=%E8%B1%86"))).toBe(
      "https://www.amazon.co.jp/s?k=豆",
    )
  })
})
