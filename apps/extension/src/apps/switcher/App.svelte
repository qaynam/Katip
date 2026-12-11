<script lang="ts">
  import { onMount, tick } from "svelte"
  import type { SwitcherMessageKey, Translator } from "#modules/i18n"
  import type { ColorScheme, SpaceTheme } from "#modules/theme"
  import type { TabId } from "#platform/browser"
  import { spotlightAppearance } from "../spotlight/logic/appearance"
  import { currentSystemScheme, watchSystemScheme } from "../spotlight/state/system-scheme"
  import {
    ANSWER_SOON_MS,
    type SwitcherPicture,
    type SwitcherTabs,
    type TabSwitcherConnection,
  } from "./connection"
  import { type GridCell, gridCellsOf, indexToGoBackTo } from "./logic/grid-cells"
  import { fitGrid, GRID_GAP, gridSizeOf } from "./logic/grid-layout"
  import type { ScreenRect } from "./logic/page-rect"
  import { tabsMatching } from "./logic/tab-search"
  import SearchGlyph from "../spotlight/components/SearchGlyph.svelte"

  interface Props {
    connection: TabSwitcherConnection
    faviconUrl: (pageUrl: string) => string
    /** Closes the switcher's window. */
    close: () => void
    translator: Translator<SwitcherMessageKey>
    /** The theme of the Space in the window the switcher was opened over. */
    spaceTheme?: SpaceTheme | null
    /**
     * Asks for access to every site, which Katip needs to picture every page. Resolves to whether
     * it was granted. Chrome asks only in response to a click, so it is called as the button is.
     */
    askToPictureEveryPage: () => Promise<boolean>
    /**
     * Makes the window narrower by `width` and shorter by `height`, keeping it centered where it
     * is, and resolves once the page has the new size.
     */
    shrinkWindow: (by: { width: number; height: number }) => Promise<void>
    /** Called once the switcher is ready to be seen: laid out, and its window shrunk to fit. */
    onReady: () => void
    /**
     * Where the page of `tabId` shows on the screen, in the screen's coordinates; null when that
     * can't be told.
     */
    pageRectOf: (tabId: TabId) => Promise<ScreenRect | null>
  }

  const {
    connection,
    faviconUrl,
    close,
    translator,
    spaceTheme = null,
    askToPictureEveryPage,
    shrinkWindow,
    onReady,
    pageRectOf,
  }: Props = $props()
  const t = $derived(translator.t)

  const GRID_ID = "switcher-tabs"
  // Around the grid, inside the space it fills
  const GRID_PADDING = 16
  const optionId = (index: number) => `switcher-tab-${index}`
  const SPLIT_SIDE_IDS = { Left: "switcher-split-left", Right: "switcher-split-right" } as const

  let shown = $state<SwitcherTabs | "loading" | "unreachable">("loading")
  // Kept as the tab rather than its place: the grid lays the tabs out again once it knows its size,
  // and the two sides of a split view can move a tab to another place then. null until one is
  // chosen with the keys or the pointer, for the one to go back to
  let selectedTabId = $state<TabId | null>(null)
  let isChoosing = $state(false)
  let isAsking = $state(false)
  // Whether Katip is taking long enough to answer to say so: before then, a note flashing up for a
  // moment would only distract
  let isAnswerLate = $state(false)
  let pictured = $state<SwitcherPicture | null>(null)
  let space = $state({ width: 0, height: 0 })
  let systemScheme = $state<ColorScheme>(currentSystemScheme())

  const allTabs = $derived(
    typeof shown === "string"
      ? []
      : shown.tabs.map((tab) =>
          tab.tabId === pictured?.tabId ? { ...tab, preview: pictured.image } : tab,
        ),
  )
  // What's typed while the switcher is open, which narrows the tabs down to those it matches
  let query = $state("")
  let queryInput = $state<HTMLInputElement>()
  const matchingTabs = $derived(tabsMatching(allTabs, query))
  // Laid out to fit without scrolling: the tabs that don't fit are the oldest, which typing finds
  const layout = $derived(
    fitGrid(space.width - GRID_PADDING * 2, space.height - GRID_PADDING * 2, matchingTabs.length),
  )
  const cells = $derived(
    gridCellsOf(matchingTabs, layout.columns, Math.ceil(layout.shown / layout.columns)),
  )
  // The tab left from leads; of the tabs a search finds, the first is selected instead
  const firstSelectedIndex = $derived(
    query === "" && allTabs[0] !== undefined ? indexToGoBackTo(cells, allTabs[0]) : 0,
  )
  const selectedIndex = $derived.by(() => {
    const at = cells.findIndex((cell) => cell._tag === "Tab" && cell.tab.tabId === selectedTabId)
    return at === -1 ? firstSelectedIndex : at
  })
  // Where the page the switcher was opened over shows on the screen: null where that can't be
  // told, undefined until it's known
  let callerPage = $state<ScreenRect | null | undefined>(undefined)
  // That page as pictured as the switcher opened, and until then, as it was pictured last: a new
  // picture takes a moment, and the window would come up without one meanwhile
  const backdrop = $derived.by(() => {
    if (callerPage === undefined || typeof shown === "string") return null
    const image = pictured?.image ?? shown.tabs[0]?.preview ?? null
    return image === null ? null : { image, page: callerPage }
  })
  let pictureTaken: () => void = () => {}
  const firstPicture = new Promise<void>((resolve) => {
    pictureTaken = resolve
  })
  // Where the window's page starts on the screen, below its title bar
  const placeOfWindow = () => ({
    left: window.screenX + (window.outerWidth - window.innerWidth) / 2,
    top: window.screenY + window.outerHeight - window.innerHeight,
  })
  let place = $state(placeOfWindow())
  const appearance = $derived(spotlightAppearance(spaceTheme, systemScheme))

  // The window then shrinks to the grid, once, so that the space around it is the same all round:
  // pictures as wide to tall as a page leave a grid that seldom fills the window both ways
  let isFitted = false
  $effect(() => {
    if (isFitted || shown === "loading") return
    const hasTabs = typeof shown !== "string" && cells.length > 0
    const grid = hasTabs ? gridSizeOf(layout) : null
    if (hasTabs && (grid === null || callerPage === undefined)) return
    isFitted = true
    const by =
      grid === null
        ? { width: 0, height: 0 }
        : {
            width: Math.max(0, Math.floor(space.width - GRID_PADDING * 2 - grid.width)),
            height: Math.max(0, Math.floor(space.height - GRID_PADDING * 2 - grid.height)),
          }
    void (by.width > 1 || by.height > 1 ? shrinkWindow(by) : Promise.resolve())
      .then(() => (backdrop === null ? whileWaiting(firstPicture, PICTURE_WAIT_MS) : undefined))
      .then(picturesDecoded)
      .then(onReady)
  })

  // Long enough for the page to be pictured when Chrome can take the picture at once
  const PICTURE_WAIT_MS = 150
  // Long enough to decode a window's worth of pictures
  const DECODE_WAIT_MS = 150
  const whileWaiting = (until: Promise<unknown>, ms: number) =>
    Promise.race([until, new Promise((resolve) => setTimeout(resolve, ms))])

  let root = $state<HTMLElement>()
  // Shown before its pictures are decoded, the switcher would show them in one by one
  const picturesDecoded = async () => {
    await tick()
    const images = [...(root?.querySelectorAll("img") ?? [])]
    await whileWaiting(
      // jsdom has no decode()
      Promise.all(images.map((image) => image.decode?.().catch(() => {}))),
      DECODE_WAIT_MS,
    )
  }

  // Letting go of the shortcut's keys doesn't switch, as it does with Alt+Tab: the window hears them
  // let go of only once it's in front, which may be before or after they are, so the same press
  // would switch at once one time and stay open the next

  // An empty cell is passed over toward `past`: one ends a row, so going up or down onto it, the
  // tab before it in that row is the nearest
  const select = (index: number, past: 1 | -1) => {
    const count = cells.length
    if (count === 0) return
    let at = ((index % count) + count) % count
    while (cells[at]?._tag === "Empty") at = (at + past + count) % count
    const cell: GridCell | undefined = cells[at]
    if (cell?._tag === "Tab") selectedTabId = cell.tab.tabId
  }

  const choose = async (index: number) => {
    const cell: GridCell | undefined = cells[index]
    if (cell?._tag !== "Tab" || isChoosing) return
    isChoosing = true
    await connection.choose(cell.tab.tabId)
    close()
  }

  const onkeydown = (event: KeyboardEvent) => {
    // While an input method is composing, Enter and the arrow keys confirm text and pick candidates
    if (event.isComposing) return
    // Not typed into the search: Option and a letter type a symbol on macOS, as the shortcut
    // pressed again would if Chrome let it through
    if (event.altKey && !event.ctrlKey && !event.metaKey && event.key.length === 1) {
      event.preventDefault()
      return
    }
    const step = ((): readonly [number, 1 | -1] | null => {
      switch (event.key) {
        case "Tab":
          return event.shiftKey ? [-1, -1] : [1, 1]
        case "ArrowRight":
          return [1, 1]
        case "ArrowLeft":
          return [-1, -1]
        case "ArrowDown":
          return [layout.columns, -1]
        case "ArrowUp":
          return [-layout.columns, -1]
        default:
          return null
      }
    })()
    if (step !== null) {
      event.preventDefault()
      select(selectedIndex + step[0], step[1])
    } else if (event.key === "Enter") {
      event.preventDefault()
      void choose(selectedIndex)
    } else if (event.key === "Escape") {
      event.preventDefault()
      if (query === "") close()
      else {
        query = ""
        selectedTabId = null
      }
    }
  }

  // Chrome's question about access takes the focus from the window, which mustn't close it
  const onblur = () => {
    if (!isAsking && !isChoosing) close()
  }

  const askForPictures = async () => {
    isAsking = true
    try {
      const granted = await askToPictureEveryPage()
      if (granted && typeof shown !== "string") shown = { ...shown, picturesEveryPage: true }
    } finally {
      isAsking = false
    }
  }

  // Only for web pages: the host of Katip's own pages, or of the browser's, is an ID or nothing
  const hostOf = (url: string) =>
    URL.canParse(url) && /^https?:$/.test(new URL(url).protocol) ? new URL(url).host : ""

  const measure = (element: HTMLElement) => {
    const observer = new ResizeObserver(([entry]) => {
      if (entry !== undefined) {
        space = { width: entry.contentRect.width, height: entry.contentRect.height }
      }
    })
    observer.observe(element)
    return () => observer.disconnect()
  }

  onMount(() => {
    // Hidden until something is typed, the search has the focus from the start so the first key
    // typed goes into it
    queryInput?.focus()
    connection.onAdvance(() => select(selectedIndex + 1, 1))
    connection.onPictured((picture) => {
      pictured = picture
      pictureTaken()
    })
    const lateAnswer = setTimeout(() => {
      isAnswerLate = true
    }, ANSWER_SOON_MS)
    void connection.tabs.then((answer) => {
      shown = answer ?? "unreachable"
      const leftFrom = answer?.tabs[0]
      if (leftFrom === undefined) callerPage = null
      else {
        void pageRectOf(leftFrom.tabId)
          .catch(() => null)
          .then((page) => {
            callerPage = page
          })
      }
    })
    const stopWatchingScheme = watchSystemScheme((scheme) => {
      systemScheme = scheme
    })
    return () => {
      clearTimeout(lateAnswer)
      stopWatchingScheme()
    }
  })
</script>

<svelte:window {onkeydown} {onblur} onresize={() => (place = placeOfWindow())} />

<div
  bind:this={root}
  class="switcher"
  data-scheme={appearance.scheme}
  style:--background={appearance.background}
  style:--text={appearance.text}
  style:--text-muted={appearance.mutedText}
  style:--accent={appearance.accent}
  style:--divider={appearance.divider}
>
  <!-- Extensions can't open a window that lets what's behind it show through, so the page it was
       opened over is drawn instead, where it is behind the window, blurred as through frosted
       glass. Where that can't be told, the page is spread over the whole window -->
  {#if backdrop !== null}
    <div class="backdrop" aria-hidden="true">
      {#if backdrop.page === null}
        <img class="spread" src={backdrop.image} alt="" />
      {:else}
        <img
          src={backdrop.image}
          alt=""
          style:left="{backdrop.page.left - place.left}px"
          style:top="{backdrop.page.top - place.top}px"
          style:width="{backdrop.page.width}px"
          style:height="{backdrop.page.height}px"
        />
      {/if}
    </div>
  {/if}
  <!-- Always there, so typing narrows the tabs down without moving them: a field showing up as
       typing starts would push the grid down -->
  <header class="bar">
    <div class="search-field">
      <SearchGlyph size={15} />
      <input
        bind:this={queryInput}
        bind:value={query}
        class="query"
        type="text"
        role="combobox"
        placeholder={t("switcher.search.label")}
        aria-label={t("switcher.search.label")}
        aria-controls={GRID_ID}
        aria-expanded="true"
        aria-activedescendant={cells.length > 0 ? optionId(selectedIndex) : undefined}
        autocomplete="off"
        spellcheck="false"
        oninput={() => {
          selectedTabId = null
        }}
      />
    </div>
    {#if typeof shown !== "string" && !shown.picturesEveryPage}
      <span class="offer-detail">{t("switcher.pictures.detail")}</span>
      <button type="button" class="offer-button" onclick={() => void askForPictures()}>
        {t("switcher.pictures.allow")}
      </button>
    {/if}
  </header>
  <!-- Hidden, but still read out as the description of the tabs that refer to them -->
  <span id={SPLIT_SIDE_IDS.Left} hidden>{t("switcher.tab.leftOfSplit")}</span>
  <span id={SPLIT_SIDE_IDS.Right} hidden>{t("switcher.tab.rightOfSplit")}</span>
  <div class="space" {@attach measure}>
    {#if shown === "loading"}
      {#if isAnswerLate}
        <p class="status">{t("switcher.loading")}</p>
      {/if}
    {:else if shown === "unreachable"}
      <p class="status">{t("switcher.unreachable")}</p>
    {:else if cells.length === 0}
      <p class="status">
        {query === "" ? t("switcher.empty") : t("switcher.search.noMatches")}
      </p>
    {:else}
      <div
        id={GRID_ID}
        class="grid"
        role="listbox"
        tabindex="-1"
        aria-label={t("switcher.tabs.label")}
        aria-activedescendant={optionId(selectedIndex)}
        style:padding="{GRID_PADDING}px"
        style:gap="{GRID_GAP}px"
        style:--gap="{GRID_GAP}px"
        style:grid-template-columns={layout.tabWidth === null
          ? `repeat(${layout.columns}, minmax(0, 1fr))`
          : `repeat(${layout.columns}, ${layout.tabWidth}px)`}
      >
        <!-- Each cell placed where its place in the list puts it, rather than left to the grid: the
             card of a split view takes the places of its two tabs, which the grid would pass over -->
        {#each cells as cell, index (cell._tag === "Tab" ? cell.tab.tabId : `empty-${index}`)}
          {@const row = Math.floor(index / layout.columns) + 1}
          {@const column = (index % layout.columns) + 1}
          {#if cell._tag === "Tab"}
            {@const tab = cell.tab}
            {#if cell.pane === "Left"}
              <div
                class="split"
                aria-hidden="true"
                style:grid-row={row}
                style:grid-column="{column} / span 2"
              ></div>
            {/if}
            <div
              id={optionId(index)}
              class="tab"
              data-pane={cell.pane}
              style:grid-row={row}
              style:grid-column={column}
              role="option"
              tabindex="-1"
              aria-selected={index === selectedIndex}
              aria-label={tab.title}
              aria-describedby={cell.pane === null ? undefined : SPLIT_SIDE_IDS[cell.pane]}
              onpointermove={() => select(index, 1)}
              onclick={() => void choose(index)}
              onkeydown={() => {}}
            >
              <div
                class="picture"
                style:height={layout.pictureHeight === null ? null : `${layout.pictureHeight}px`}
              >
                {#if tab.preview === null}
                  <img
                    class="picture-icon"
                    src={faviconUrl(tab.url)}
                    alt=""
                    width="32"
                    height="32"
                  />
                {:else}
                  <img class="picture-page" src={tab.preview} alt="" />
                {/if}
              </div>
              <div class="label">
                <div class="caption">
                  <img class="icon" src={faviconUrl(tab.url)} alt="" width="16" height="16" />
                  <span class="title">{tab.title}</span>
                </div>
                <span class="host">{hostOf(tab.url)}</span>
              </div>
            </div>
          {/if}
        {/each}
      </div>
    {/if}
  </div>
</div>

<style>
  .switcher {
    --hairline: color-mix(in srgb, var(--text) 10%, transparent);
    --well: color-mix(in srgb, var(--text) 7%, transparent);
    /* Stronger than the muted text elsewhere: the page showing through a tab can be dark under
       dark text, or light under light text */
    --tab-muted: color-mix(in srgb, var(--text) 72%, transparent);
    box-sizing: border-box;
    position: relative;
    isolation: isolate;
    display: flex;
    flex-direction: column;
    height: 100vh;
    overflow: hidden;
    background: var(--background);
    color: var(--text);
    font-size: 13px;
    line-height: 1.35;
    -webkit-font-smoothing: antialiased;
  }

  /* The chosen tab's colors: white on a dark window and the reverse on a light one, rather than
     the Space's, in which it would hardly stand out among pages pictured in all colors */
  .switcher[data-scheme="light"] {
    color-scheme: light;
    --chosen: rgb(28 28 31);
    --on-chosen: rgb(255 255 255);
  }

  .switcher[data-scheme="dark"] {
    color-scheme: dark;
    --chosen: rgb(255 255 255);
    --on-chosen: rgb(28 28 31);
  }

  .switcher :global(*),
  .switcher :global(*::before),
  .switcher :global(*::after) {
    box-sizing: border-box;
  }

  .backdrop {
    position: absolute;
    inset: 0;
    z-index: -1;
    overflow: hidden;
    animation: backdrop-in 160ms ease-out;
  }

  .backdrop img {
    position: absolute;
    filter: blur(28px) saturate(1.4);
  }

  /* Blurred, the picture fades out toward its edges, which scaled up fall outside the window */
  .backdrop img.spread {
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    transform: scale(1.15);
  }

  /* The Space's colors, faint enough for the page to show through. Not color-mix(): a theme of
     several colors is a gradient */
  .backdrop::after {
    content: "";
    position: absolute;
    inset: 0;
    background: var(--background);
    opacity: 0.4;
  }

  @keyframes backdrop-in {
    from {
      opacity: 0;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .backdrop {
      animation: none;
    }
  }

  /* The grid sits at the top left of what's left of the window, which shrinks to it as it opens:
     narrowed down by typing, the tabs left close up there rather than move to the middle */
  .space {
    flex: 1;
    display: grid;
    place-items: start;
    min-height: 0;
    overflow: hidden;
  }

  .bar {
    display: flex;
    flex: none;
    align-items: center;
    gap: 12px;
    min-width: 0;
    padding: 16px 16px 0;
    color: var(--tab-muted);
    font-size: 12px;
  }

  .search-field {
    display: flex;
    flex: 1;
    align-items: center;
    gap: 8px;
    min-width: 0;
    padding: 0 12px;
    border-radius: 12px;
  }

  .query {
    flex: 1;
    min-width: 0;
    height: 36px;
    padding: 0;
    border: none;
    outline: none;
    background: transparent;
    color: var(--text);
    font: inherit;
    font-size: 14px;
  }

  .query::placeholder {
    color: var(--tab-muted);
  }

  /* Each tab and the search field stand on a surface of their own, more of the Space's colors
     than the page behind, so they stand out from it without glaring over a page much darker or
     lighter */
  .search-field,
  .tab,
  .split {
    position: relative;
    isolation: isolate;
    box-shadow: 0 0 0 1px var(--hairline);
  }

  /* Not color-mix(): a theme of several colors is a gradient */
  .search-field::before,
  .tab::before,
  .split::before {
    content: "";
    position: absolute;
    inset: 0;
    z-index: -1;
    border-radius: inherit;
    background: var(--background);
    opacity: 0.6;
  }

  /* Words alone in the middle, with no surface: with no tab around it, a card would look like
     a tab */
  .status {
    place-self: center;
    margin: 0;
    padding: 16px 24px;
    color: var(--tab-muted);
    text-align: center;
  }

  .grid {
    display: grid;
    max-width: 100%;
    outline: none;
  }

  /* The picture reaches the tab's edges, and the label beneath it is as tall as grid-layout.ts
     lays it out: its TAB_CAPTION_HEIGHT is the label's padding, the caption and the host */
  .tab {
    display: flex;
    flex-direction: column;
    min-width: 0;
    overflow: hidden;
    border-radius: 14px;
    cursor: default;
  }

  /* The two tabs of a split view make one card, as their window shows them side by side: the card
     is drawn once behind both, and each reaches halfway into the gap between their places to meet
     the other at a hairline. Not one option for both, so either side can still be chosen as any
     tab is */
  .split {
    border-radius: 14px;
  }

  .tab[data-pane] {
    box-shadow: none;
  }

  .tab[data-pane]::before {
    content: none;
  }

  .tab[data-pane="Left"] {
    margin-right: calc(var(--gap) / -2);
    border-top-right-radius: 0;
    border-bottom-right-radius: 0;
  }

  .tab[data-pane="Right"] {
    margin-left: calc(var(--gap) / -2);
    border-top-left-radius: 0;
    border-bottom-left-radius: 0;
    box-shadow: -1px 0 0 var(--hairline);
  }

  .tab[aria-selected="true"] {
    z-index: 1;
    box-shadow: 0 0 0 2px var(--chosen);
  }

  .picture {
    display: grid;
    place-items: center;
    aspect-ratio: 16 / 10;
    overflow: hidden;
    background: var(--well);
  }

  /* Cut to fit from its right and bottom: a page starts at its top left, where its name and
     its heading usually are */
  .picture-page {
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: top left;
  }

  .picture-icon {
    border-radius: 6px;
  }

  .label {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    padding: 8px 12px;
  }

  .caption {
    display: flex;
    align-items: center;
    gap: 8px;
    height: 20px;
    min-width: 0;
  }

  .icon {
    flex: none;
    border-radius: 3px;
  }

  .title {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    font-weight: 500;
  }

  .host {
    height: 16px;
    overflow: hidden;
    line-height: 16px;
    white-space: nowrap;
    text-overflow: ellipsis;
    color: var(--tab-muted);
    font-size: 12px;
  }

  .tab[aria-selected="true"] .label {
    background: var(--chosen);
    color: var(--on-chosen);
  }

  .tab[aria-selected="true"] .host {
    color: color-mix(in srgb, var(--on-chosen) 64%, transparent);
  }

  /* Shown only until every page may be pictured */
  .offer-detail {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .offer-button {
    flex: none;
    padding: 4px 10px;
    border: 1px solid var(--hairline);
    border-radius: 8px;
    background: transparent;
    color: var(--text);
    font-size: 12px;
  }

  .offer-button:hover {
    background: var(--well);
  }

  .offer-button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
</style>
