export interface PhotoSource {
  readonly fileOf: (url: string) => Promise<Blob>
}

const PHOTO_CACHE = "katip-photos"

// Not left to the browser's own cache, which may drop a photo whenever it likes: a screenshot laid
// on one would lose its background while offline
export const cachedPhotos = (
  cacheStorage: CacheStorage,
  fetchFile: (url: string, init: RequestInit) => Promise<Response>,
): PhotoSource => ({
  fileOf: async (url) => {
    const cache = await cacheStorage.open(PHOTO_CACHE)
    const kept = await cache.match(url)
    if (kept !== undefined) return kept.blob()
    const response = await fetchFile(url, { credentials: "omit", referrerPolicy: "no-referrer" })
    if (!response.ok) throw new Error(`the photo couldn't be loaded (${response.status})`)
    await cache.put(url, response.clone())
    return response.blob()
  },
})
