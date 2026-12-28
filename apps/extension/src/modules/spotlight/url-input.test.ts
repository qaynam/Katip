import { describe, expect, it } from "vitest"
import { Option } from "effect"
import { urlFromInput } from "./url-input"

describe("input that looks like a URL", () => {
  describe("with a scheme", () => {
    it.each([
      ["https://example.com/path?q=1", "https://example.com/path?q=1"],
      ["http://localhost:5173/", "http://localhost:5173/"],
      ["chrome://settings", "chrome://settings"],
      ["about:blank", "about:blank"],
      ["file:///Users/me/a.html", "file:///Users/me/a.html"],
    ])("opens %s as it is", (input, url) => {
      expect(urlFromInput(input)).toStrictEqual(Option.some({ url, isExplicit: true }))
    })

    it("drops the surrounding whitespace", () => {
      expect(urlFromInput("  https://example.com  ")).toStrictEqual(
        Option.some({ url: "https://example.com", isExplicit: true }),
      )
    })

    it("opens a file URL with spaces in its file names, escaping them", () => {
      expect(urlFromInput("file:///Users/me/My Notes/a b.html")).toStrictEqual(
        Option.some({ url: "file:///Users/me/My%20Notes/a%20b.html", isExplicit: true }),
      )
    })

    it("doesn't open javascript:", () => {
      expect(urlFromInput("javascript:alert(1)")).toStrictEqual(Option.none())
    })

    it("doesn't open http without a host", () => {
      expect(urlFromInput("https://")).toStrictEqual(Option.none())
    })
  })

  describe("without a scheme", () => {
    it.each([
      ["example.com", "https://example.com"],
      ["docs.example.co.jp/guide?x=1", "https://docs.example.co.jp/guide?x=1"],
      ["example.com:8080", "https://example.com:8080"],
      ["例え.jp", "https://例え.jp"],
    ])("opens the domain name %s, including an internationalized one, with https", (input, url) => {
      expect(urlFromInput(input)).toStrictEqual(Option.some({ url, isExplicit: false }))
    })

    it.each([
      ["localhost:3000/app", "http://localhost:3000/app"],
      ["localhost", "http://localhost"],
      ["192.168.0.1:8080", "http://192.168.0.1:8080"],
    ])("opens the local server %s with http", (input, url) => {
      expect(urlFromInput(input)).toStrictEqual(Option.some({ url, isExplicit: false }))
    })
  })

  describe("a path from the root of the disk", () => {
    it.each([
      ["/Users/me/a.html", "file:///Users/me/a.html"],
      ["/Users/me/My Notes/a b.pdf", "file:///Users/me/My%20Notes/a%20b.pdf"],
      ["/Users/me/日本語.txt", "file:///Users/me/%E6%97%A5%E6%9C%AC%E8%AA%9E.txt"],
      ["/", "file:///"],
      ["C:\\Users\\me\\a b.html", "file:///C:/Users/me/a%20b.html"],
      ["c:/Users/me/a.html", "file:///c:/Users/me/a.html"],
    ])("opens %s as a file", (input, url) => {
      expect(urlFromInput(input)).toStrictEqual(Option.some({ url, isExplicit: true }))
    })

    it("opens a file whose name holds characters a URL reads otherwise", () => {
      expect(urlFromInput("/Users/me/#1 100%? a.txt")).toStrictEqual(
        Option.some({ url: "file:///Users/me/%231%20100%25%3F%20a.txt", isExplicit: true }),
      )
    })
  })

  describe("input that doesn't look like a URL", () => {
    it.each([
      ["an empty input", ""],
      ["an input with whitespace", "example.com is down"],
      ["a word without a dot", "katip"],
      ["a one-letter last label", "e.g"],
      ["a numeric last label", "version 1.5"],
      ["a decimal number", "3.14"],
      ["a Japanese phrase", "設計ドキュメント"],
      ["a path from the home folder, which only a shell expands", "~/Documents/a.html"],
      ["a URL without its scheme", "//example.com/a"],
      ["a path followed by a line break", "/Users/me/a.html\nmore"],
      ["a file URL with a tab in it", "file:///Users/me/a\tb.html"],
    ])("doesn't treat %s as a URL", (_, input) => {
      expect(urlFromInput(input)).toStrictEqual(Option.none())
    })
  })
})
