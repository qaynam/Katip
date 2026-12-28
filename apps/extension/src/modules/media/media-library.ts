import { Array, Clock, Context, Effect, Layer, Option, Order, Schema, Stream } from "effect"
import type { BrowserApiError } from "#platform/browser"
import { MediaStore } from "#platform/media-store"
import {
  type Backdrop,
  Backdrop as BackdropSchema,
  backdropOf,
  type MediaEdit,
  MediaId,
  MediaItem,
  mediaItemOf,
  type ScreenshotContext,
  uneditedMedia,
} from "./media-item"

export interface MediaDraft {
  readonly kind: MediaItem["kind"]
  readonly title: string
  readonly pageUrl: string
  readonly context: ScreenshotContext | null
  readonly width: number
  readonly height: number
  readonly file: Blob
}

const encodeItem = Schema.encodeSync(MediaItem)
const encodeBackdrop = Schema.encodeSync(BackdropSchema)

const newestFirst = Order.mapInput(
  Order.flip(Order.Number),
  (kept: { readonly createdAt: number }) => kept.createdAt,
)

export class MediaLibrary extends Context.Service<
  MediaLibrary,
  {
    readonly list: Effect.Effect<ReadonlyArray<MediaItem>, BrowserApiError>
    readonly backdrops: Effect.Effect<ReadonlyArray<Backdrop>, BrowserApiError>
    fileOf(id: MediaId): Effect.Effect<Option.Option<Blob>, BrowserApiError>
    add(draft: MediaDraft): Effect.Effect<MediaItem, BrowserApiError>
    addBackdrop(
      file: Blob,
      size: { readonly width: number; readonly height: number },
    ): Effect.Effect<Backdrop, BrowserApiError>
    edit(id: MediaId, edit: MediaEdit): Effect.Effect<void, BrowserApiError>
    /** Marks the pieces as seen on the Media page, leaving those already seen as they are. */
    markViewed(ids: ReadonlyArray<MediaId>): Effect.Effect<void, BrowserApiError>
    remove(id: MediaId): Effect.Effect<void, BrowserApiError>
    readonly changes: Stream.Stream<void>
  }
>()("katip/modules/media/MediaLibrary") {
  static readonly layer = Layer.effect(
    MediaLibrary,
    Effect.gen(function* () {
      const store = yield* MediaStore
      const readAll = <A extends { readonly createdAt: number }>(
        read: (details: unknown) => Option.Option<A>,
      ) =>
        Effect.map(store.all, (records) =>
          Array.sort(Array.getSomes(records.map((record) => read(record.details))), newestFirst),
        )
      return MediaLibrary.of({
        list: readAll(mediaItemOf),
        backdrops: readAll(backdropOf),
        fileOf: (id) =>
          Effect.map(
            store.get(id),
            Option.map((record) => record.file),
          ),
        add: Effect.fnUntraced(function* (draft: MediaDraft) {
          const { file, ...details } = draft
          const item: MediaItem = {
            ...details,
            id: MediaId.make(crypto.randomUUID()),
            createdAt: yield* Clock.currentTimeMillis,
            edit: uneditedMedia,
            viewed: false,
          }
          yield* store.put({ id: item.id, details: encodeItem(item), file })
          return item
        }),
        addBackdrop: Effect.fnUntraced(function* (
          file: Blob,
          size: { readonly width: number; readonly height: number },
        ) {
          const backdrop: Backdrop = {
            id: MediaId.make(crypto.randomUUID()),
            kind: "Backdrop",
            createdAt: yield* Clock.currentTimeMillis,
            ...size,
          }
          yield* store.put({ id: backdrop.id, details: encodeBackdrop(backdrop), file })
          return backdrop
        }),
        edit: Effect.fnUntraced(function* (id: MediaId, edit: MediaEdit) {
          const record = yield* store.get(id)
          if (Option.isNone(record)) return
          const item = mediaItemOf(record.value.details)
          if (Option.isNone(item)) return
          yield* store.put({ ...record.value, details: encodeItem({ ...item.value, edit }) })
        }),
        markViewed: (ids) =>
          Effect.forEach(
            ids,
            Effect.fnUntraced(function* (id: MediaId) {
              const record = yield* store.get(id)
              if (Option.isNone(record)) return
              const item = mediaItemOf(record.value.details)
              if (Option.isNone(item) || item.value.viewed) return
              yield* store.put({
                ...record.value,
                details: encodeItem({ ...item.value, viewed: true }),
              })
            }),
            { discard: true },
          ),
        remove: (id) => store.remove(id),
        changes: store.changes,
      })
    }),
  )
}
