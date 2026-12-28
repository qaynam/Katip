import type { MediaId } from "#modules/media"

export const pictureUrlsFor = async (
  kept: ReadonlyArray<{ readonly id: MediaId }>,
  current: ReadonlyMap<MediaId, string>,
  access: {
    readonly fileOf: (id: MediaId) => Promise<Blob | null>
    readonly urlOf: (file: Blob) => string
    readonly release: (url: string) => void
  },
): Promise<ReadonlyMap<MediaId, string>> => {
  const next = new Map<MediaId, string>()
  for (const item of kept) {
    const known = current.get(item.id)
    if (known !== undefined) {
      next.set(item.id, known)
      continue
    }
    const file = await access.fileOf(item.id)
    if (file !== null) next.set(item.id, access.urlOf(file))
  }
  for (const [id, url] of current) if (!next.has(id)) access.release(url)
  return next
}
