import { Context, Deferred, Effect, Layer, Ref } from "effect"
import { BrowserApiError, type WindowId } from "#platform/browser"
import { TabCapture } from "./tab-capture"

/**
 * For tests. Every capture of a window succeeds with a picture named after it and how many
 * captures came before, like `data:image/jpeg;base64,window-1-capture-0`, unless the window was
 * made to refuse captures. `FakeTabCapture.layer` provides this and {@link TabCapture} sharing the
 * same state.
 */
export class FakeTabCapture extends Context.Service<
  FakeTabCapture,
  {
    /** The windows captured so far, in order. */
    readonly captures: Effect.Effect<ReadonlyArray<WindowId>>
    /** Makes every later capture of `windowId` fail, as Chrome does without access to its page. */
    refuse(windowId: WindowId): Effect.Effect<void>
    /**
     * Holds every later capture of `windowId` back until the returned effect is run, as Chrome
     * does for a while after it has just taken one.
     */
    hold(windowId: WindowId): Effect.Effect<Effect.Effect<void>>
  }
>()("katip/platform/tab-capture/FakeTabCapture") {
  static readonly layer = Layer.effectContext(
    Effect.gen(function* () {
      const captures = yield* Ref.make<ReadonlyArray<WindowId>>([])
      const refused = yield* Ref.make<ReadonlySet<WindowId>>(new Set())
      const held = yield* Ref.make<ReadonlyMap<WindowId, Deferred.Deferred<undefined>>>(new Map())

      const waitWhileHeld = (windowId: WindowId) =>
        Effect.flatMap(Ref.get(held), (all) => {
          const released = all.get(windowId)
          return released === undefined ? Effect.void : Deferred.await(released)
        })

      const capture = TabCapture.of({
        captureVisible: (windowId) =>
          Effect.flatMap(Effect.andThen(waitWhileHeld(windowId), Ref.get(refused)), (refusing) =>
            refusing.has(windowId)
              ? Effect.fail(
                  new BrowserApiError({
                    api: "tabs.captureVisibleTab",
                    cause: new Error(
                      "Either the '<all_urls>' or 'activeTab' permission is required.",
                    ),
                  }),
                )
              : Ref.modify(captures, (all) => [
                  `data:image/jpeg;base64,window-${windowId}-capture-${all.length}`,
                  [...all, windowId],
                ]),
          ),
      })

      return Context.make(TabCapture, capture).pipe(
        Context.add(
          FakeTabCapture,
          FakeTabCapture.of({
            captures: Ref.get(captures),
            refuse: (windowId) => Ref.update(refused, (all) => new Set([...all, windowId])),
            hold: (windowId) =>
              Effect.gen(function* () {
                const released = yield* Deferred.make<undefined>()
                yield* Ref.update(held, (all) => new Map(all).set(windowId, released))
                return Effect.andThen(
                  Ref.update(held, (all) => {
                    const rest = new Map(all)
                    rest.delete(windowId)
                    return rest
                  }),
                  Deferred.succeed(released, undefined),
                )
              }),
          }),
        ),
      )
    }),
  )
}
