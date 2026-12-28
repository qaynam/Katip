import { assert, describe, it } from "@effect/vitest"
import { Effect } from "effect"
import { TabId } from "#platform/browser"
import { FakeTabPages } from "./fake-tab-pages"
import { TabPages } from "./tab-pages"

const tab = TabId.make(1)
const other = TabId.make(2)

describe("the fake tab pages", () => {
  it.effect("record each reload, with whether it skipped the cache", () =>
    Effect.gen(function* () {
      const pages = yield* TabPages
      yield* pages.reload(tab, { bypassCache: false })
      yield* pages.reload(other, { bypassCache: true })

      assert.deepStrictEqual(yield* (yield* FakeTabPages).reloads, [
        { tabId: tab, bypassCache: false },
        { tabId: other, bypassCache: true },
      ])
    }).pipe(Effect.provide(FakeTabPages.layer)),
  )

  it.effect("draw a page at its own size until its zoom is set, for that tab alone", () =>
    Effect.gen(function* () {
      const pages = yield* TabPages
      const before = yield* pages.zoomOf(tab)
      yield* pages.setZoom(tab, 1.25)

      assert.deepStrictEqual(
        [before, yield* pages.zoomOf(tab), yield* pages.zoomOf(other)],
        [1, 1.25, 1],
      )
    }).pipe(Effect.provide(FakeTabPages.layer)),
  )

  it.effect("draw a page reset to the default zoom at its own size again", () =>
    Effect.gen(function* () {
      const pages = yield* TabPages
      yield* pages.setZoom(tab, 2)
      yield* pages.resetZoom(tab)

      assert.strictEqual(yield* pages.zoomOf(tab), 1)
    }).pipe(Effect.provide(FakeTabPages.layer)),
  )
})
