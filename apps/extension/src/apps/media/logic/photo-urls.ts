import { SvelteMap, SvelteSet } from "svelte/reactivity"
import { type PhotoName, type PhotoSize, photoUrlOf } from "#modules/media"
import type { PhotoSource } from "./photo-cache"

export interface PhotoUrls {
  readonly urlOf: (name: PhotoName, size: PhotoSize) => string | null
  readonly load: (name: PhotoName, size: PhotoSize) => void
  readonly hasFailed: () => boolean
  readonly release: () => void
}

export const photoUrlsOf = (
  source: PhotoSource,
  access: { readonly urlOf: (file: Blob) => string; readonly release: (url: string) => void },
): PhotoUrls => {
  const shown = new SvelteMap<string, string>()
  const failed = new SvelteSet<string>()
  const loading = new Set<string>()
  let isReleased = false
  return {
    urlOf: (name, size) => shown.get(photoUrlOf(name, size)) ?? null,
    load: (name, size) => {
      const url = photoUrlOf(name, size)
      if (isReleased || shown.has(url) || loading.has(url)) return
      loading.add(url)
      failed.delete(url)
      source
        .fileOf(url)
        .then(
          (file) => {
            if (!isReleased) shown.set(url, access.urlOf(file))
          },
          () => failed.add(url),
        )
        .finally(() => loading.delete(url))
    },
    hasFailed: () => failed.size > 0,
    release: () => {
      isReleased = true
      for (const url of shown.values()) access.release(url)
      shown.clear()
    },
  }
}
