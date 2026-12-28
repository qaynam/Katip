import { type Backdrop, type MediaEdit, MediaId, type MediaItem } from "#modules/media"
import type { MediaShelf } from "../media-shelf"

export interface FakeShelf extends MediaShelf {
  readonly edits: ReadonlyArray<{ readonly id: MediaId; readonly edit: MediaEdit }>
  readonly removed: ReadonlyArray<MediaId>
  readonly viewed: ReadonlyArray<MediaId>
  keep(item: MediaItem): void
}

export const createFakeShelf = (
  items: ReadonlyArray<MediaItem>,
  options: { readonly failsToList?: boolean } = {},
): FakeShelf => {
  let kept = [...items]
  let backdrops: Array<Backdrop> = []
  const listeners = new Set<() => void>()
  const edits: Array<{ id: MediaId; edit: MediaEdit }> = []
  const removed: Array<MediaId> = []
  const viewed: Array<MediaId> = []
  const tell = () => listeners.forEach((listener) => listener())
  return {
    edits,
    removed,
    viewed,
    list: () =>
      options.failsToList === true
        ? Promise.reject(new Error("the media can't be read"))
        : Promise.resolve(kept),
    backdrops: () => Promise.resolve(backdrops),
    addBackdrop: (_, size) => {
      const backdrop: Backdrop = {
        id: MediaId.make(`backdrop-${backdrops.length + 1}`),
        kind: "Backdrop",
        createdAt: backdrops.length,
        ...size,
      }
      backdrops = [backdrop, ...backdrops]
      tell()
      return Promise.resolve(backdrop)
    },
    fileOf: (id) =>
      Promise.resolve(
        kept.some((item) => item.id === id) || backdrops.some((backdrop) => backdrop.id === id)
          ? new Blob([id], { type: "image/png" })
          : null,
      ),
    edit: (id, edit) => {
      edits.push({ id, edit })
      kept = kept.map((item) => (item.id === id ? { ...item, edit } : item))
      return Promise.resolve()
    },
    markViewed: (ids) => {
      viewed.push(...ids)
      kept = kept.map((item) => (ids.includes(item.id) ? { ...item, viewed: true } : item))
      tell()
      return Promise.resolve()
    },
    remove: (id) => {
      removed.push(id)
      kept = kept.filter((item) => item.id !== id)
      backdrops = backdrops.filter((backdrop) => backdrop.id !== id)
      tell()
      return Promise.resolve()
    },
    onChange: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    keep: (item) => {
      kept = [item, ...kept]
      tell()
    },
  }
}
