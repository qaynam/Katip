<script lang="ts">
  import { onMount, tick } from "svelte"
  import type { SpotlightMessageKey, Translator } from "#modules/i18n"
  import {
    SPOTLIGHT_LAYOUTS,
    SPOTLIGHT_SEARCH_HEIGHT,
    searchTerms,
    type SpotlightSize,
  } from "#modules/spotlight"
  import type { ColorScheme, SpaceTheme } from "#modules/theme"
  import type { TabId } from "#platform/browser"
  import type { SpotlightMode, SpotlightResult, SpotlightTarget } from "#protocol"
  import CommandGlyph from "./components/CommandGlyph.svelte"
  import ResultRow from "./components/ResultRow.svelte"
  import SearchGlyph from "./components/SearchGlyph.svelte"
  import type { SearchResponse, SpotlightConnection } from "./connection/spotlight-connection"
  import { actionGlyphOf } from "./logic/action-glyph"
  import { addressSuggestionOf, fieldTextOf } from "./logic/address-completion"
  import { spotlightAppearance } from "./logic/appearance"
  import type { FaviconResolver } from "./logic/favicon"
  import {
    type BangMode,
    bangModeOf,
    bangModeOnChoosing,
    isMatchedCandidate,
    listModeOnChoosing,
    opensSidePanel,
    searchTextIn,
  } from "./logic/result-display"
  import {
    type Naming,
    namingOnChoosing,
    namingPlaceholderOf,
    namingResultsOf,
  } from "./logic/naming"
  import { selectionStepOf, stepSelection } from "./logic/selection"
  import type { ScreenRect } from "../switcher/logic/page-rect"
  import { currentSystemScheme, watchSystemScheme } from "./state/system-scheme"

  interface Props {
    connection: SpotlightConnection
    faviconUrl: FaviconResolver
    /** Closes Spotlight's window. */
    close: () => void
    translator: Translator<SpotlightMessageKey>
    size: SpotlightSize
    /**
     * Shrinks the window to the search field, or opens it out again. Called only for a size
     * whose window collapses.
     */
    setCollapsed: (collapsed: boolean) => void
    /**
     * Opens the side panel of the window Spotlight was opened over. Chrome opens it only in
     * response to a key press or click, so it is called as the choice is made, before the
     * outcome is awaited.
     */
    openSidePanel: () => void
    /**
     * The theme of the Space in the window Spotlight was opened over, as known when it opened, so
     * that it is drawn in those colors before the first results bring the theme again.
     */
    initialSpaceTheme?: SpaceTheme | null
    /**
     * What the field holds as Spotlight opens, selected so that typing replaces it: the address
     * of the active tab, for a Spotlight opened to edit it. Empty otherwise.
     */
    initialQuery?: string
    target?: SpotlightTarget
    /**
     * Where the page of `tabId` shows on the screen, in the screen's coordinates; null when that
     * can't be told.
     */
    pageRectOf?: (tabId: TabId) => Promise<ScreenRect | null>
    /**
     * Copies `picture`, a PNG data URL, to the clipboard. Resolves to whether it could; never
     * rejects.
     */
    copyPicture?: (picture: string) => Promise<boolean>
  }

  const {
    connection,
    faviconUrl,
    close,
    translator,
    size,
    setCollapsed,
    openSidePanel,
    initialSpaceTheme = null,
    initialQuery = "",
    target = "NewTab",
    pageRectOf = () => Promise.resolve(null),
    copyPicture = () => Promise.resolve(false),
  }: Props = $props()
  const t = $derived(translator.t)

  const RESULTS_ID = "spotlight-results"
  const optionId = (index: number) => `spotlight-option-${index}`

  // A site's mode is kept in bangMode, beside the usual search it is entered from
  type ListMode = Exclude<SpotlightMode, "Site">

  // Only the query it opened with: from then on, what's typed
  // svelte-ignore state_referenced_locally
  let query = $state(initialQuery)
  let mode = $state<ListMode>("All")
  const openTarget = $derived<SpotlightTarget>(mode === "Split" ? "SplitView" : target)
  // The site a bang put Spotlight in: what is typed then searches that site
  let bangMode = $state.raw<BangMode | null>(null)
  let naming = $state.raw<Naming | null>(null)
  let results = $state.raw<ReadonlyArray<SpotlightResult>>([])
  // Only the theme it opened with: from the first results on, each response brings the theme
  // svelte-ignore state_referenced_locally
  let spaceTheme = $state.raw<SpaceTheme | null>(initialSpaceTheme)
  let respondedAt = $state(Date.now())
  let selectedIndex = $state(0)
  let hasLoaded = $state(false)
  let isSearching = $state(false)
  let notice = $state<string | null>(null)
  let input = $state<HTMLInputElement>()
  let list = $state<HTMLElement>()

  // The page Spotlight was opened over, and where it shows on the screen
  let backdrop = $state<{ image: string; page: ScreenRect | null } | null>(null)
  // Where the window's page starts on the screen, below its title bar
  const placeOfWindow = () => ({
    left: window.screenX + (window.outerWidth - window.innerWidth) / 2,
    top: window.screenY + window.outerHeight - window.innerHeight,
  })
  let place = $state(placeOfWindow())

  // Opened to edit the address, Spotlight fills in the rest of the top result's address after
  // what's typed, selected so that typing on replaces it, as the browser's address bar does
  // svelte-ignore state_referenced_locally
  const completesAddress = initialQuery !== ""
  // What the field shows after the query: never searched for, only opened with the top result
  let completion = $state("")
  // Whether the last change to the field typed at its end, the one change an address is filled in
  // after: filled in after a deletion, what was deleted would come straight back
  let typedAtEnd = false
  // Whether the result selected was moved to with the arrow keys, rather than the pointer: only
  // then does the field show it, as the browser's address bar shows a suggestion
  let isSelectedWithKeys = $state(false)
  // The rest of the top result's address shows only while the top result is the one selected
  const shownText = $derived.by(() => {
    if (selectedIndex === 0) return query + completion
    if (!completesAddress || !isSelectedWithKeys) return query
    return fieldTextOf(results[selectedIndex]) ?? query
  })

  let systemScheme = $state<ColorScheme>(currentSystemScheme())
  $effect(() => watchSystemScheme((scheme) => (systemScheme = scheme)))

  const appearance = $derived(spotlightAppearance(spaceTheme, systemScheme))
  const collapses = $derived(SPOTLIGHT_LAYOUTS[size].collapses)
  // Until something is typed, commands are asked for, or there is something to say
  const isCollapsed = $derived(
    collapses &&
      mode === "All" &&
      bangMode === null &&
      naming === null &&
      query === "" &&
      notice === null,
  )
  $effect(() => {
    if (collapses) setCollapsed(isCollapsed)
  })
  const hasMatches = $derived(results.some(isMatchedCandidate))
  const fieldText = $derived.by(() => {
    if (naming !== null) {
      const asked = namingPlaceholderOf(naming, translator)
      return { label: asked, placeholder: asked }
    }
    if (mode === "Actions") {
      return {
        label: t("spotlight.commands.label"),
        placeholder: t("spotlight.commands.placeholder"),
      }
    }
    if (mode === "History") {
      return {
        label: t("spotlight.history.label"),
        placeholder: t("spotlight.history.placeholder"),
      }
    }
    if (mode === "Split" && bangMode === null) {
      return {
        label: t("spotlight.split.label"),
        placeholder: t("spotlight.split.placeholder"),
      }
    }
    if (bangMode !== null) {
      return {
        label: t("spotlight.bang.label", { site: bangMode.siteName }),
        placeholder: t("spotlight.bang.placeholder"),
      }
    }
    return { label: t("spotlight.search.label"), placeholder: t("spotlight.search.placeholder") }
  })
  const emptyMessage = $derived.by(() => {
    if (mode === "Actions") return t("spotlight.empty.noMatchingCommands")
    if (mode === "History") return t("spotlight.empty.noMatchingHistory")
    return query.trim() === "" ? t("spotlight.empty.noRecentTabs") : t("spotlight.empty.noMatches")
  })
  const selectedBangMode = $derived.by(() => {
    const selected = results[selectedIndex]
    return selected === undefined || bangMode !== null ? null : bangModeOf(selected)
  })

  // The terms of the text the results shown answer, rather than of what's typed: typed on, the
  // results would be marked with what they weren't found for until the answer came
  let answeredTerms: ReadonlyArray<string> = $state([])

  // Responses may arrive out of order, and an earlier query's must not overwrite a later one's
  let latestSearch = 0
  let latestSearchSettled = Promise.resolve()
  // The search the results shown answer
  let shownSearch = 0
  const search = (text: string, searchMode: SpotlightMode) => {
    const ticket = ++latestSearch
    isSearching = true
    latestSearchSettled = connection.search(text, searchMode).then((response) => {
      if (ticket !== latestSearch) return
      showResponse(text, searchMode, response)
      if (response !== null) shownSearch = ticket
    })
    return latestSearchSettled
  }

  const showResponse = (
    text: string,
    searchMode: SpotlightMode,
    response: SearchResponse | null,
  ) => {
    isSearching = false
    if (naming !== null) return
    if (response === null) {
      notice = t("spotlight.unreachable")
      return
    }
    notice = null
    respondedAt = Date.now()
    // A site's mode lists only the site's search, whose title is what was typed
    answeredTerms = searchMode === "Site" ? [] : searchTerms(text)
    spaceTheme = response.spaceTheme
    selectedIndex = 0
    isSelectedWithKeys = false
    hasLoaded = true
    const typedBang = /^!(\S+) $/.exec(text)?.[1]
    const [first] = response.results
    // A whole trigger followed by a space is taken as choosing it, the way it is in the browser's
    // address bar
    if (
      bangMode === null &&
      searchMode === "All" &&
      first?._tag === "SiteSearch" &&
      first.trigger === typedBang &&
      first.query === ""
    ) {
      bangMode = bangModeOf(first)
      query = ""
    }
    // In a site's mode only the site's search is offered: the rest of an answer to the usual search
    // matched the bang's text
    const listed =
      bangMode === null
        ? response.results
        : response.results.filter((result) => result._tag === "SiteSearch")
    const suggestion =
      completesAddress && typedAtEnd && bangMode === null && searchMode === "All" && text === query
        ? addressSuggestionOf(text, listed)
        : { results: listed, completion: "" }
    results = suggestion.results
    completion = suggestion.completion
  }

  // The rest of the address becomes part of what's typed, as moving the caret into it implies
  const acceptCompletion = () => {
    query += completion
    completion = ""
    typedAtEnd = false
    void searchTyped()
  }

  const searchTyped = () =>
    bangMode === null ? search(query, mode) : search(searchTextIn(bangMode, query), "Site")

  // What to search for is typed next, so the site is entered rather than anything opened
  const enterBangMode = (site: BangMode) => {
    // Not taken out of Split mode: the site's page then opens on the right too
    if (mode !== "Split") mode = "All"
    bangMode = site
    query = ""
    input?.focus()
    void searchTyped()
  }

  // The bang goes back into the field as typed, to be changed or kept
  const leaveBangMode = (site: BangMode) => {
    bangMode = null
    query = `!${site.trigger}`
    void searchTyped()
  }

  // Not left to a search: the one result is the command run with what's typed
  const showNaming = (asked: Naming) => {
    results = namingResultsOf(asked, query, translator)
    selectedIndex = 0
  }

  const enterNaming = async (asked: Naming) => {
    naming = asked
    mode = "All"
    bangMode = null
    completion = ""
    notice = null
    query = asked.action.name
    // Not shown when they come: answers still on their way are to what was typed to find the command
    latestSearch++
    isSearching = false
    hasLoaded = true
    showNaming(asked)
    await tick()
    input?.focus()
    input?.select()
  }

  const leaveNaming = () => {
    naming = null
    query = ""
    void search("", "All")
  }

  let isChoosing = false
  const choose = async (result: SpotlightResult | undefined) => {
    if (result === undefined || isChoosing) return
    const asked = naming === null ? namingOnChoosing(result) : null
    if (asked !== null) {
      void enterNaming(asked)
      return
    }
    const listMode = listModeOnChoosing(result)
    if (listMode !== null) {
      enterListMode(listMode)
      return
    }
    const site = bangModeOnChoosing(result)
    if (site !== null) {
      enterBangMode(site)
      return
    }
    if (opensSidePanel(result)) openSidePanel()
    isChoosing = true
    const outcome = await connection.choose(result, openTarget)
    isChoosing = false
    if (outcome === null) notice = t("spotlight.unreachable")
    else if (outcome._tag === "Succeeded") close()
    else if (outcome._tag === "ScreenshotKept") {
      const { tabId, mediaId, picture } = outcome
      const copied = picture === null ? null : await copyPicture(picture)
      await connection.tellScreenshotCopied(tabId, mediaId, copied)
      close()
    } else notice = outcome.reason
  }

  // Enter typed right after the text means that text, not the answer still shown for the text before
  // it. When that text's answer never comes, the results shown are for other text and open nothing
  const chooseSelected = async () => {
    if (naming !== null) {
      void choose(results[selectedIndex])
      return
    }
    while (isSearching) await latestSearchSettled
    if (shownSearch === latestSearch) void choose(results[selectedIndex])
  }

  const switchMode = (next: ListMode) => {
    mode = next
    void search(query, next)
  }

  // Not kept as the first search of the mode: what was typed was meant to find the command
  const enterListMode = (next: ListMode) => {
    query = ""
    input?.focus()
    switchMode(next)
  }

  const hasModifier = (event: KeyboardEvent) =>
    event.shiftKey || event.altKey || event.ctrlKey || event.metaKey

  const onkeydown = (event: KeyboardEvent) => {
    // While an input method is composing, Enter and the arrow keys confirm text and pick candidates
    if (event.isComposing) return
    // The results are hidden then, and nothing unseen is selected or opened
    if (isCollapsed && (event.key === "Enter" || selectionStepOf(event) !== null)) {
      event.preventDefault()
      return
    }
    const step = selectionStepOf(event)
    if (step !== null) {
      event.preventDefault()
      isSelectedWithKeys = true
      selectedIndex = stepSelection(selectedIndex, results.length, step)
      return
    }
    switch (event.key) {
      case "ArrowLeft":
      case "ArrowRight":
      case "Home":
      case "End":
        if (completion !== "" && selectedIndex === 0) acceptCompletion()
        return
      case "Tab":
        if (hasModifier(event)) return
        if (naming !== null) {
          event.preventDefault()
          return
        }
        // Never left to the browser: it would move the focus out of the search field, where
        // nothing else is meant to be reached with Tab
        event.preventDefault()
        if (selectedBangMode !== null) enterBangMode(selectedBangMode)
        else if (query === "" && mode === "All" && bangMode === null) switchMode("Actions")
        return
      case "Backspace":
        if (naming !== null) {
          if (query !== "") return
          event.preventDefault()
          leaveNaming()
          return
        }
        if (bangMode !== null && query === "") {
          event.preventDefault()
          leaveBangMode(bangMode)
          return
        }
        if (mode === "All" || query !== "") return
        event.preventDefault()
        switchMode("All")
        return
      case "Enter":
        event.preventDefault()
        void chooseSelected()
        return
      case "Escape":
        event.preventDefault()
        // Back to what was typed, as the browser's address bar goes back from a suggestion
        if (naming !== null) leaveNaming()
        else if (shownText !== query + completion) selectedIndex = 0
        else if (completion !== "") completion = ""
        else if (bangMode !== null) leaveBangMode(bangMode)
        else if (mode !== "All") switchMode("All")
        else close()
        return
    }
  }

  $effect(() => {
    void results
    list?.querySelector(`#${optionId(selectedIndex)}`)?.scrollIntoView({ block: "nearest" })
  })

  $effect(() => {
    if (input === undefined || completion === "" || selectedIndex !== 0) return
    // Set here too: typed on along the rest of the address, the field's text is the same as it was,
    // and the value bound to it isn't set again over what was just typed
    input.value = query + completion
    input.setSelectionRange(query.length, query.length + completion.length)
  })

  onMount(() => {
    connection.onPictured((picture) => {
      void pageRectOf(picture.tabId)
        .catch(() => null)
        .then((page) => {
          backdrop = { image: picture.image, page }
        })
    })
    input?.focus()
    input?.select()
    void search(query, mode)
  })
</script>

<svelte:window {onkeydown} onblur={close} onresize={() => (place = placeOfWindow())} />

<div
  class="spotlight"
  class:shows-page={backdrop !== null}
  data-scheme={appearance.scheme}
  style:--search-height="{SPOTLIGHT_SEARCH_HEIGHT}px"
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
  <main class="panel">
    <div class="search">
      <span class="search-glyph"><SearchGlyph size={20} /></span>
      {#if mode === "Actions"}
        <span class="mode-chip">{t("spotlight.commands.badge")}</span>
      {:else if mode === "History"}
        <span class="mode-chip icon-chip">
          <CommandGlyph glyph="clock" size={14} />
          {t("spotlight.history.badge")}
        </span>
      {:else if mode === "Split"}
        <span class="mode-chip icon-chip">
          <CommandGlyph glyph="split" size={14} />
          {t("spotlight.split.badge")}
        </span>
      {/if}
      {#if naming !== null}
        <span class="mode-chip icon-chip">
          <CommandGlyph glyph={actionGlyphOf(naming.action)} size={14} />
          {naming.title}
        </span>
      {/if}
      {#if bangMode !== null}
        {@const icon = faviconUrl(bangMode.iconPageUrl)}
        <span class="mode-chip icon-chip">
          {#if icon !== null}<img src={icon} alt="" width="14" height="14" />{/if}
          {bangMode.siteName}
        </span>
      {/if}
      <input
        bind:this={input}
        class="query"
        type="text"
        role="combobox"
        aria-label={fieldText.label}
        aria-expanded={!isCollapsed}
        aria-controls={RESULTS_ID}
        aria-autocomplete="list"
        aria-activedescendant={results.length > 0 ? optionId(selectedIndex) : undefined}
        placeholder={fieldText.placeholder}
        autocomplete="off"
        spellcheck="false"
        value={shownText}
        oninput={(event) => {
          const typed = event.currentTarget.value
          if (naming !== null) {
            query = typed
            showNaming(naming)
            return
          }
          typedAtEnd =
            event instanceof InputEvent &&
            event.inputType === "insertText" &&
            event.currentTarget.selectionStart === typed.length
          // Typed on along the rest of the address, it stays filled in without waiting for the
          // answer, as the browser's address bar keeps it
          const shownCompletion = selectedIndex === 0 ? completion : ""
          const filled = query + shownCompletion
          completion =
            typedAtEnd &&
            shownCompletion !== "" &&
            filled.toLowerCase().startsWith(typed.toLowerCase())
              ? filled.slice(typed.length)
              : ""
          // What's typed over a result's address edits the address
          isSelectedWithKeys = false
          query = typed
          // A ! starts a bang, though not in history mode, which searches no site: what was found
          // for the text before it would flash by until the answer comes, so only what bangs found
          // stays up meanwhile
          if (bangMode === null && mode !== "History" && query.trimStart().startsWith("!")) {
            results = results.filter(
              (result) => result._tag === "SiteSearch" || result._tag === "BangSuggestion",
            )
            selectedIndex = 0
          }
          void searchTyped()
        }}
      />
      <span
        class="spinner"
        class:visible={isSearching && hasLoaded && bangMode === null}
        aria-hidden="true"
      ></span>
    </div>

    {#if !isCollapsed}
      <div class="body">
        {#if !hasLoaded}
          <p class="message loading" role="status">{t("spotlight.loading")}</p>
        {:else if !hasMatches}
          <p class="message" role="status">{emptyMessage}</p>
        {/if}
        {#if results.length > 0}
          <div
            bind:this={list}
            id={RESULTS_ID}
            class="results"
            role="listbox"
            aria-label={t("spotlight.results.label")}
          >
            {#each results as result, index (index)}
              <ResultRow
                id={optionId(index)}
                {result}
                isSelected={index === selectedIndex}
                now={respondedAt}
                {translator}
                showsKind={mode === "All" || mode === "Split"}
                terms={answeredTerms}
                target={openTarget}
                {faviconUrl}
                onchoose={() => choose(result)}
                onpoint={() => {
                  selectedIndex = index
                  isSelectedWithKeys = false
                }}
              />
            {/each}
          </div>
        {/if}
      </div>

      {#if notice !== null}
        <p class="notice" role="alert">{notice}</p>
      {/if}

      <footer class="hints" aria-hidden="true">
        {#if selectedBangMode !== null}
          <span><kbd>tab</kbd>{t("spotlight.hint.complete")}</span>
        {:else if mode === "All" && query === "" && bangMode === null}
          <span><kbd>tab</kbd>{t("spotlight.hint.commands")}</span>
        {/if}
        <span><kbd>↑</kbd><kbd>↓</kbd>{t("spotlight.hint.select")}</span>
        <span><kbd>↵</kbd>{t("spotlight.hint.open")}</span>
        <span
          ><kbd>esc</kbd>{mode !== "All" || bangMode !== null
            ? t("spotlight.hint.back")
            : t("common.close")}</span
        >
      </footer>
    {/if}
  </main>
</div>

<style>
  .spotlight {
    --selected-surface: color-mix(in srgb, var(--accent) 24%, transparent);
    --icon-tile: color-mix(in srgb, var(--text) 8%, transparent);

    box-sizing: border-box;
    position: relative;
    isolation: isolate;
    height: 100vh;
    overflow: hidden;
    background: var(--background);
    color: var(--text);
    font-size: 13px;
    line-height: 1.35;
    -webkit-font-smoothing: antialiased;
  }

  /* Faded in slowly, the panel's glass thinning with it: the picture comes a moment after the
     window opens, and swapped in at once, the Space's colors would flash to the page's */
  .backdrop {
    position: absolute;
    inset: 0;
    z-index: -1;
    overflow: hidden;
    animation: backdrop-in 700ms ease-out;
  }

  /* As blurred as behind the tab switcher's tabs: less, and a photo on the page would show
     through as a muddy patch of color */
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

  /* A little of the Space's colors only: the panel's glass over it keeps the results' text
     readable, and more would leave the page barely showing through. Not color-mix(): a theme of
     several colors is a gradient */
  .backdrop::after {
    content: "";
    position: absolute;
    inset: 0;
    background: var(--background);
    opacity: 0.3;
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

    .panel {
      transition: none;
    }
  }

  .spotlight[data-scheme="light"] {
    color-scheme: light;
    --glass-bg: rgb(255 255 255 / 0.62);
  }

  .spotlight[data-scheme="dark"] {
    color-scheme: dark;
    --glass-bg: rgb(30 30 36 / 0.62);
  }

  /* Thinner glass over the page: as thick as over the Space's colors alone, the blurred page
     would show through as little more than one pale color */
  .spotlight.shows-page[data-scheme="light"] {
    --glass-bg: rgb(255 255 255 / 0.4);
  }

  .spotlight.shows-page[data-scheme="dark"] {
    --glass-bg: rgb(30 30 36 / 0.4);
  }

  .spotlight :global(*),
  .spotlight :global(*::before),
  .spotlight :global(*::after) {
    box-sizing: border-box;
  }

  .panel {
    display: flex;
    flex-direction: column;
    height: 100%;
    overflow: hidden;
    background: var(--glass-bg);
    transition: background-color 700ms ease-out;
  }

  .search {
    display: flex;
    flex: none;
    align-items: center;
    gap: 12px;
    height: var(--search-height);
    padding: 0 18px;
    border-bottom: 1px solid var(--divider);
  }

  .search-glyph {
    color: var(--text-muted);
  }

  .icon-chip {
    display: inline-flex;
    align-items: center;
    gap: 5px;
  }

  .icon-chip img {
    border-radius: 3px;
  }

  .mode-chip {
    flex: none;
    padding: 3px 8px;
    border-radius: 6px;
    background: var(--selected-surface);
    color: var(--text);
    font-size: 12.5px;
    font-weight: 600;
    line-height: 1.3;
  }

  .query {
    flex: 1;
    min-width: 0;
    padding: 0;
    border: none;
    outline: none;
    background: transparent;
    color: var(--text);
    font: inherit;
    font-size: 20px;
    font-weight: 500;
    caret-color: var(--accent);
  }

  .query::placeholder {
    color: var(--text-muted);
  }

  .spinner {
    width: 14px;
    height: 14px;
    border: 1.5px solid var(--divider);
    border-top-color: var(--text-muted);
    border-radius: 50%;
    opacity: 0;
    transition: opacity 120ms ease 120ms;
    animation: spin 700ms linear infinite;
  }

  .spinner.visible {
    opacity: 1;
  }

  .body {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 6px;
  }

  .results {
    display: flex;
    flex-direction: column;
  }

  .message {
    margin: 0;
    padding: 12px 12px 8px;
    color: var(--text-muted);
  }

  /* Results usually arrive within a moment; a word that shows only for that moment reads as a
     flicker, so it shows only once the wait is long enough to need saying */
  .loading {
    animation: show-after-wait 0s 400ms both;
  }

  @keyframes show-after-wait {
    from {
      visibility: hidden;
    }
  }

  .notice {
    flex: none;
    margin: 0;
    padding: 8px 18px;
    border-top: 1px solid var(--divider);
    color: var(--text);
    font-size: 12px;
  }

  .hints {
    display: flex;
    flex: none;
    gap: 16px;
    justify-content: flex-end;
    padding: 7px 14px;
    border-top: 1px solid var(--divider);
    color: var(--text-muted);
    font-size: 11.5px;
  }

  .hints span {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }

  kbd {
    display: inline-grid;
    place-items: center;
    min-width: 18px;
    height: 18px;
    padding: 0 4px;
    border-radius: 5px;
    background: var(--icon-tile);
    font: inherit;
    font-size: 11px;
  }

  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .spinner {
      animation: none;
    }
  }
</style>
