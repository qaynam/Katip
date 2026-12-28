import { Context, Effect, Layer, Option, Queue, Stream } from "effect"
import { BrowserApiError } from "#platform/browser"

export interface StoredMedia {
  readonly id: string
  readonly details: unknown
  readonly file: Blob
}

const DATABASE = "katip-media"
const STORE = "media"
const CHANNEL = "katip/media"

const failure = (api: string) => (cause: unknown) => new BrowserApiError({ api, cause })

const requested = <A>(request: () => IDBRequest<A>) =>
  new Promise<A>((resolve, reject) => {
    const sent = request()
    sent.onsuccess = () => resolve(sent.result)
    sent.onerror = () => reject(sent.error ?? new Error("the request failed"))
  })

const openDatabase = () =>
  new Promise<IDBDatabase>((resolve, reject) => {
    const opening = indexedDB.open(DATABASE, 1)
    opening.onupgradeneeded = () => opening.result.createObjectStore(STORE, { keyPath: "id" })
    opening.onsuccess = () => resolve(opening.result)
    opening.onerror = () => reject(opening.error ?? new Error("the database didn't open"))
  })

export class MediaStore extends Context.Service<
  MediaStore,
  {
    readonly all: Effect.Effect<ReadonlyArray<StoredMedia>, BrowserApiError>
    get(id: string): Effect.Effect<Option.Option<StoredMedia>, BrowserApiError>
    put(media: StoredMedia): Effect.Effect<void, BrowserApiError>
    remove(id: string): Effect.Effect<void, BrowserApiError>
    readonly changes: Stream.Stream<void>
  }
>()("katip/platform/media-store/MediaStore") {
  // Not in chrome.storage, which holds text alone and is slow for files megabytes long. With the
  // unlimitedStorage permission, the browser keeps it however large it grows
  static readonly layer = Layer.effect(
    MediaStore,
    Effect.gen(function* () {
      const database = yield* Effect.cached(
        Effect.tryPromise({ try: openDatabase, catch: failure("indexedDB.open") }),
      )
      const inStore = <A>(
        api: string,
        mode: IDBTransactionMode,
        run: (store: IDBObjectStore) => IDBRequest<A>,
      ) =>
        Effect.flatMap(database, (opened) =>
          Effect.tryPromise({
            try: () => requested(() => run(opened.transaction(STORE, mode).objectStore(STORE))),
            catch: failure(api),
          }),
        )
      const announce = Effect.sync(() => {
        const channel = new BroadcastChannel(CHANNEL)
        channel.postMessage("changed")
        channel.close()
      })
      return MediaStore.of({
        all: Effect.map(
          inStore("IDBObjectStore.getAll", "readonly", (store) => store.getAll()),
          (records) => records as ReadonlyArray<StoredMedia>,
        ),
        get: (id) =>
          Effect.map(
            inStore("IDBObjectStore.get", "readonly", (store) => store.get(id)),
            (record) => Option.fromUndefinedOr(record as StoredMedia | undefined),
          ),
        put: (media) =>
          Effect.andThen(
            inStore("IDBObjectStore.put", "readwrite", (store) => store.put(media)),
            announce,
          ),
        remove: (id) =>
          Effect.andThen(
            inStore("IDBObjectStore.delete", "readwrite", (store) => store.delete(id)),
            announce,
          ),
        changes: Stream.callback<undefined>((queue) =>
          Effect.acquireRelease(
            Effect.sync(() => {
              const channel = new BroadcastChannel(CHANNEL)
              channel.onmessage = () => Queue.offerUnsafe(queue, undefined)
              return channel
            }),
            (channel) => Effect.sync(() => channel.close()),
          ),
        ),
      })
    }),
  )
}
