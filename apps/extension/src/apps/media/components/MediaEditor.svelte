<script lang="ts">
  import type { Translator } from "#modules/i18n"
  import {
    frameChangeOf,
    FrameScheme,
    MediaAmount,
    type MediaEdit,
    MediaFrame,
    type MediaId,
    type MediaItem,
    mediaLayoutOf,
    MediaScale,
    spotLinkOf,
  } from "#modules/media"
  import PushButton from "../../options/PushButton.svelte"
  import BackgroundPicker, { type ShownBackdrop } from "./BackgroundPicker.svelte"
  import { detailRowsOf } from "../logic/details"
  import Switch from "../../options/Switch.svelte"
  import ChoiceGroup from "./ChoiceGroup.svelte"
  import ConfirmDialog from "./ConfirmDialog.svelte"
  import DetailsCard from "./DetailsCard.svelte"
  import LinkList from "./LinkList.svelte"
  import { linkGroupsOf } from "../logic/page-links"
  import type { PhotoUrls } from "../logic/photo-urls"
  import type { BackgroundUrls } from "../logic/preview"
  import MediaGlyph from "./MediaGlyph.svelte"
  import MediaPreview from "./MediaPreview.svelte"

  let {
    item,
    pictureUrl,
    backdrops,
    photos,
    translator,
    onedit,
    oncopy,
    ondownload,
    ondelete,
    onupload,
    onremovebackdrop,
  }: {
    item: MediaItem
    pictureUrl: string | null
    backdrops: ReadonlyArray<ShownBackdrop>
    photos: PhotoUrls
    translator: Translator
    onedit: (change: Partial<MediaEdit>) => void
    oncopy: () => void
    ondownload: () => void
    ondelete: () => void
    onupload: (file: File) => void
    onremovebackdrop: (id: MediaId) => void
  } = $props()

  const t = $derived(translator.t)
  const layout = $derived(mediaLayoutOf(item, item.edit))
  let isConfirmingDelete = $state(false)
  const ids = $props.id()
  const hasPaintedBackground = $derived(
    ["Wallpaper", "Gradient", "Photo", "Image"].includes(item.edit.background._tag),
  )

  const amounts = $derived(
    MediaAmount.literals.map((value) => ({ value, label: t(`media.amount.${value}`) })),
  )
  const frames = $derived(
    MediaFrame.literals.map((value) => ({ value, label: t(`media.frame.${value}`) })),
  )
  const schemes = $derived(
    FrameScheme.literals.map((value) => ({ value, label: t(`media.frameScheme.${value}`) })),
  )
  const sizes = MediaScale.literals.map((value) => ({ value, label: `${value * 100}%` }))
  const takenAt = $derived(
    new Intl.DateTimeFormat(translator.languageTag, {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(item.createdAt),
  )
  const spotLink = $derived(spotLinkOf(item.pageUrl, item.context?.topText ?? null))
  const linkGroups = $derived(linkGroupsOf(item.pageUrl, item.context?.links ?? []))
  const backgroundUrls: BackgroundUrls = {
    backdropOf: (id: MediaId) => backdrops.find((backdrop) => backdrop.id === id)?.url ?? null,
    photoOf: (name) => photos.urlOf(name, "Full") ?? photos.urlOf(name, "Small"),
  }

  $effect(() => {
    const shown = item.edit.background
    if (shown._tag !== "Photo") return
    photos.load(shown.name, "Small")
    photos.load(shown.name, "Full")
  })
</script>

<article class="editor" aria-label={item.title}>
  <header class="editor-header">
    <div class="heading">
      <h2>{item.title === "" ? item.pageUrl : item.title}</h2>
      <p class="meta">
        {takenAt} · {t("media.size", { width: layout.width, height: layout.height })}
        {#if item.pageUrl !== ""}
          · <a class="link" href={spotLink ?? item.pageUrl} target="_blank" rel="noreferrer"
            >{t(spotLink === null ? "media.openPage" : "media.openSpot")}</a
          >
        {/if}
      </p>
    </div>
    <div class="actions">
      <PushButton onclick={oncopy}><MediaGlyph name="copy" />{t("media.copy")}</PushButton>
      <PushButton onclick={ondownload}
        ><MediaGlyph name="download" />{t("media.download")}</PushButton
      >
      <span class="danger">
        <PushButton onclick={() => (isConfirmingDelete = true)}
          ><MediaGlyph name="trash" />{t("media.delete")}</PushButton
        >
      </span>
    </div>
  </header>

  {#if isConfirmingDelete}
    <ConfirmDialog
      title={t("media.deleteTitle")}
      message={t("media.deleteMessage")}
      cancelLabel={t("media.cancel")}
      confirmLabel={t("media.delete")}
      onsettle={(confirmed) => {
        isConfirmingDelete = false
        if (confirmed) ondelete()
      }}
    />
  {/if}

  <div class="workspace">
    <div class="stage">
      <MediaPreview {layout} {pictureUrl} pageUrl={item.pageUrl} {backgroundUrls} />
    </div>

    <aside class="inspector" aria-label={t("media.inspector")}>
      <section class="section">
        <ChoiceGroup
          legend={t("media.edit.frame")}
          choices={frames}
          value={item.edit.frame}
          onchange={(value) => onedit(frameChangeOf(item.edit, value))}
        />
        {#if item.edit.frame !== "None"}
          <ChoiceGroup
            legend={t("media.edit.frameScheme")}
            choices={schemes}
            value={item.edit.frameScheme}
            onchange={(value) => onedit({ frameScheme: value })}
          />
        {/if}
      </section>

      <section class="section">
        <h3>{t("media.edit.background")}</h3>
        <BackgroundPicker
          background={item.edit.background}
          {backdrops}
          {photos}
          {translator}
          onchange={(background) => onedit({ background })}
          {onupload}
          {onremovebackdrop}
        />
        {#if hasPaintedBackground}
          <ChoiceGroup
            legend={t("media.edit.backgroundBlur")}
            choices={amounts}
            value={item.edit.backgroundBlur}
            onchange={(value) => onedit({ backgroundBlur: value })}
          />
          <label class="switch-row" for="{ids}-grayscale">
            <span>{t("media.edit.backgroundGrayscale")}</span>
            <Switch
              id="{ids}-grayscale"
              aria-describedby={undefined}
              checked={item.edit.backgroundGrayscale}
              onchange={(checked) => onedit({ backgroundGrayscale: checked })}
            />
          </label>
        {/if}
      </section>

      <section class="section">
        <ChoiceGroup
          legend={t("media.edit.padding")}
          choices={amounts}
          value={item.edit.padding}
          onchange={(value) => onedit({ padding: value })}
        />
        <ChoiceGroup
          legend={t("media.edit.roundness")}
          choices={amounts}
          value={item.edit.roundness}
          onchange={(value) => onedit({ roundness: value })}
        />
        <ChoiceGroup
          legend={t("media.edit.shadow")}
          choices={amounts}
          value={item.edit.shadow}
          onchange={(value) => onedit({ shadow: value })}
        />
      </section>

      <section class="section">
        <ChoiceGroup
          legend={t("media.edit.size")}
          choices={sizes}
          value={item.edit.scale}
          onchange={(value) => onedit({ scale: value })}
        />
      </section>

      <section class="section">
        <h3>{t("media.details.title")}</h3>
        <DetailsCard rows={detailRowsOf(item, translator)} label={t("media.details.title")} />
      </section>

      {#if item.context?.selectedText}
        <section class="section" aria-labelledby="{ids}-selected">
          <h3 id="{ids}-selected">{t("media.text.selected")}</h3>
          <p class="page-text selected">{item.context.selectedText}</p>
        </section>
      {/if}

      {#if item.context?.visibleText}
        <section class="section" aria-labelledby="{ids}-visible">
          <h3 id="{ids}-visible">{t("media.text.visible")}</h3>
          <p class="page-text">{item.context.visibleText}</p>
        </section>
      {/if}

      {#if linkGroups.internal.length + linkGroups.external.length > 0}
        <section class="section" aria-labelledby="{ids}-links">
          <h3 id="{ids}-links">{t("media.links.title")}</h3>
          <LinkList
            groups={linkGroups}
            internalLabel={t("media.links.internal")}
            externalLabel={t("media.links.external")}
          />
        </section>
      {/if}
    </aside>
  </div>
</article>

<style>
  .editor {
    display: flex;
    flex: 1 1 auto;
    flex-direction: column;
    box-sizing: border-box;
    min-height: 0;
  }

  .editor-header {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px 24px;
    padding: 24px 28px 16px;
  }

  .heading {
    min-width: 0;
    flex: 1 1 240px;
  }

  h2 {
    margin: 0;
    overflow: hidden;
    font-size: 20px;
    font-weight: 700;
    letter-spacing: -0.015em;
    line-height: 1.25;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .meta {
    margin: 4px 0 0;
    color: var(--text-muted);
    font-size: 12px;
    font-variant-numeric: tabular-nums;
  }

  .link {
    color: inherit;
    text-decoration: underline;
    text-decoration-color: var(--divider);
    text-underline-offset: 3px;
  }

  .link:hover {
    color: var(--text);
    text-decoration-color: currentColor;
  }

  .actions {
    display: flex;
    flex: none;
    gap: 8px;
  }

  .danger {
    display: contents;
  }

  .danger :global(button) {
    border-color: color-mix(in srgb, var(--danger) 35%, var(--control-edge));
    color: var(--danger);
  }

  .workspace {
    display: grid;
    flex: 1 1 auto;
    grid-template-columns: minmax(0, 1fr) 300px;
    grid-template-rows: minmax(0, 1fr);
    min-height: 0;
    border-top: 0.5px solid var(--sheet-edge);
  }

  /* Not sized by the picture it holds: the picture is fitted to the room left to it, in units of
     its size */
  .stage {
    display: grid;
    place-items: center;
    min-width: 0;
    min-height: 0;
    padding: 28px;
    container-type: size;
  }

  .inspector {
    display: flex;
    flex-direction: column;
    box-sizing: border-box;
    min-height: 0;
    overflow-y: auto;
    border-inline-start: 0.5px solid var(--sheet-edge);
  }

  .section {
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding: 16px;
    border-bottom: 0.5px solid var(--sheet-edge);
  }

  .section:last-child {
    border-bottom: none;
  }

  .switch-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    color: var(--text-muted);
    font-size: 12px;
  }

  .page-text {
    max-height: 240px;
    margin: 0;
    padding: 10px 12px;
    overflow-y: auto;
    border: 0.5px solid var(--control-edge);
    border-radius: 10px;
    background: var(--surface-hover);
    font-size: 11.5px;
    font-weight: 400;
    line-height: 1.55;
    overflow-wrap: anywhere;
    white-space: pre-line;
    user-select: text;
  }

  .page-text.selected {
    max-height: 120px;
  }

  h3 {
    margin: 0;
    color: var(--text-muted);
    font-size: 12px;
    font-weight: 600;
  }

  @media (max-width: 960px) {
    .workspace {
      grid-template-columns: minmax(0, 1fr);
      grid-template-rows: auto auto;
    }

    .stage {
      container-type: normal;
    }

    .inspector {
      overflow-y: visible;
      border-inline-start: none;
      border-top: 0.5px solid var(--sheet-edge);
    }
  }
</style>
