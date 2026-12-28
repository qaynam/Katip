import { Context, Deferred, Effect, Layer, Ref } from "effect"
import { BrowserApiError, type TabId, type WindowId } from "#platform/browser"
import { TabCapture } from "./tab-capture"

export const SCREENSHOT_SIZE = { width: 1280, height: 800 } as const

const pngHeaderOf = (width: number, height: number) => {
  const bytes = new Uint8Array(24)
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52])
  const view = new DataView(bytes.buffer)
  view.setUint32(16, width)
  view.setUint32(20, height)
  return `data:image/png;base64,${btoa(String.fromCharCode(...bytes))}`
}

export type Screenshot =
  | { readonly _tag: "Visible"; readonly windowId: WindowId }
  | { readonly _tag: "FullPage"; readonly tabId: TabId; readonly windowId: WindowId }

/**
 * For tests. Every capture of a window succeeds with a picture named after it and how many
 * captures came before, like `data:image/jpeg;base64,window-1-capture-0`, unless the window was
 * made to refuse captures. A screenshot of the screen is a PNG {@link SCREENSHOT_SIZE} large, made of
 * its header alone; one of a whole page is named after the tab, like
 * `data:image/png;base64,tab-2-full-page`.
 * `FakeTabCapture.layer` provides this and {@link TabCapture} sharing the same state.
 */
export class FakeTabCapture extends Context.Service<
  FakeTabCapture,
  {
    readonly captures: Effect.Effect<ReadonlyArray<WindowId>>
    readonly screenshots: Effect.Effect<ReadonlyArray<Screenshot>>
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
      const screenshots = yield* Ref.make<ReadonlyArray<Screenshot>>([])
      const refused = yield* Ref.make<ReadonlySet<WindowId>>(new Set())
      const held = yield* Ref.make<ReadonlyMap<WindowId, Deferred.Deferred<undefined>>>(new Map())

      const waitWhileHeld = (windowId: WindowId) =>
        Effect.flatMap(Ref.get(held), (all) => {
          const released = all.get(windowId)
          return released === undefined ? Effect.void : Deferred.await(released)
        })

      const allowed = (windowId: WindowId) =>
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
            : Effect.void,
        )

      const capture = TabCapture.of({
        captureVisible: (windowId) =>
          Effect.andThen(
            allowed(windowId),
            Ref.modify(captures, (all) => [
              `data:image/jpeg;base64,window-${windowId}-capture-${all.length}`,
              [...all, windowId],
            ]),
          ),
        captureScreenshot: (windowId) =>
          Effect.andThen(
            allowed(windowId),
            Effect.as(
              Ref.update(screenshots, (all): ReadonlyArray<Screenshot> => [
                ...all,
                { _tag: "Visible", windowId },
              ]),
              pngHeaderOf(SCREENSHOT_SIZE.width, SCREENSHOT_SIZE.height),
            ),
          ),
        captureFullPage: (tabId, windowId) =>
          Effect.andThen(
            allowed(windowId),
            Effect.as(
              Ref.update(screenshots, (all): ReadonlyArray<Screenshot> => [
                ...all,
                { _tag: "FullPage", tabId, windowId },
              ]),
              `data:image/png;base64,tab-${tabId}-full-page`,
            ),
          ),
      })

      return Context.make(TabCapture, capture).pipe(
        Context.add(
          FakeTabCapture,
          FakeTabCapture.of({
            captures: Ref.get(captures),
            screenshots: Ref.get(screenshots),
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
