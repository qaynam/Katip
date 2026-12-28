import { assert, describe, it } from "@effect/vitest"
import { Effect, Fiber, Option, Stream } from "effect"
import { FakeMediaStore } from "./fake-media-store"
import { MediaStore } from "./media-store"

const media = (id: string, details: unknown = {}) => ({ id, details, file: new Blob([id]) })

describe("the fake media store", () => {
  it.effect("keeps what's put, replacing a piece put again under its ID, until it's removed", () =>
    Effect.gen(function* () {
      const store = yield* MediaStore
      yield* store.put(media("a"))
      yield* store.put(media("b"))
      yield* store.put(media("a", { title: "again" }))
      yield* store.remove("b")
      yield* store.remove("missing")

      const all = yield* store.all
      assert.deepStrictEqual(
        [all.map(({ id, details }) => [id, details]), Option.isNone(yield* store.get("b"))],
        [[["a", { title: "again" }]], true],
      )
    }).pipe(Effect.provide(FakeMediaStore.layer)),
  )

  it.effect("tells of each change after subscribing", () =>
    Effect.gen(function* () {
      const store = yield* MediaStore
      const told = yield* store.changes.pipe(Stream.take(2), Stream.runCollect, Effect.forkChild)
      yield* Effect.yieldNow

      yield* store.put(media("a"))
      yield* store.remove("a")

      assert.strictEqual(Array.from(yield* Fiber.join(told)).length, 2)
    }).pipe(Effect.provide(FakeMediaStore.layer)),
  )

  it.effect("once broken, fails every read and write", () =>
    Effect.gen(function* () {
      yield* (yield* FakeMediaStore).breakDown
      const failed = yield* Effect.flip((yield* MediaStore).all)

      assert.strictEqual(failed.api, "IDBObjectStore.getAll")
    }).pipe(Effect.provide(FakeMediaStore.layer)),
  )
})
