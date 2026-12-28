import { Effect, Layer, ManagedRuntime, Option } from "effect"
import { mount } from "svelte"
import { fetchCatalog, resolveLocale, translatorOf } from "#modules/i18n"
import { MediaLibrary } from "#modules/media"
import { defaultSettings, SettingsRepository } from "#modules/settings"
import { Storage } from "#platform/browser"
import { MediaStore } from "#platform/media-store"
import { mediaIdOfHash } from "#protocol"
import App from "./App.svelte"
import { cachedPhotos } from "./logic/photo-cache"
import { exportPicture } from "./logic/picture-export"
import { historyNavigation } from "./media-navigation"
import { mediaShelfOf } from "./media-shelf"

const runtime = ManagedRuntime.make(
  Layer.mergeAll(
    MediaLibrary.layer.pipe(Layer.provide(MediaStore.layer)),
    SettingsRepository.layer.pipe(Layer.provide(Storage.layer)),
  ),
)

const { locale } = await runtime.runPromise(
  SettingsRepository.use((settings) => settings.get).pipe(
    Effect.orElseSucceed(() => defaultSettings),
  ),
)
const shown = resolveLocale(locale, navigator.languages)
const translator = translatorOf(shown, await fetchCatalog(shown))

mount(App, {
  target: document.body,
  props: {
    shelf: mediaShelfOf(runtime),
    photos: cachedPhotos(caches, (url, init) => fetch(url, init)),
    translator,
    initialId: Option.getOrNull(mediaIdOfHash(location.hash)),
    exportPicture,
    sizeOf: async (file) => {
      const bitmap = await createImageBitmap(file)
      const size = { width: bitmap.width, height: bitmap.height }
      bitmap.close()
      return size
    },
    download: (file, fileName) => {
      const link = document.createElement("a")
      link.href = URL.createObjectURL(file)
      link.download = fileName
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 1_000)
    },
    copy: (file) => navigator.clipboard.write([new ClipboardItem({ [file.type]: file })]),
    navigation: historyNavigation(),
    faviconUrlOf: (pageUrl) => {
      const url = new URL(chrome.runtime.getURL("/_favicon/"))
      url.searchParams.set("pageUrl", pageUrl)
      url.searchParams.set("size", "32")
      return url.href
    },
    urlOf: (file) => URL.createObjectURL(file),
    releaseUrl: (url) => URL.revokeObjectURL(url),
  },
})
