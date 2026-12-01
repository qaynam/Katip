/** The space between two tabs, across and down, in pixels. */
export const GRID_GAP = 8

/** The narrowest a tab is drawn. Past what fits at this width, the oldest tabs are left out. */
export const MIN_TAB_WIDTH = 200

/** The widest a tab is drawn, however few there are. */
export const MAX_TAB_WIDTH = 320

/** How much narrower a tab's picture is than the tab: none, the picture reaching its edges. */
export const TAB_SIDE_PADDING = 0

/** How much taller a tab is than its picture: the label beneath it, with its title and host. */
export const TAB_CAPTION_HEIGHT = 54

// As wide to tall as most pages show in a window: wider, more of a page would be cut from its
// sides; taller, from its bottom
const PICTURE_HEIGHT_PER_WIDTH = 9 / 16

export interface GridLayout {
  readonly columns: number
  /** null while the space to fill is unknown, as before it is first measured. */
  readonly tabWidth: number | null
  /** How tall each tab's picture is; null while the space to fill is unknown. */
  readonly pictureHeight: number | null
  /** How many of the tabs are shown: the most recently used, all of them when they fit. */
  readonly shown: number
}

/** How tall a tab of `width` is laid out, picture and caption. */
export const tabHeightOf = (width: number) =>
  Math.floor((width - TAB_SIDE_PADDING * 2) * PICTURE_HEIGHT_PER_WIDTH) + TAB_CAPTION_HEIGHT

const widthForHeight = (height: number) =>
  (height - TAB_CAPTION_HEIGHT) / PICTURE_HEIGHT_PER_WIDTH + TAB_SIDE_PADDING * 2

const spanOf = (count: number, size: number) => count * size + (count - 1) * GRID_GAP

/** How large the grid of `layout` is, its gaps in it; null while the space is unknown. */
export const gridSizeOf = ({
  columns,
  tabWidth,
  shown,
}: GridLayout): { readonly width: number; readonly height: number } | null =>
  tabWidth === null
    ? null
    : {
        width: spanOf(columns, tabWidth),
        height: spanOf(Math.ceil(shown / columns), tabHeightOf(tabWidth)),
      }

interface Candidate extends GridLayout {
  readonly tabWidth: number
}

const candidateOf = (
  width: number,
  height: number,
  columns: number,
  rows: number,
  count: number,
): Candidate | null => {
  const rowHeight = (height - GRID_GAP * (rows - 1)) / rows
  const tabWidth = Math.floor(
    Math.min(
      (width - GRID_GAP * (columns - 1)) / columns,
      widthForHeight(rowHeight),
      MAX_TAB_WIDTH,
    ),
  )
  if (tabWidth < MIN_TAB_WIDTH) return null
  return {
    columns,
    tabWidth,
    pictureHeight: tabHeightOf(tabWidth) - TAB_CAPTION_HEIGHT,
    shown: Math.min(count, columns * rows),
  }
}

const emptyInLastRow = ({ columns, shown }: Candidate) =>
  Math.ceil(shown / columns) * columns - shown

// More tabs first; then larger ones; then a last row as full as can be, rather than a tab or two
// on their own; then more columns. Not the space each leaves around it: the window shrinks to fit
// whichever is chosen
const isBetter = (candidate: Candidate, than: Candidate) => {
  if (candidate.shown !== than.shown) return candidate.shown > than.shown
  if (candidate.tabWidth !== than.tabWidth) return candidate.tabWidth > than.tabWidth
  if (emptyInLastRow(candidate) !== emptyInLastRow(than)) {
    return emptyInLastRow(candidate) < emptyInLastRow(than)
  }
  return candidate.columns > than.columns
}

/**
 * Lays `count` tabs out in a grid no larger than `width` by `height`, tabs no narrower than
 * {@link MIN_TAB_WIDTH} nor wider than {@link MAX_TAB_WIDTH}: in the columns and rows that show
 * the most of them, and of those, that let them be largest.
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
  const mostColumns = Math.floor((width + GRID_GAP) / (MIN_TAB_WIDTH + GRID_GAP))
  const mostRows = Math.floor((height + GRID_GAP) / (tabHeightOf(MIN_TAB_WIDTH) + GRID_GAP))
  let best: Candidate | null = null
  for (let columns = 1; columns <= Math.min(mostColumns, count); columns++) {
    // Never more rows than the tabs fill, so none is left empty
    for (let rows = 1; rows <= Math.min(mostRows, Math.ceil(count / columns)); rows++) {
      const candidate = candidateOf(width, height, columns, rows, count)
      if (candidate !== null && (best === null || isBetter(candidate, best))) best = candidate
    }
  }
  if (best === null) {
    // Only a space too small for one tab at its narrowest, which the switcher's window never is
    return {
      columns: 1,
      tabWidth: MIN_TAB_WIDTH,
      pictureHeight: tabHeightOf(MIN_TAB_WIDTH) - TAB_CAPTION_HEIGHT,
      shown: Math.min(count, 1),
    }
  }
  return {
    columns: best.columns,
    tabWidth: best.tabWidth,
    pictureHeight: best.pictureHeight,
    shown: best.shown,
  }
}
