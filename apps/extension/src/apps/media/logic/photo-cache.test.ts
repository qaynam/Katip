import { describe, expect, it, vi } from "vitest"
import { cachedPhotos } from "./photo-cache"

const URL = "https://katip.qaynam.dev/wallpapers/waves-small.webp"

const fakeCacheStorage = () => {
  const kept = new Map<string, Response>()
  const cache = {
    match: (url: string) => Promise.resolve(kept.get(url)?.clone()),
    put: (url: string, response: Response) => {
      kept.set(url, response)
      return Promise.resolve()
    },
  }
  return { kept, storage: { open: () => Promise.resolve(cache) } as unknown as CacheStorage }
}

const photoResponse = () => new Response("photo", { headers: { "Content-Type": "image/webp" } })

describe("cachedPhotos", () => {
  it("loads a photo once, and from then on reads the one kept", async () => {
    const { storage } = fakeCacheStorage()
    const fetchFile = vi.fn(() => Promise.resolve(photoResponse()))
    const photos = cachedPhotos(storage, fetchFile)

    const files = [await photos.fileOf(URL), await photos.fileOf(URL)]

    expect([
      await Promise.all(files.map((file) => file.text())),
      fetchFile.mock.calls.length,
    ]).toStrictEqual([["photo", "photo"], 1])
  })

  it("sends no cookies or referrer along", async () => {
    const fetchFile = vi.fn(() => Promise.resolve(photoResponse()))

    await cachedPhotos(fakeCacheStorage().storage, fetchFile).fileOf(URL)

    expect(fetchFile.mock.calls[0]).toStrictEqual([
      URL,
      { credentials: "omit", referrerPolicy: "no-referrer" },
    ])
  })

  it("fails without keeping anything when the site doesn't send the photo", async () => {
    const { kept, storage } = fakeCacheStorage()
    const photos = cachedPhotos(storage, () =>
      Promise.resolve(new Response("gone", { status: 404 })),
    )

    await expect(photos.fileOf(URL)).rejects.toThrow("404")
    expect(kept.size).toBe(0)
  })
})
