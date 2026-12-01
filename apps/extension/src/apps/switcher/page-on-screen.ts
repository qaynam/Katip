import { pageRectIn, type ScreenRect } from "./logic/page-rect"

/**
 * Where the page of `tabId` shows on the screen, for a window over it to draw the page where it is
 * behind the window. Null when Chrome doesn't tell the window's bounds or the tab's size.
 */
export const pageRectOf = async (tabId: number): Promise<ScreenRect | null> => {
  const tab = await chrome.tabs.get(tabId)
  const callerWindow = await chrome.windows.get(tab.windowId)
  const { left, top, width, height } = callerWindow
  if (
    tab.width === undefined ||
    tab.height === undefined ||
    left === undefined ||
    top === undefined ||
    width === undefined ||
    height === undefined
  ) {
    return null
  }
  // Chrome tells which side the side panel is on from 140; before, it's on the right unless moved
  const { side } =
    typeof chrome.sidePanel.getLayout === "function"
      ? await chrome.sidePanel.getLayout()
      : { side: "right" as const }
  return pageRectIn({ left, top, width, height }, { width: tab.width, height: tab.height }, side)
}
