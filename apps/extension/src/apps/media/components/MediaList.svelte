<script lang="ts">
  import type { Translator } from "#modules/i18n"
  import { addressShownOf, type MediaId, type MediaItem } from "#modules/media"

  let {
    items,
    emptyText,
    pictureUrlOf,
    faviconUrlOf,
    translator,
    onchoose,
  }: {
    items: ReadonlyArray<MediaItem>
    emptyText: string
    pictureUrlOf: (id: MediaId) => string | null
    faviconUrlOf: (pageUrl: string) => string
    translator: Translator
    onchoose: (id: MediaId) => void
  } = $props()

  const t = $derived(translator.t)
  const dayOf = $derived(
    new Intl.DateTimeFormat(translator.languageTag, { dateStyle: "medium", timeStyle: "short" }),
  )
</script>

{#if items.length === 0}
  <p class="empty" role="status">{emptyText}</p>
{:else}
  <ul class="items" aria-label={t("media.list.label")}>
    {#each items as item (item.id)}
      {@const url = pictureUrlOf(item.id)}
      {@const site = addressShownOf(item.pageUrl)}
      <li>
        <button class="item" type="button" onclick={() => onchoose(item.id)}>
          <span class="thumbnail"
            >{#if url !== null}<img src={url} alt="" loading="lazy" decoding="async" />{/if}</span
          >
          <span class="text">
            {#if site !== ""}
              <span class="site"
                ><img
                  class="favicon"
                  src={faviconUrlOf(item.pageUrl)}
                  alt=""
                  width="16"
                  height="16"
                />{site}</span
              >
            {/if}
            <span class="title">{item.title === "" ? item.pageUrl : item.title}</span>
            <span class="when">{dayOf.format(item.createdAt)}</span>
          </span>
        </button>
      </li>
    {/each}
  </ul>
{/if}

<style>
  .empty {
    margin: 0;
    padding: 48px 0;
    color: var(--text-muted);
    font-weight: 400;
    line-height: 1.5;
    text-align: center;
  }

  .items {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
    gap: 28px 20px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .item {
    display: flex;
    flex-direction: column;
    gap: 10px;
    width: 100%;
    min-width: 0;
    padding: 0;
    border: none;
    background: none;
    text-align: start;
  }

  .thumbnail {
    display: block;
    aspect-ratio: 16 / 10;
    overflow: hidden;
    border-radius: 12px;
    background: var(--surface-hover);
    box-shadow:
      inset 0 0 0 0.5px var(--control-edge),
      0 1px 2px rgb(0 0 0 / 0.06);
    transition:
      box-shadow 160ms ease,
      transform 160ms ease;
  }

  .item:hover .thumbnail {
    box-shadow:
      inset 0 0 0 0.5px var(--control-edge),
      0 8px 24px rgb(0 0 0 / 0.12);
    transform: translateY(-2px);
  }

  .item:focus-visible {
    outline: none;
  }

  .item:focus-visible .thumbnail {
    outline: 2px solid var(--focus-ring);
    outline-offset: 2px;
  }

  .thumbnail img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: top left;
  }

  .text {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
    padding: 0 2px;
  }

  .title {
    display: -webkit-box;
    overflow: hidden;
    font-size: 14px;
    line-height: 1.35;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
  }

  .site {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    overflow: hidden;
    color: var(--text-muted);
    font-size: 12px;
    font-weight: 400;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .favicon {
    flex: none;
    width: 16px;
    height: 16px;
    border-radius: 3px;
  }

  .when {
    color: var(--text-muted);
    font-size: 12px;
    font-weight: 400;
    font-variant-numeric: tabular-nums;
  }

  @media (prefers-reduced-motion: reduce) {
    .thumbnail {
      transition: none;
    }

    .item:hover .thumbnail {
      transform: none;
    }
  }
</style>
