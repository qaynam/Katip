import { Clock, Context, Effect, Layer, Ref, Semaphore } from "effect"
import { BrowserApiError, type TabId, type WindowId } from "#platform/browser"
import { framePlanOf, measurePage, restorePage, scrollPageTo, stitchFrames } from "./full-page"

/** How wide a preview is drawn, in pixels, whatever the size of the page it was taken of. */
export const PREVIEW_WIDTH = 480

// Each capture is one of up to about a hundred kept at once, so it is kept small
const PREVIEW_QUALITY = 0.7

// Not 500 ms, half of the second in which Chrome takes two: it counts each capture as it reaches
// it, and of captures sent 500 ms apart it still refused some
const CAPTURE_SPACING_MS = 600

const QUOTA_WINDOW_MS = 1_000

const isOverQuota = (error: BrowserApiError) =>
  String(error.cause).includes("MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND")

const base64Of = (bytes: Uint8Array): string => {
  // In slices: spreading a whole image into one call passes more arguments than a call takes
  const SLICE = 0x8000
  let binary = ""
  for (let start = 0; start < bytes.length; start += SLICE) {
    binary += String.fromCharCode(...bytes.subarray(start, start + SLICE))
  }
  return btoa(binary)
}

const dataUrlOf = async (blob: Blob) =>
  `data:${blob.type};base64,${base64Of(new Uint8Array(await blob.arrayBuffer()))}`

const shrink = async (capturedDataUrl: string): Promise<string> => {
  const bitmap = await createImageBitmap(await (await fetch(capturedDataUrl)).blob())
  const width = Math.min(PREVIEW_WIDTH, bitmap.width)
  const height = Math.max(1, Math.round((bitmap.height / bitmap.width) * width))
  const canvas = new OffscreenCanvas(width, height)
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()
  return dataUrlOf(await canvas.convertToBlob({ type: "image/jpeg", quality: PREVIEW_QUALITY }))
}

const inPage = <const Args extends ReadonlyArray<unknown>, R>(
  tabId: TabId,
  func: (...args: Args) => R,
  args: Args,
): Effect.Effect<Awaited<R>, BrowserApiError> =>
  Effect.tryPromise({
    try: async (): Promise<Awaited<R>> => {
      const [frame] = await chrome.scripting.executeScript({
        target: { tabId },
        func: func as unknown as (...args: Array<unknown>) => R,
        args: [...args],
      })
      if (frame === undefined) throw new Error("the page ran nothing")
      return frame.result as Awaited<R>
    },
    catch: (cause) => new BrowserApiError({ api: "scripting.executeScript", cause }),
  })

export class TabCapture extends Context.Service<
  TabCapture,
  {
    /**
     * Takes a picture of the page shown in `windowId`, the page of its active tab, as a JPEG data
     * URL {@link PREVIEW_WIDTH} pixels wide at most.
     *
     * @remarks
     * Fails unless the extension may read that page: it needs access to every site
     * (`<all_urls>`), or the temporary `activeTab` grant for that tab. Captures wait their turn,
     * a little over half a second apart, as Chrome takes two a second.
     */
    captureVisible(windowId: WindowId): Effect.Effect<string, BrowserApiError>
    captureScreenshot(windowId: WindowId): Effect.Effect<string, BrowserApiError>
    captureFullPage(tabId: TabId, windowId: WindowId): Effect.Effect<string, BrowserApiError>
  }
>()("katip/platform/tab-capture/TabCapture") {
  static readonly layer = Layer.effect(
    TabCapture,
    Effect.gen(function* () {
      const turn = yield* Semaphore.make(1)
      const lastCapturedAt = yield* Ref.make(Number.NEGATIVE_INFINITY)

      // Only the capture itself takes a turn: shrinking it doesn't count against Chrome's limit
      const takeTurn = <A>(capture: Effect.Effect<A, BrowserApiError>) => {
        const spaced = Effect.gen(function* () {
          const wait = (yield* Ref.get(lastCapturedAt)) + CAPTURE_SPACING_MS
          const now = yield* Clock.currentTimeMillis
          if (wait > now) yield* Effect.sleep(wait - now)
          yield* Ref.set(lastCapturedAt, yield* Clock.currentTimeMillis)
          return yield* capture
        })
        // Not given up on when Chrome refuses it for its limit: one more try once that second has
        // gone by takes it, where giving up would lose a whole page of captures
        return Semaphore.withPermits(
          turn,
          1,
        )(
          spaced.pipe(
            Effect.catchIf(isOverQuota, () =>
              Effect.sleep(QUOTA_WINDOW_MS).pipe(Effect.andThen(spaced)),
            ),
          ),
        )
      }

      const capturePng = (windowId: WindowId) =>
        takeTurn(
          Effect.tryPromise({
            try: () => chrome.tabs.captureVisibleTab(windowId, { format: "png" }),
            catch: (cause) => new BrowserApiError({ api: "tabs.captureVisibleTab", cause }),
          }),
        )

      const captureFullPage = Effect.fnUntraced(function* (tabId: TabId, windowId: WindowId) {
        const page = yield* inPage(tabId, measurePage, [])
        const plan = framePlanOf(page)
        const frames = yield* Effect.forEach(plan.tops, (top, index) =>
          Effect.gen(function* () {
            const scrolledTo = yield* inPage(tabId, scrollPageTo, [top, index > 0])
            return { top: scrolledTo, image: yield* capturePng(windowId) }
          }),
        ).pipe(
          Effect.ensuring(
            Effect.ignore(inPage(tabId, restorePage, [page.scrollLeft, page.scrollTop])),
          ),
        )
        return yield* Effect.tryPromise({
          try: async () => dataUrlOf(await stitchFrames(frames, plan.height, page.viewportWidth)),
          catch: (cause) => new BrowserApiError({ api: "tabs.captureVisibleTab", cause }),
        })
      })

      return TabCapture.of({
        captureScreenshot: capturePng,
        captureFullPage,
        captureVisible: (windowId) =>
          takeTurn(
            Effect.tryPromise({
              try: () => chrome.tabs.captureVisibleTab(windowId, { format: "jpeg", quality: 80 }),
              catch: (cause) => new BrowserApiError({ api: "tabs.captureVisibleTab", cause }),
            }),
          ).pipe(
            Effect.flatMap((captured) =>
              Effect.tryPromise({
                try: () => shrink(captured),
                catch: (cause) => new BrowserApiError({ api: "tabs.captureVisibleTab", cause }),
              }),
            ),
          ),
      })
    }),
  )
}
