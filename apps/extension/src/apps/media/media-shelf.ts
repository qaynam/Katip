import { Effect, Option, Stream, type ManagedRuntime } from "effect"
import {
  type Backdrop,
  type MediaEdit,
  type MediaId,
  type MediaItem,
  MediaLibrary,
} from "#modules/media"

export interface MediaShelf {
  list(): Promise<ReadonlyArray<MediaItem>>
  backdrops(): Promise<ReadonlyArray<Backdrop>>
  addBackdrop(
    file: Blob,
    size: { readonly width: number; readonly height: number },
  ): Promise<Backdrop>
  fileOf(id: MediaId): Promise<Blob | null>
  edit(id: MediaId, edit: MediaEdit): Promise<void>
  markViewed(ids: ReadonlyArray<MediaId>): Promise<void>
  remove(id: MediaId): Promise<void>
  onChange(listener: () => void): () => void
}

export const mediaShelfOf = (
  runtime: ManagedRuntime.ManagedRuntime<MediaLibrary, never>,
): MediaShelf => ({
  list: () => runtime.runPromise(MediaLibrary.use((library) => library.list)),
  backdrops: () => runtime.runPromise(MediaLibrary.use((library) => library.backdrops)),
  addBackdrop: (file, size) =>
    runtime.runPromise(MediaLibrary.use((library) => library.addBackdrop(file, size))),
  fileOf: (id) =>
    runtime.runPromise(
      MediaLibrary.use((library) => Effect.map(library.fileOf(id), Option.getOrNull)),
    ),
  edit: (id, edit) => runtime.runPromise(MediaLibrary.use((library) => library.edit(id, edit))),
  markViewed: (ids) => runtime.runPromise(MediaLibrary.use((library) => library.markViewed(ids))),
  remove: (id) => runtime.runPromise(MediaLibrary.use((library) => library.remove(id))),
  onChange: (listener) => {
    const stop = runtime.runCallback(
      MediaLibrary.use((library) =>
        library.changes.pipe(Stream.runForEach(() => Effect.sync(listener))),
      ),
    )
    return () => stop()
  },
})
