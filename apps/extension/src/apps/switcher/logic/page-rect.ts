/** A rectangle on the screen, in the screen's coordinates. */
export interface ScreenRect {
  readonly left: number
  readonly top: number
  readonly width: number
  readonly height: number
}

/**
 * Where the page of a tab `page` large shows on the screen, in a window at `window`: at the
 * bottom of the window, below the tabs and the toolbar, and beside the side panel on
 * `sidePanelSide`, which takes the width the page doesn't.
 */
export const pageRectIn = (
  window: ScreenRect,
  page: { readonly width: number; readonly height: number },
  sidePanelSide: "left" | "right",
): ScreenRect => ({
  left: window.left + (sidePanelSide === "left" ? window.width - page.width : 0),
  top: window.top + window.height - page.height,
  width: page.width,
  height: page.height,
})
