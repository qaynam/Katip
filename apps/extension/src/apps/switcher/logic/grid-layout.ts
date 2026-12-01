/** The space between two tabs, across and down, in pixels. */
export const GRID_GAP = 8

/**
 * How wide a tab is drawn, whatever the number of tabs: a few aren't drawn larger, nor many
 * smaller. Five columns of four rows fit the switcher's window at its largest.
 */
export const TAB_WIDTH = 208

/** How much narrower a tab's picture is than the tab: none, the picture reaching its edges. */
export const TAB_SIDE_PADDING = 0

/** How much taller a tab is than its picture: the label beneath it, with its title and host. */
export const TAB_CAPTION_HEIGHT = 54

// As wide to tall as most pages show in a window: wider, more of a page would be cut from its
// sides; taller, from its bottom
const PICTURE_HEIGHT = Math.floor((TAB_WIDTH - TAB_SIDE_PADDING * 2) * (9 / 16))

/** How tall a tab is drawn, picture and caption. */
export const TAB_HEIGHT = PICTURE_HEIGHT + TAB_CAPTION_HEIGHT

export interface GridLayout {
  readonly columns: number
  /** null while the space to fill is unknown, as before it is first measured. */
  readonly tabWidth: number | null
  /** How tall each tab's picture is; null while the space to fill is unknown. */
  readonly pictureHeight: number | null
  /** How many of the tabs are shown: the most recently used, all of them when they fit. */
  readonly shown: number
}

const spanOf = (count: number, size: number) => count * size + (count - 1) * GRID_GAP

const fittingIn = (space: number, size: number) =>
  Math.max(1, Math.floor((space + GRID_GAP) / (size + GRID_GAP)))

/** How large the grid of `layout` is, its gaps in it; null while the space is unknown. */
export const gridSizeOf = ({
  columns,
  tabWidth,
  pictureHeight,
  shown,
}: GridLayout): { readonly width: number; readonly height: number } | null =>
  tabWidth === null || pictureHeight === null
    ? null
    : {
        width: spanOf(columns, tabWidth),
        height: spanOf(Math.ceil(shown / columns), pictureHeight + TAB_CAPTION_HEIGHT),
      }

/**
 * Lays `count` tabs of {@link TAB_WIDTH} out in a grid no larger than `width` by `height`, in rows
 * as even as can be. When they don't all fit, as many of the most recent as do are shown.
 */
export const fitGrid = (width: number, height: number, count: number): GridLayout => {
  if (width <= 0 || height <= 0) {
    return {
      columns: Math.max(1, Math.min(count, 4)),
      tabWidth: null,
      pictureHeight: null,
      shown: count,
    }
  }
  const mostColumns = fittingIn(width, TAB_WIDTH)
  const shown = Math.min(count, mostColumns * fittingIn(height, TAB_HEIGHT))
  // Not every row filled before the next: seven tabs in rows of five would leave two on their own
  const rows = Math.max(1, Math.ceil(shown / mostColumns))
  return {
    columns: Math.max(1, Math.ceil(shown / rows)),
    tabWidth: TAB_WIDTH,
    pictureHeight: PICTURE_HEIGHT,
    shown,
  }
}
