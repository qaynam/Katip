import { Effect, Layer, ManagedRuntime, Stream } from "effect"
import { MediaLibrary } from "#modules/media"
import { MediaStore } from "#platform/media-store"
import type { NewMedia } from "./new-media"

/** Counts the screenshots in the media Katip keeps, as the Media page keeps them. */
export const storedNewMedia = (): NewMedia => {
  const runtime = ManagedRuntime.make(MediaLibrary.layer.pipe(Layer.provide(MediaStore.layer)))
  const count = MediaLibrary.use((library) =>
    Effect.map(library.list, (items) => items.filter((item) => !item.viewed).length),
  )
  return {
    watch: (listener) => {
      const tell = Effect.flatMap(count, (counted) => Effect.sync(() => listener(counted))).pipe(
        Effect.catch(() => Effect.void),
      )
      return runtime.runCallback(
        Effect.andThen(
          tell,
          MediaLibrary.use((library) => library.changes.pipe(Stream.runForEach(() => tell))),
        ),
      )
    },
  }
}
