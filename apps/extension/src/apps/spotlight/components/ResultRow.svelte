<script lang="ts">
  import type { SpotlightMessageKey, Translator } from "#modules/i18n"
  import type { SpotlightResult, SpotlightTarget } from "#protocol"
  import type { FaviconResolver } from "../logic/favicon"
  import { markedDetail, markedPieces } from "../logic/marked-text"
  import { displayOf } from "../logic/result-display"
  import ResultIcon from "./ResultIcon.svelte"

  interface Props {
    id: string
    result: SpotlightResult
    isSelected: boolean
    /** The time a history page's "days ago" counts from, in epoch milliseconds. */
    now: number
    translator: Translator<SpotlightMessageKey>
    /** Whether to show the kind at the right end. Hidden when every row is known to be one kind. */
    showsKind?: boolean
    /**
     * What the results were found for, as `searchTerms` makes it ready, marked in the title and the
     * address as the browser's address bar marks it.
     */
    terms?: ReadonlyArray<string>
    /** Where a URL chosen opens. */
    target?: SpotlightTarget
    faviconUrl: FaviconResolver
    onchoose: () => void
    /** Called when the mouse points at the row, to move the selection to it. */
    onpoint: () => void
  }

  const {
    id,
    result,
    isSelected,
    now,
    translator,
    showsKind = true,
    terms = [],
    target = "NewTab",
    faviconUrl,
    onchoose,
    onpoint,
  }: Props = $props()
  const display = $derived(displayOf(result, now, translator, target))
  const titlePieces = $derived(markedPieces(display.title, display.marksTitle ? terms : []))
  const detailPieces = $derived(markedDetail(display.detailParts, terms))
</script>

<!-- The keyboard works from the input through aria-activedescendant, so pressing a row must not
     take focus from the input -->
<button
  {id}
  class="row"
  class:selected={isSelected}
  type="button"
  role="option"
  tabindex="-1"
  aria-selected={isSelected}
  onpointermove={onpoint}
  onmousedown={(event) => event.preventDefault()}
  onclick={onchoose}
>
  <ResultIcon icon={display.icon} {faviconUrl} />
  <span class="text">
    <!-- Each piece on the same line as the next: whitespace between them would show as spaces -->
    <span class="title"
      >{#each titlePieces as piece, index (index)}{#if piece.isMarked}<b>{piece.text}</b
          >{:else}{piece.text}{/if}{/each}</span
    >
    {#if display.detail !== ""}
      <span class="detail"
        >{#each detailPieces as piece, index (index)}{#if piece.isMarked}<b>{piece.text}</b
            >{:else}{piece.text}{/if}{/each}</span
      >
    {/if}
  </span>
  {#if showsKind}
    <span class="kind">{display.kindLabel}</span>
  {/if}
  {#if display.shortcut !== null}
    <kbd class="shortcut">{display.shortcut}</kbd>
  {/if}
</button>

<style>
  .row {
    display: flex;
    align-items: center;
    gap: 12px;
    width: 100%;
    min-height: 48px;
    padding: 6px 12px 6px 10px;
    border: none;
    border-radius: 10px;
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: start;
    cursor: default;
    user-select: none;
  }

  .row.selected {
    background: var(--selected-surface);
  }

  .text {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .title,
  .detail {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* Regular, with what was typed in bold, as the browser's address bar shows its suggestions */
  .title {
    font-size: 14px;
    font-weight: 400;
  }

  .title b {
    font-weight: 700;
  }

  .detail {
    color: var(--text-muted);
    font-size: 12px;
  }

  .detail b {
    color: var(--text);
    font-weight: 600;
  }

  .kind {
    flex: none;
    color: var(--text-muted);
    font-size: 11.5px;
    font-weight: 500;
  }

  .row.selected .kind {
    color: var(--text);
  }

  .shortcut {
    flex: none;
    padding: 1px 6px;
    border: 0.5px solid var(--divider);
    border-radius: 5px;
    color: var(--text-muted);
    font: inherit;
    font-size: 11.5px;
    letter-spacing: 0.04em;
  }

  .row.selected .shortcut {
    color: var(--text);
  }
</style>
