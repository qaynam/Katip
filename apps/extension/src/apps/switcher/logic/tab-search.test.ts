import { describe, expect, it } from "vitest"
import { TabId, WindowId } from "#platform/browser"
import type { SwitcherTab } from "#protocol"
import { tabsMatching } from "./tab-search"

const tab = (id: number, title: string, url: string): SwitcherTab => ({
  tabId: TabId.make(id),
  windowId: WindowId.make(1),
  title,
  url,
  preview: null,
  split: null,
})

const tabs = [
  tab(1, "Inbox – Mail", "https://mail.example.com/inbox"),
  tab(2, "Team Calendar", "https://calendar.example.com/"),
  tab(3, "New Google Meet", "https://meet.new/"),
]

const titlesMatching = (query: string) => tabsMatching(tabs, query).map(({ title }) => title)

describe("searching the tabs", () => {
  it("keeps the tabs whose title or address holds every word typed, in their order", () => {
    expect([titlesMatching("cal"), titlesMatching("example mail")]).toStrictEqual([
      ["Team Calendar"],
      ["Inbox – Mail"],
    ])
  })

  it("matches whatever the case and width of what's typed", () => {
    expect(titlesMatching("ＭＥＥＴ")).toStrictEqual(["New Google Meet"])
  })

  it("lets no tab in on a near miss", () => {
    expect(titlesMatching("google+")).toStrictEqual([])
  })

  it("keeps every tab for a blank query", () => {
    expect(titlesMatching("  ")).toHaveLength(3)
  })
})
