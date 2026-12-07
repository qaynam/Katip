import { describe, expect, it } from "vitest"
import { readableAddress, readableUrl } from "./readable-url"

describe("readableUrl", () => {
  it("drops the http(s) scheme, www. and a trailing /", () => {
    expect(readableUrl("https://www.example.com/docs/")).toBe("example.com/docs")
  })

  it("keeps any other scheme", () => {
    expect(readableUrl("chrome://settings/")).toBe("chrome://settings")
  })

  it("shows escaped letters as the letters", () => {
    expect(readableUrl("https://www.amazon.co.jp/%E3%82%B3%E3%83%BC%E3%83%92%E3%83%BC/dp/B0")).toBe(
      "amazon.co.jp/コーヒー/dp/B0",
    )
  })
})

describe("readableAddress", () => {
  it("keeps the scheme and shows escaped letters as the letters", () => {
    expect(readableAddress("https://example.jp/s?k=%E8%B1%86")).toBe("https://example.jp/s?k=豆")
  })

  it("leaves escaped ASCII characters escaped, as written, as they may be reserved ones", () => {
    expect(readableAddress("https://example.com/a%2fb?q=1%26x%3D2")).toBe(
      "https://example.com/a%2fb?q=1%26x%3D2",
    )
  })

  it("leaves escaped spaces, controls and invisible characters escaped", () => {
    expect(
      readableAddress("https://example.com/%E8%B1%86%20%E2%80%AE%C2%A0%E2%80%8B%E8%B1%86"),
    ).toBe("https://example.com/豆%20%E2%80%AE%C2%A0%E2%80%8B豆")
  })

  it("leaves escapes that aren't UTF-8 as they are", () => {
    expect(readableAddress("https://example.com/%E8%B1/%FF%E8%B1%86")).toBe(
      "https://example.com/%E8%B1/%FF豆",
    )
  })

  it("shows a character written in four bytes", () => {
    expect(readableAddress("https://example.com/%F0%9F%98%80")).toBe("https://example.com/😀")
  })
})
