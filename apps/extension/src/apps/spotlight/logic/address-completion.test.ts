import { describe, expect, it } from "vitest"
import type { SpotlightResult } from "#protocol"
import { addressCompletionOf, fieldTextOf } from "./address-completion"

const visited = (url: string): SpotlightResult => ({
  _tag: "History",
  title: "Page",
  url,
  lastVisitedAt: 0,
})

describe("the rest of an address filled in after what's typed", () => {
  it("follows the address as listed, without its scheme or www.", () => {
    expect(
      ["local", "exam"].map((typed) =>
        addressCompletionOf(
          typed,
          visited(
            typed === "local"
              ? "http://localhost:2100/help/contact"
              : "https://www.example.com/docs/",
          ),
        ),
      ),
    ).toStrictEqual(["host:2100/help/contact", "ple.com/docs"])
  })

  it("follows the address as typed with its scheme or www.", () => {
    expect(
      ["https://www.ex", "www.ex"].map((typed) =>
        addressCompletionOf(typed, visited("https://www.example.com/")),
      ),
    ).toStrictEqual(["ample.com/", "ample.com"])
  })

  it("keeps the case of what's typed, whatever the address's", () => {
    expect(addressCompletionOf("LOCAL", visited("http://localhost:2100/"))).toBe("host:2100")
  })

  it("is nothing when the address doesn't start with what's typed", () => {
    expect(addressCompletionOf("help", visited("http://localhost:2100/help"))).toBe("")
  })

  it("is nothing for what's typed with a space, or for a result with no address", () => {
    expect([
      addressCompletionOf("local host", visited("http://localhost/")),
      addressCompletionOf("se", { _tag: "SearchWeb", query: "search" }),
    ]).toStrictEqual(["", ""])
  })
})

describe("what the field shows for a result chosen with the arrow keys", () => {
  it("is its address, the words a web search is for, or nothing for a result with neither", () => {
    expect([
      fieldTextOf(visited("https://claude.ai/")),
      fieldTextOf({ _tag: "OpenUrl", url: "https://example.com/" }),
      fieldTextOf({ _tag: "SearchWeb", query: "cloudflare" }),
      fieldTextOf({ _tag: "TurnOnHistorySearch" }),
    ]).toStrictEqual(["https://claude.ai/", "https://example.com/", "cloudflare", null])
  })
})
