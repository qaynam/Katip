import { Context, Effect, Layer, Option, PubSub, Ref, Stream } from "effect"
import { BrowserApiError } from "#platform/browser"
import { MediaStore, type StoredMedia } from "./media-store"

export class FakeMediaStore extends Context.Service<
  FakeMediaStore,
  {
    readonly breakDown: Effect.Effect<void>
  }
>()("katip/platform/media-store/FakeMediaStore") {
  static readonly layer = Layer.effectContext(
    Effect.gen(function* () {
      const saved = yield* Ref.make<ReadonlyMap<string, StoredMedia>>(new Map())
      const broken = yield* Ref.make(false)
      const changes = yield* PubSub.unbounded<undefined>()
      const unlessBroken = <A>(api: string, run: Effect.Effect<A>) =>
        Effect.flatMap(Ref.get(broken), (isBroken) =>
          isBroken
            ? Effect.fail(new BrowserApiError({ api, cause: new Error("the store is broken") }))
            : run,
        )
      const changed = PubSub.publish(changes, undefined)
      return Context.make(
        MediaStore,
        MediaStore.of({
          all: unlessBroken(
            "IDBObjectStore.getAll",
            Effect.map(Ref.get(saved), (all) => [...all.values()]),
          ),
          get: (id) =>
            unlessBroken(
              "IDBObjectStore.get",
              Effect.map(Ref.get(saved), (all) => Option.fromUndefinedOr(all.get(id))),
            ),
          put: (media) =>
            unlessBroken(
              "IDBObjectStore.put",
              Effect.andThen(
                Ref.update(saved, (all) => new Map(all).set(media.id, media)),
                changed,
              ),
            ),
          remove: (id) =>
            unlessBroken(
              "IDBObjectStore.delete",
              Effect.andThen(
                Ref.update(saved, (all) => {
                  const rest = new Map(all)
                  rest.delete(id)
                  return rest
                }),
                changed,
              ),
            ),
          changes: Stream.fromPubSub(changes),
        }),
      ).pipe(Context.add(FakeMediaStore, FakeMediaStore.of({ breakDown: Ref.set(broken, true) })))
    }),
  )
}
