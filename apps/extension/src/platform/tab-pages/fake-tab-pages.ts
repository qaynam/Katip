import { Context, Effect, Layer, Ref } from "effect"
import type { TabId } from "#platform/browser"
import { TabPages } from "./tab-pages"

export interface Reload {
  readonly tabId: TabId
  readonly bypassCache: boolean
}

export class FakeTabPages extends Context.Service<
  FakeTabPages,
  {
    readonly reloads: Effect.Effect<ReadonlyArray<Reload>>
  }
>()("katip/platform/tab-pages/FakeTabPages") {
  static readonly layer = Layer.effectContext(
    Effect.gen(function* () {
      const reloads = yield* Ref.make<ReadonlyArray<Reload>>([])
      const zooms = yield* Ref.make<ReadonlyMap<TabId, number>>(new Map())
      return Context.make(
        TabPages,
        TabPages.of({
          reload: (tabId, { bypassCache }) =>
            Ref.update(reloads, (all) => [...all, { tabId, bypassCache }]),
          zoomOf: (tabId) => Effect.map(Ref.get(zooms), (all) => all.get(tabId) ?? 1),
          setZoom: (tabId, factor) => Ref.update(zooms, (all) => new Map(all).set(tabId, factor)),
          resetZoom: (tabId) =>
            Ref.update(zooms, (all) => {
              const rest = new Map(all)
              rest.delete(tabId)
              return rest
            }),
        }),
      ).pipe(Context.add(FakeTabPages, FakeTabPages.of({ reloads: Ref.get(reloads) })))
    }),
  )
}
