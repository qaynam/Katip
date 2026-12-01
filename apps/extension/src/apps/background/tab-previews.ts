import { Context, Effect, Layer, Option, Schema, Semaphore } from "effect"
import { Storage, TabId } from "#platform/browser"

/** The most pictures kept at once. Past it, the oldest go first. */
export const MAX_TAB_PREVIEWS = 100

const previewKey = (tabId: TabId) => `tabPreview/${tabId}`
// The tabs pictured, the oldest first. Kept apart from the pictures, so finding the oldest doesn't
// read every picture
const ORDER_KEY = "tabPreviewOrder"
const PreviewOrder = Schema.Array(TabId)

const encodeOrder = Schema.encodeSync(PreviewOrder)

export class TabPreviews extends Context.Service<
  TabPreviews,
  {
    /** Keeps `image` as the picture of `tabId`'s page, in place of any earlier one. */
    save(tabId: TabId, image: string): Effect.Effect<void>
    /** The pictures kept of `tabIds`, for those that have one. */
    previewsOf(tabIds: ReadonlyArray<TabId>): Effect.Effect<ReadonlyMap<TabId, string>>
    /** Drops the picture of a tab, as once it has closed. */
    forget(tabId: TabId): Effect.Effect<void>
  }
>()("katip/background/TabPreviews") {
  /**
   * Keeps the pictures in the session storage, which the browser empties as it quits: the tabs
   * reopened then have new IDs, so the pictures would no longer belong to any of them.
   */
  static readonly layer = Layer.effect(
    TabPreviews,
    Effect.gen(function* () {
      const session = (yield* Storage).session
      // Saves and drops each read the order and write it back, and one in between would be lost
      const lock = yield* Semaphore.make(1)

      const readOrder = session
        .getDecoded(ORDER_KEY, PreviewOrder)
        .pipe(Effect.map(Option.getOrElse((): ReadonlyArray<TabId> => [])))

      const save = (tabId: TabId, image: string) =>
        Effect.gen(function* () {
          const order = [...(yield* readOrder).filter((id) => id !== tabId), tabId]
          const dropped = order.slice(0, Math.max(0, order.length - MAX_TAB_PREVIEWS))
          yield* Effect.forEach(dropped, (id) => session.remove(previewKey(id)), { discard: true })
          yield* session.set(previewKey(tabId), image)
          yield* session.set(ORDER_KEY, encodeOrder(order.slice(dropped.length)))
        }).pipe(
          Semaphore.withPermits(lock, 1),
          Effect.catchCause((cause) => Effect.logWarning("Couldn't keep a tab's picture", cause)),
        )

      const forget = (tabId: TabId) =>
        Effect.gen(function* () {
          const order = yield* readOrder
          if (!order.includes(tabId)) return
          yield* session.remove(previewKey(tabId))
          yield* session.set(ORDER_KEY, encodeOrder(order.filter((id) => id !== tabId)))
        }).pipe(
          Semaphore.withPermits(lock, 1),
          Effect.catchCause((cause) => Effect.logWarning("Couldn't drop a tab's picture", cause)),
        )

      const previewsOf = (tabIds: ReadonlyArray<TabId>) =>
        Effect.gen(function* () {
          const pictured = new Set(yield* readOrder)
          const found = yield* Effect.forEach(
            tabIds.filter((tabId) => pictured.has(tabId)),
            (tabId) =>
              session
                .getDecoded(previewKey(tabId), Schema.String)
                .pipe(Effect.map(Option.map((image) => [tabId, image] as const))),
            { concurrency: "unbounded" },
          )
          return new Map(found.flatMap(Option.toArray))
        }).pipe(
          Effect.catchCause((cause) =>
            Effect.as(
              Effect.logWarning("Couldn't read the tabs' pictures", cause),
              new Map<TabId, string>(),
            ),
          ),
        )

      return TabPreviews.of({ save, previewsOf, forget })
    }),
  )
}
