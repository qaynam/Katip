<script lang="ts">
  import "../options/theme.css"
  import { onMount } from "svelte"
  import type { Translator } from "#modules/i18n"
  import {
    type Backdrop,
    type MediaEdit,
    type MediaId,
    type MediaItem,
    mediaFileName,
    photoUrlOf,
  } from "#modules/media"
  import { appearanceOf, type ColorScheme } from "#modules/theme"
  import { SETTINGS_THEME } from "../options/categories"
  import FrameBackdrop from "../options/FrameBackdrop.svelte"
  import StatusNote, { type Note } from "../options/StatusNote.svelte"
  import { currentSystemScheme, watchSystemScheme } from "../options/system-scheme"
  import MediaEditor from "./components/MediaEditor.svelte"
  import MediaGlyph from "./components/MediaGlyph.svelte"
  import MediaList from "./components/MediaList.svelte"
  import type { ExportSources } from "./logic/picture-export"
  import { searchMedia } from "./logic/media-search"
  import type { PhotoSource } from "./logic/photo-cache"
  import { photoUrlsOf } from "./logic/photo-urls"
  import { pictureUrlsFor } from "./logic/picture-urls"
  import type { MediaNavigation } from "./media-navigation"
  import type { MediaShelf } from "./media-shelf"

  interface Props {
    shelf: MediaShelf
    photos: PhotoSource
    translator: Translator
    initialId: MediaId | null
    exportPicture: (file: Blob, edit: MediaEdit, sources: ExportSources) => Promise<Blob>
    sizeOf: (file: Blob) => Promise<{ readonly width: number; readonly height: number }>
    download: (file: Blob, fileName: string) => void
    copy: (file: Blob) => Promise<void>
    navigation: MediaNavigation
    faviconUrlOf: (pageUrl: string) => string
    urlOf: (file: Blob) => string
    releaseUrl: (url: string) => void
  }

  const {
    shelf,
    photos,
    translator,
    initialId,
    exportPicture,
    sizeOf,
    download,
    copy,
    navigation,
    faviconUrlOf,
    urlOf,
    releaseUrl,
  }: Props = $props()
  const t = $derived(translator.t)

  let items = $state.raw<ReadonlyArray<MediaItem> | null>(null)
  let backdrops = $state.raw<ReadonlyArray<Backdrop>>([])
  let hasFailed = $state(false)
  // svelte-ignore state_referenced_locally
  let chosenId = $state<MediaId | null>(initialId)
  let pictureUrls = $state.raw<ReadonlyMap<MediaId, string>>(new Map())
  let note = $state<Note | null>(null)
  const photoUrls = photoUrlsOf(
    { fileOf: (url) => photos.fileOf(url) },
    { urlOf: (file) => urlOf(file), release: (url) => releaseUrl(url) },
  )

  const chosen = $derived(items?.find((item) => item.id === chosenId) ?? null)
  let query = $state("")
  const shownItems = $derived(searchMedia(items ?? [], query))

  let systemScheme = $state<ColorScheme>(currentSystemScheme())
  $effect(() => watchSystemScheme((scheme) => (systemScheme = scheme)))
  const appearance = $derived(appearanceOf(SETTINGS_THEME, systemScheme))

  $effect(() => {
    const root = document.documentElement
    root.lang = translator.languageTag
    root.dir = translator.textDirection
    root.style.colorScheme = appearance.scheme
    root.style.background = appearance.background
  })

  // Not changed piece by piece: there are few, and a change may come from another page
  let latestLoad = 0
  const load = async () => {
    const turn = ++latestLoad
    try {
      const listed = await shelf.list()
      const keptBackdrops = await shelf.backdrops()
      const urls = await pictureUrlsFor([...listed, ...keptBackdrops], pictureUrls, {
        fileOf: (id) => shelf.fileOf(id),
        urlOf,
        release: releaseUrl,
      })
      if (turn !== latestLoad) {
        for (const [id, url] of urls) if (pictureUrls.get(id) !== url) releaseUrl(url)
        return
      }
      pictureUrls = urls
      items = listed
      backdrops = keptBackdrops
      hasFailed = false
      if (chosenId !== null && !listed.some((item) => item.id === chosenId)) showAll()
    } catch {
      hasFailed = true
    }
  }

  onMount(() => {
    void load()
    const stop = shelf.onChange(() => void load())
    const stopWatching = navigation.watch((id) => (chosenId = id))
    return () => {
      stop()
      stopWatching()
      for (const url of pictureUrls.values()) releaseUrl(url)
      photoUrls.release()
    }
  })

  // Not left to be told of as new once it has been seen, among all the media or on its own
  $effect(() => {
    if (items === null || hasFailed) return
    const seen = chosen === null ? items : [chosen]
    const unviewed = seen.filter((item) => !item.viewed).map((item) => item.id)
    if (unviewed.length > 0) void shelf.markViewed(unviewed).catch(() => {})
  })

  const open = (id: MediaId) => {
    chosenId = id
    navigation.open(id)
  }

  const showAll = () => {
    chosenId = null
    navigation.showAll()
  }

  const edit = (item: MediaItem, change: Partial<MediaEdit>) => {
    const next = { ...item.edit, ...change }
    // Not waited for: shown as chosen at once, before it's kept
    items = (items ?? []).map((each) => (each.id === item.id ? { ...each, edit: next } : each))
    // Not letting a reading begun before the edit finish: it would show the piece as it was
    latestLoad++
    void shelf.edit(item.id, next).then(load, () => {
      note = { text: t("media.unreadable"), tone: "Alert" }
    })
  }

  const edited = async (item: MediaItem) => {
    const file = await shelf.fileOf(item.id)
    if (file === null) throw new Error("the picture is gone")
    return exportPicture(file, item.edit, {
      pageUrl: item.pageUrl,
      backdropOf: (id) => shelf.fileOf(id),
      photoOf: (name) => photos.fileOf(photoUrlOf(name, "Full")),
    })
  }

  const upload = async (item: MediaItem, file: File) => {
    try {
      const backdrop = await shelf.addBackdrop(file, await sizeOf(file))
      edit(item, { background: { _tag: "Image", backdropId: backdrop.id } })
    } catch {
      note = { text: t("media.notAPicture"), tone: "Alert" }
    }
  }

  // Not left laid on a picture it no longer is: that screenshot goes back to no background
  const removeBackdrop = async (item: MediaItem, id: MediaId) => {
    if (item.edit.background._tag === "Image" && item.edit.background.backdropId === id) {
      edit(item, { background: { _tag: "None" } })
    }
    await shelf.remove(id)
    await load()
  }

  const copyChosen = async (item: MediaItem) => {
    try {
      await copy(await edited(item))
      note = { text: t("media.copied"), tone: "Done" }
    } catch {
      note = { text: t("media.copyFailed"), tone: "Alert" }
    }
  }

  const downloadChosen = async (item: MediaItem) => {
    try {
      download(await edited(item), mediaFileName(item.title, new Date(item.createdAt)))
    } catch {
      note = { text: t("media.unreadable"), tone: "Alert" }
    }
  }

  const removeChosen = async (item: MediaItem) => {
    await shelf.remove(item.id)
    showAll()
    await load()
  }
</script>

<svelte:head>
  <title>{t("media.documentTitle")}</title>
</svelte:head>

<div
  class="katip-options media"
  data-scheme={appearance.scheme}
  style:--text={appearance.text}
  style:--text-muted={appearance.mutedText}
  style:--surface-hover={appearance.hoverSurface}
  style:--surface-raised={appearance.raisedSurface}
  style:--surface-active={appearance.activeSurface}
  style:--divider={appearance.divider}
  style:--accent={appearance.accent}
>
  <FrameBackdrop {appearance} />

  <main class="sheet" class:editing={chosen !== null && !hasFailed}>
    {#if hasFailed}
      <p class="placeholder alert" role="alert">{t("media.unreadable")}</p>
    {:else if chosen !== null}
      <nav class="trail">
        <button class="back" type="button" aria-label={t("media.back")} onclick={showAll}
          ><MediaGlyph name="back" />{t("media.title")}</button
        >
      </nav>
      <MediaEditor
        item={chosen}
        pictureUrl={pictureUrls.get(chosen.id) ?? null}
        backdrops={backdrops.map((backdrop) => ({
          id: backdrop.id,
          url: pictureUrls.get(backdrop.id) ?? null,
        }))}
        photos={photoUrls}
        {translator}
        onedit={(change) => edit(chosen, change)}
        oncopy={() => void copyChosen(chosen)}
        ondownload={() => void downloadChosen(chosen)}
        ondelete={() => void removeChosen(chosen)}
        onupload={(file) => void upload(chosen, file)}
        onremovebackdrop={(id) => void removeBackdrop(chosen, id)}
      />
    {:else if items !== null}
      <div class="shelf">
        <header class="shelf-head">
          <h1>{t("media.title")}</h1>
          {#if items.length > 0}
            <input
              class="search"
              type="search"
              autocomplete="off"
              spellcheck="false"
              aria-label={t("media.search.label")}
              placeholder={t("media.search.placeholder")}
              bind:value={query}
            />
          {/if}
        </header>
        <MediaList
          items={shownItems}
          emptyText={t(items.length === 0 ? "media.empty" : "media.search.none")}
          pictureUrlOf={(id) => pictureUrls.get(id) ?? null}
          {faviconUrlOf}
          {translator}
          onchoose={open}
        />
      </div>
    {/if}
  </main>
  <div class="status-slot"><StatusNote {note} /></div>
</div>

<style>
  /* Not left to let the sheet's margin out through its top: the page would be taller than the window */
  .media {
    display: flow-root;
    isolation: isolate;
    min-height: 100vh;
  }

  .sheet {
    box-sizing: border-box;
    min-width: 0;
    min-height: calc(100vh - 16px);
    margin: 8px;
    border-radius: 12px;
    background: var(--sheet);
    box-shadow:
      0 0 0 0.5px var(--sheet-edge),
      var(--sheet-shadow);
  }

  .sheet.editing {
    display: flex;
    flex-direction: column;
  }

  /* Not scrolled as a whole while editing: the picture would leave the screen while the
     adjustments beside it are scrolled through */
  @media (min-width: 961px) {
    .sheet.editing {
      height: calc(100vh - 16px);
      min-height: 0;
      overflow: hidden;
    }
  }

  .shelf {
    max-width: 1440px;
    margin: 0 auto;
    padding: 28px 32px 48px;
  }

  .shelf-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px 24px;
    margin-bottom: 24px;
  }

  h1 {
    margin: 0;
    font-size: 22px;
    font-weight: 600;
    letter-spacing: -0.01em;
  }

  .search {
    box-sizing: border-box;
    width: min(100%, 320px);
    height: 32px;
    padding: 0 12px;
    border: 0.5px solid var(--control-edge);
    border-radius: 8px;
    background: var(--control-face);
    box-shadow: var(--control-depth);
    font-weight: 400;
  }

  .trail {
    flex: none;
    padding: 12px 16px 0;
  }

  .back {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    height: 28px;
    padding: 0 10px 0 6px;
    border: none;
    border-radius: 8px;
    background: none;
    color: var(--text-muted);
  }

  .back:hover {
    background: var(--surface-hover);
    color: var(--text);
  }

  .status-slot {
    position: fixed;
    bottom: 20px;
    inset-inline-start: 20px;
  }

  .placeholder {
    display: grid;
    place-items: center;
    box-sizing: border-box;
    min-height: inherit;
    margin: 0;
    padding: 32px;
    color: var(--text-muted);
  }

  .alert {
    color: var(--danger);
  }

  @media (max-width: 720px) {
    .shelf {
      padding: 20px 16px 32px;
    }
  }
</style>
