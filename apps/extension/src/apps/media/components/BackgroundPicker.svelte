<script lang="ts" module>
  export type BackgroundTab = "Gradient" | "Color" | "Image"

  export interface ShownBackdrop {
    readonly id: MediaId
    readonly url: string | null
  }
</script>

<script lang="ts">
  import type { Translator } from "#modules/i18n"
  import {
    COLOR_BACKGROUNDS,
    GRADIENT_BACKGROUNDS,
    type MediaBackground,
    type MediaId,
    PHOTO_CREDITS_URL,
    PhotoName,
    PHOTOS,
    WallpaperName,
  } from "#modules/media"
  import type { PhotoUrls } from "../logic/photo-urls"
  import { cssBackgroundOf } from "../logic/preview"
  import MediaGlyph from "./MediaGlyph.svelte"

  let {
    background,
    backdrops,
    photos,
    translator,
    onchange,
    onupload,
    onremovebackdrop,
  }: {
    background: MediaBackground
    backdrops: ReadonlyArray<ShownBackdrop>
    photos: PhotoUrls
    translator: Translator
    onchange: (background: MediaBackground) => void
    onupload: (file: File) => void
    onremovebackdrop: (id: MediaId) => void
  } = $props()

  const t = $derived(translator.t)
  const TABS: ReadonlyArray<BackgroundTab> = ["Gradient", "Color", "Image"]
  const tabOf = (shown: MediaBackground): BackgroundTab => {
    switch (shown._tag) {
      case "None":
      case "Color":
        return "Color"
      case "Gradient":
      case "Wallpaper":
        return "Gradient"
      case "Photo":
      case "Image":
        return "Image"
    }
  }
  // Not kept in step with the background: a tab switched to only to look stays shown
  // svelte-ignore state_referenced_locally
  let tab = $state<BackgroundTab>(tabOf(background))
  const id = $props.id()

  const isChosen = (candidate: MediaBackground) =>
    JSON.stringify(candidate) === JSON.stringify(background)

  const backdropUrlOf = (backdropId: MediaId) =>
    backdrops.find((backdrop) => backdrop.id === backdropId)?.url ?? null
  const paintOf = (candidate: MediaBackground) =>
    cssBackgroundOf(
      candidate,
      { width: 1, height: 1 },
      { backdropOf: backdropUrlOf, photoOf: (name) => photos.urlOf(name, "Small") },
    )

  // Not loaded until the tab is shown: they come from Katip's site, asked for only when looked at
  $effect(() => {
    if (tab === "Image") for (const name of PhotoName.literals) photos.load(name, "Small")
  })

  const wallpapers = WallpaperName.literals.map((name): MediaBackground => ({
    _tag: "Wallpaper",
    name,
  }))
  const colors = COLOR_BACKGROUNDS.map((color): MediaBackground => ({ _tag: "Color", color }))
  const photoChoices = PhotoName.literals.map((name) => ({
    background: { _tag: "Photo", name } satisfies MediaBackground,
    name,
  }))
</script>

{#snippet swatch(candidate: MediaBackground, label: string)}
  {@const paint = paintOf(candidate)}
  <button
    class="swatch"
    type="button"
    role="radio"
    aria-checked={isChosen(candidate)}
    aria-label={label}
    title={label}
    onclick={() => onchange(candidate)}
  >
    <span class="paint" class:see-through={paint === null} style:background={paint ?? undefined}
    ></span>
  </button>
{/snippet}

<div class="picker">
  <div class="tabs" role="tablist" aria-label={t("media.edit.background")}>
    {#each TABS as each (each)}
      <button
        id="{id}-{each}"
        class="tab"
        type="button"
        role="tab"
        aria-selected={tab === each}
        aria-controls="{id}-panel"
        onclick={() => (tab = each)}>{t(`media.background.tab.${each}`)}</button
      >
    {/each}
  </div>

  <div id="{id}-panel" class="panel" role="tabpanel" aria-labelledby="{id}-{tab}">
    <div class="swatches" role="radiogroup" aria-label={t(`media.background.tab.${tab}`)}>
      {#if tab === "Gradient"}
        {#each GRADIENT_BACKGROUNDS as gradient, index (index)}
          {@render swatch(gradient, t("media.background.gradient", { number: index + 1 }))}
        {/each}
        {#each wallpapers as wallpaper, index (index)}
          {@render swatch(
            wallpaper,
            wallpaper._tag === "Wallpaper" ? t(`media.wallpaper.${wallpaper.name}`) : "",
          )}
        {/each}
      {:else if tab === "Color"}
        {@render swatch({ _tag: "None" }, t("media.background.none"))}
        {#each colors as color, index (index)}
          {@render swatch(color, color._tag === "Color" ? color.color : "")}
        {/each}
      {:else}
        {#each photoChoices as photo (photo.name)}
          {@render swatch(
            photo.background,
            t("media.background.photo", {
              title: t(`media.photo.${photo.name}`),
              author: PHOTOS[photo.name].author,
            }),
          )}
        {/each}
        {#each backdrops as backdrop, index (backdrop.id)}
          {@render swatch(
            { _tag: "Image", backdropId: backdrop.id },
            t("media.background.uploaded", { number: backdrops.length - index }),
          )}
        {/each}
      {/if}
    </div>

    {#if tab === "Gradient" && background._tag === "Gradient"}
      {@const gradient = background}
      <label class="field">
        <span>{t("media.background.angle")}</span>
        <input
          type="range"
          min="0"
          max="345"
          step="15"
          value={gradient.angle}
          oninput={(event) => onchange({ ...gradient, angle: Number(event.currentTarget.value) })}
        />
        <span class="value">{gradient.angle}°</span>
      </label>
    {:else if tab === "Color"}
      <label class="field">
        <span>{t("media.background.custom")}</span>
        <input
          class="color"
          type="color"
          value={background._tag === "Color" ? background.color : "#ffffff"}
          oninput={(event) => onchange({ _tag: "Color", color: event.currentTarget.value })}
        />
      </label>
    {:else if tab === "Image"}
      {#if photos.hasFailed()}
        <p class="note" role="status">{t("media.background.photosUnavailable")}</p>
      {/if}
      <div class="image-actions">
        <label class="push upload">
          <MediaGlyph name="upload" />
          {t("media.background.upload")}
          <input
            class="file"
            type="file"
            accept="image/*"
            onchange={(event) => {
              const [file] = event.currentTarget.files ?? []
              if (file !== undefined) onupload(file)
              event.currentTarget.value = ""
            }}
          />
        </label>
        {#if background._tag === "Image"}
          {@const chosen = background.backdropId}
          <button class="push danger" type="button" onclick={() => onremovebackdrop(chosen)}>
            <MediaGlyph name="trash" />
            {t("media.background.removeImage")}
          </button>
        {/if}
      </div>
      <a class="credits" href={PHOTO_CREDITS_URL} target="_blank" rel="noreferrer"
        >{t("media.background.photoCredits")}</a
      >
    {/if}
  </div>
</div>

<style>
  .picker {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .tabs {
    display: flex;
    gap: 2px;
    padding: 2px;
    border: 0.5px solid var(--control-edge);
    border-radius: 9px;
    background: var(--surface-hover);
  }

  .tab {
    flex: 1 1 0;
    min-width: 0;
    height: 24px;
    padding: 0 4px;
    overflow: hidden;
    border: none;
    border-radius: 7px;
    background: none;
    color: var(--text-muted);
    font-size: 11px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .tab:hover {
    color: var(--text);
  }

  .tab[aria-selected="true"] {
    background: var(--control-face);
    box-shadow: var(--shadow-active);
    color: var(--text);
  }

  .panel {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .swatches {
    display: grid;
    grid-template-columns: repeat(5, 1fr);
    gap: 6px;
  }

  .swatch {
    display: block;
    aspect-ratio: 1;
    padding: 2px;
    border: 1.5px solid transparent;
    border-radius: 10px;
    background: none;
    container-type: inline-size;
  }

  .swatch[aria-checked="true"] {
    border-color: var(--text);
  }

  .paint {
    display: block;
    width: 100%;
    height: 100%;
    border-radius: 7px;
    box-shadow: inset 0 0 0 0.5px var(--control-edge);
  }

  .see-through {
    background: repeating-conic-gradient(var(--divider) 0 25%, transparent 0 50%) 50% / 8px 8px;
  }

  .field {
    display: grid;
    grid-template-columns: auto 1fr auto;
    align-items: center;
    gap: 10px;
    color: var(--text-muted);
    font-size: 12px;
  }

  .field input[type="range"] {
    width: 100%;
    accent-color: var(--text);
  }

  .value {
    min-width: 3ch;
    font-variant-numeric: tabular-nums;
    text-align: end;
  }

  .color {
    grid-column: 3;
    width: 32px;
    height: 24px;
    padding: 0;
    border: 0.5px solid var(--control-edge);
    border-radius: 6px;
    background: none;
  }

  .note {
    margin: 0;
    color: var(--text-muted);
    font-size: 12px;
    font-weight: 400;
    line-height: 1.5;
  }

  .credits {
    align-self: flex-start;
    color: var(--text-muted);
    font-size: 12px;
  }

  .credits:hover {
    color: var(--text);
  }

  .image-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .push {
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 28px;
    padding: 0 12px;
    border: 0.5px solid var(--control-edge);
    border-radius: 8px;
    background: var(--control-face);
    box-shadow: var(--control-depth);
    white-space: nowrap;
  }

  .push:active {
    opacity: 0.7;
  }

  .upload:focus-within {
    outline: 2px solid var(--focus-ring);
    outline-offset: 1px;
  }

  .file {
    position: absolute;
    width: 1px;
    height: 1px;
    opacity: 0;
  }

  .danger {
    color: var(--danger);
  }
</style>
