import { describe, expect, it } from "@effect/vitest"
import { Array, Effect, Layer } from "effect"
import { TabId } from "#platform/browser"
import { FakeBrowser } from "#platform/browser-testing"
import { MAX_TAB_PREVIEWS, TabPreviews } from "./tab-previews"

const withPreviews = <A, E>(effect: Effect.Effect<A, E, TabPreviews>) =>
  effect.pipe(Effect.provide(TabPreviews.layer.pipe(Layer.provide(FakeBrowser.layer))))

const tabIds = (count: number) => Array.makeBy(count, (n) => TabId.make(n + 1))

describe("tab pictures", () => {
  it.effect("a later picture of a tab takes the place of the earlier one", () =>
    withPreviews(
      Effect.gen(function* () {
        const previews = yield* TabPreviews
        yield* previews.save(TabId.make(1), "data:first")

        yield* previews.save(TabId.make(1), "data:second")

        expect(yield* previews.previewsOf([TabId.make(1)])).toStrictEqual(
          new Map([[TabId.make(1), "data:second"]]),
        )
      }),
    ),
  )

  it.effect("past the most kept, the tabs pictured longest ago lose theirs first", () =>
    withPreviews(
      Effect.gen(function* () {
        const previews = yield* TabPreviews
        const all = tabIds(MAX_TAB_PREVIEWS + 2)
        // The first is pictured again last, so it counts as the most recent
        for (const tabId of [...all, TabId.make(1)]) yield* previews.save(tabId, `data:${tabId}`)

        const kept = yield* previews.previewsOf(all)

        expect({ count: kept.size, lost: all.filter((tabId) => !kept.has(tabId)) }).toStrictEqual({
          count: MAX_TAB_PREVIEWS,
          lost: [TabId.make(2), TabId.make(3)],
        })
      }),
    ),
  )

  it.effect("a forgotten tab's picture is gone", () =>
    withPreviews(
      Effect.gen(function* () {
        const previews = yield* TabPreviews
        yield* previews.save(TabId.make(1), "data:one")
        yield* previews.save(TabId.make(2), "data:two")

        yield* previews.forget(TabId.make(1))

        expect(yield* previews.previewsOf([TabId.make(1), TabId.make(2)])).toStrictEqual(
          new Map([[TabId.make(2), "data:two"]]),
        )
      }),
    ),
  )
})
