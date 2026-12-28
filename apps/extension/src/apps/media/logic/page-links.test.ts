import { describe, expect, it } from "vitest"
import { linkGroupsOf } from "./page-links"

describe("the links kept with a screenshot", () => {
  it("are told apart by whether they stay on the page's site, each with where it leads", () => {
    expect(
      linkGroupsOf("https://www.docs.example/guide", [
        { text: "Setup", href: "https://docs.example/guide/setup?step=1#top" },
        { text: "Source", href: "https://github.com/katip/katip" },
        { text: "Contents", href: "https://www.docs.example/guide#contents" },
        { text: "Write to us", href: "mailto:hello@docs.example" },
      ]),
    ).toStrictEqual({
      internal: [
        {
          text: "Setup",
          href: "https://docs.example/guide/setup?step=1#top",
          place: "/guide/setup?step=1#top",
        },
        {
          text: "Contents",
          href: "https://www.docs.example/guide#contents",
          place: "/guide#contents",
        },
      ],
      external: [
        { text: "Source", href: "https://github.com/katip/katip", place: "github.com" },
        {
          text: "Write to us",
          href: "mailto:hello@docs.example",
          place: "mailto:hello@docs.example",
        },
      ],
    })
  })

  it("are named by their address when they had no text, and left out when they can't be followed", () => {
    expect(
      linkGroupsOf("https://docs.example/guide", [
        { text: "", href: "https://docs.example/logo" },
        { text: "Broken", href: "not an address" },
        { text: "Run", href: "javascript:alert(1)" },
        { text: "Picture", href: "data:text/html,hello" },
      ]),
    ).toStrictEqual({
      internal: [
        { text: "https://docs.example/logo", href: "https://docs.example/logo", place: "/logo" },
      ],
      external: [],
    })
  })
})
