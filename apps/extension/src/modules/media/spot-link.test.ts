import { describe, expect, it } from "vitest"
import { spotLinkOf } from "./spot-link"

describe("the link back to where a screenshot was taken", () => {
  it("points at the text first shown on the screen, written so that the browser finds it", () => {
    expect(spotLinkOf("https://docs.example/guide?lang=en", "Set-up, step one & two")).toBe(
      "https://docs.example/guide?lang=en#:~:text=Set%2Dup%2C%20step%20one%20%26%20two",
    )
  })

  it("keeps the part of the address after #, and replaces a text it pointed at already", () => {
    expect([
      spotLinkOf("https://docs.example/guide#install", "Install Katip"),
      spotLinkOf("https://docs.example/guide#install:~:text=Old", "Install Katip"),
      spotLinkOf("https://docs.example/guide#:~:text=Old", "Install Katip"),
    ]).toStrictEqual([
      "https://docs.example/guide#install:~:text=Install%20Katip",
      "https://docs.example/guide#install:~:text=Install%20Katip",
      "https://docs.example/guide#:~:text=Install%20Katip",
    ])
  })

  it("for a long text, points at it by its first and last whole words", () => {
    const text =
      "Katip keeps your tabs in Spaces, so that each project has its own place to come back to."

    expect(spotLinkOf("https://docs.example/", text)).toBe(
      "https://docs.example/#:~:text=Katip%20keeps%20your%20tabs%20in,own%20place%20to%20come%20back%20to.",
    )
  })

  it("cuts a long text with no spaces between its words at the ends of words", () => {
    const text =
      "スクリーンショットと一緒に、画面に見えていた文字とリンクを残しておくと、どのページで何を見ていたのかを、あとから文字で探せるようになります。"

    const link = spotLinkOf("https://docs.example/", text) ?? ""
    const [start = "", end = ""] = decodeURIComponent(link.split(":~:text=")[1] ?? "").split(",")

    expect([
      text.startsWith(start),
      text.endsWith(end),
      start.length < text.length / 2,
      end.length < text.length / 2,
    ]).toStrictEqual([true, true, true, true])
  })

  it("is not made without a text, or for a page that isn't on the web", () => {
    expect([
      spotLinkOf("https://docs.example/", null),
      spotLinkOf("https://docs.example/", "  "),
      spotLinkOf("chrome://settings/", "Appearance"),
      spotLinkOf("not an address", "Appearance"),
    ]).toStrictEqual([null, null, null, null])
  })
})
