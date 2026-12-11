import type { Message } from "../../message"

export const switcher = {
  "switcher.documentTitle": "Tab Switcher",
  "switcher.tabs.label": "Recent tabs",
  "switcher.loading": "Loading…",
  "switcher.empty": "No tabs to switch to",
  "switcher.tab.leftOfSplit": "Left side of a split view",
  "switcher.tab.rightOfSplit": "Right side of a split view",
  "switcher.search.label": "Search tabs",
  "switcher.search.noMatches": "No tabs match",
  "switcher.unreachable": "Couldn’t connect to Katip. Try again.",
  "switcher.pictures.detail": "Only the page you open the switcher from gets a picture",
  "switcher.pictures.allow": "Picture Every Page",
} as const satisfies Readonly<Record<string, Message>>
