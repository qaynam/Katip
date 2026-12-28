import { assert, describe, it } from "@effect/vitest"
import { Effect, Layer, Option } from "effect"
import { TestClock } from "effect/testing"
import { FakeMediaStore, MediaStore } from "#platform/media-store"
import { MediaId, uneditedMedia } from "./media-item"
import { MediaLibrary } from "./media-library"

const testLayer = MediaLibrary.layer.pipe(Layer.provideMerge(FakeMediaStore.layer))

const draft = (title: string) => ({
  kind: "Screenshot" as const,
  title,
  pageUrl: "https://docs.example/",
  context: null,
  width: 1280,
  height: 800,
  file: new Blob([title], { type: "image/png" }),
})

describe("the media library", () => {
  it.effect(
    "keeps a picture unedited, with a new ID and when it was kept, and lists it newest first",
    () =>
      Effect.gen(function* () {
        const library = yield* MediaLibrary
        yield* TestClock.setTime(1_000)
        const first = yield* library.add(draft("First"))
        yield* TestClock.setTime(2_000)
        yield* library.add(draft("Second"))

        const listed = yield* library.list
        assert.deepStrictEqual(
          [listed.map((item) => [item.title, item.createdAt]), first.edit],
          [
            [
              ["Second", 2_000],
              ["First", 1_000],
            ],
            uneditedMedia,
          ],
        )
      }).pipe(Effect.provide(testLayer)),
  )

  it.effect("gives back the picture as it was kept", () =>
    Effect.gen(function* () {
      const library = yield* MediaLibrary
      const kept = yield* library.add(draft("Page"))

      const file = yield* library.fileOf(kept.id)

      assert.strictEqual(yield* Effect.promise(() => Option.getOrThrow(file).text()), "Page")
    }).pipe(Effect.provide(testLayer)),
  )

  it.effect("keeps an edit with the picture, which stays as it was", () =>
    Effect.gen(function* () {
      const library = yield* MediaLibrary
      const kept = yield* library.add(draft("Page"))
      const edit = {
        ...uneditedMedia,
        background: { _tag: "Wallpaper", name: "Lagoon" },
        padding: "Medium",
      } as const

      yield* library.edit(kept.id, edit)

      const [listed] = yield* library.list
      const file = Option.getOrThrow(yield* library.fileOf(kept.id))
      assert.deepStrictEqual(
        [listed?.edit, yield* Effect.promise(() => file.text())],
        [edit, "Page"],
      )
    }).pipe(Effect.provide(testLayer)),
  )

  it.effect("forgets a removed piece and its picture", () =>
    Effect.gen(function* () {
      const library = yield* MediaLibrary
      const kept = yield* library.add(draft("Page"))

      yield* library.remove(kept.id)

      assert.deepStrictEqual(
        [yield* library.list, Option.isNone(yield* library.fileOf(kept.id))],
        [[], true],
      )
    }).pipe(Effect.provide(testLayer)),
  )

  it.effect("leaves out a piece whose details can't be read, listing the rest", () =>
    Effect.gen(function* () {
      const library = yield* MediaLibrary
      yield* library.add(draft("Readable"))
      yield* (yield* MediaStore).put({ id: "broken", details: { kind: 42 }, file: new Blob([]) })

      assert.deepStrictEqual(
        (yield* library.list).map((item) => item.title),
        ["Readable"],
      )
    }).pipe(Effect.provide(testLayer)),
  )

  it.effect(
    "keeps a screenshot whose edit can't be read, unedited, as one kept by an older version",
    () =>
      Effect.gen(function* () {
        const library = yield* MediaLibrary
        const kept = yield* library.add(draft("Older"))
        const store = yield* MediaStore
        const record = Option.getOrThrow(yield* store.get(kept.id))
        yield* store.put({
          ...record,
          details: { ...(record.details as object), edit: { background: "Ocean" } },
        })

        assert.deepStrictEqual(
          (yield* library.list).map((item) => [item.title, item.edit]),
          [["Older", uneditedMedia]],
        )
      }).pipe(Effect.provide(testLayer)),
  )

  it.effect(
    "keeps what was told of the page with the screenshot, and nothing for one kept without it",
    () =>
      Effect.gen(function* () {
        const library = yield* MediaLibrary
        const context = {
          favIconUrl: null,
          description: "Notes on the release",
          language: "en",
          colorScheme: "Dark",
          viewport: { width: 1280, height: 720 },
          pixelRatio: 2,
          zoom: 1,
          scroll: { top: 400, height: 3000 },
          window: { width: 1440, height: 900, state: "normal" },
          browser: "Chrome 156",
          system: "mac arm64",
          locale: "en-US",
          timeZone: "Asia/Tokyo",
          spaceName: "Home",
          canonicalUrl: "https://docs.example/release",
          siteName: "Katip Docs",
          author: "Mina Sato",
          publishedAt: "2026-12-01",
          selectedText: "Spaces",
          visibleText: "Notes on the release\nSpaces",
          topText: "Notes on the release",
          links: [{ text: "Download", href: "https://docs.example/download" }],
          fileSize: 123_456,
        } as const
        yield* TestClock.setTime(2_000)
        yield* library.add({ ...draft("Told"), context })
        yield* TestClock.setTime(1_000)
        const older = yield* library.add(draft("Older"))
        const store = yield* MediaStore
        const record = Option.getOrThrow(yield* store.get(older.id))
        const withoutContext = { ...(record.details as Record<string, unknown>) }
        delete withoutContext["context"]
        yield* store.put({ ...record, details: withoutContext })

        assert.deepStrictEqual(
          (yield* library.list).map((item) => [item.title, item.context]),
          [
            ["Told", context],
            ["Older", null],
          ],
        )
      }).pipe(Effect.provide(testLayer)),
  )

  it.effect("reads an edit kept before blur and gray were offered as it was, with neither", () =>
    Effect.gen(function* () {
      const library = yield* MediaLibrary
      const kept = yield* library.add(draft("Framed"))
      const store = yield* MediaStore
      const record = Option.getOrThrow(yield* store.get(kept.id))
      const { backgroundBlur, backgroundGrayscale, ...older } = {
        ...uneditedMedia,
        padding: "Large",
      } as const
      yield* store.put({
        ...record,
        details: { ...(record.details as object), edit: older },
      })

      assert.deepStrictEqual(
        (yield* library.list).map((item) => item.edit),
        [{ ...older, backgroundBlur, backgroundGrayscale }],
      )
    }).pipe(Effect.provide(testLayer)),
  )

  it.effect(
    "reads what was told of a page before its text, links and source were kept, with those unknown",
    () =>
      Effect.gen(function* () {
        const library = yield* MediaLibrary
        const kept = yield* library.add({
          ...draft("Older"),
          context: {
            favIconUrl: null,
            description: null,
            language: "en",
            colorScheme: "Light",
            viewport: { width: 1280, height: 720 },
            pixelRatio: 2,
            zoom: 1,
            scroll: null,
            window: null,
            browser: null,
            system: null,
            locale: null,
            timeZone: null,
            spaceName: null,
            canonicalUrl: "https://docs.example/release",
            siteName: "Katip Docs",
            author: "Mina Sato",
            publishedAt: "2026-12-01",
            selectedText: "Spaces",
            visibleText: "Spaces",
            topText: "Spaces",
            links: [{ text: "Download", href: "https://docs.example/download" }],
            fileSize: 10,
          },
        })
        const store = yield* MediaStore
        const record = Option.getOrThrow(yield* store.get(kept.id))
        const details = record.details as { readonly context: Record<string, unknown> }
        const older = Object.fromEntries(
          Object.entries(details.context).filter(
            ([part]) =>
              ![
                "canonicalUrl",
                "siteName",
                "author",
                "publishedAt",
                "selectedText",
                "visibleText",
                "topText",
                "links",
              ].includes(part),
          ),
        )
        yield* store.put({ ...record, details: { ...details, context: older } })

        const [read] = yield* library.list
        assert.deepStrictEqual(
          [
            read?.context?.language,
            read?.context?.canonicalUrl,
            read?.context?.visibleText,
            read?.context?.links,
          ],
          ["en", null, null, []],
        )
      }).pipe(Effect.provide(testLayer)),
  )

  it.effect("keeps backdrops apart from the screenshots, newest first", () =>
    Effect.gen(function* () {
      const library = yield* MediaLibrary
      yield* library.add(draft("Page"))
      yield* TestClock.setTime(1_000)
      const first = yield* library.addBackdrop(new Blob(["a"]), { width: 3000, height: 2000 })
      yield* TestClock.setTime(2_000)
      const second = yield* library.addBackdrop(new Blob(["b"]), { width: 800, height: 600 })

      assert.deepStrictEqual(
        [
          (yield* library.list).map((item) => item.title),
          (yield* library.backdrops).map((backdrop) => backdrop.id),
          first.kind,
        ],
        [["Page"], [second.id, first.id], "Backdrop"],
      )
    }).pipe(Effect.provide(testLayer)),
  )

  it.effect("does nothing when editing what isn't kept", () =>
    Effect.gen(function* () {
      const library = yield* MediaLibrary

      yield* library.edit(MediaId.make("missing"), uneditedMedia)

      assert.deepStrictEqual(yield* library.list, [])
    }).pipe(Effect.provide(testLayer)),
  )

  it.effect("keeps a new piece as not yet seen, until it's marked seen", () =>
    Effect.gen(function* () {
      const library = yield* MediaLibrary
      const first = yield* library.add(draft("First"))
      yield* TestClock.adjust(1)
      yield* library.add(draft("Second"))
      const viewed = Effect.map(library.list, (all) => all.map((item) => [item.title, item.viewed]))
      const atFirst = yield* viewed

      yield* library.markViewed([first.id, MediaId.make("missing")])

      assert.deepStrictEqual(
        [atFirst, yield* viewed],
        [
          [
            ["Second", false],
            ["First", false],
          ],
          [
            ["Second", false],
            ["First", true],
          ],
        ],
      )
    }).pipe(Effect.provide(testLayer)),
  )

  it.effect("reads a piece kept before being seen was told as seen", () =>
    Effect.gen(function* () {
      const library = yield* MediaLibrary
      const kept = yield* library.add(draft("Older"))
      const store = yield* MediaStore
      const record = Option.getOrThrow(yield* store.get(kept.id))
      const { viewed, ...older } = record.details as { readonly viewed: boolean }
      yield* store.put({ ...record, details: older })

      assert.deepStrictEqual(
        [viewed, (yield* library.list).map((item) => item.viewed)],
        [false, [true]],
      )
    }).pipe(Effect.provide(testLayer)),
  )
})
