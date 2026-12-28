import { Context, Effect, Layer, Match, Option, Ref, Schema, Stream } from "effect"
import type { MediaId } from "#modules/media"
import type { BrowserPort, TabId, WindowId } from "#platform/browser"
import {
  SpotlightClientMessage,
  type SpotlightOutcome,
  type SpotlightResult,
  type SpotlightTarget,
  SpotlightServerMessage,
} from "#protocol"
import {
  findSpotlightResults,
  makeSpotlightSources,
  readAhead,
  type SpotlightSources,
} from "./spotlight-results"
import type { TabPicture } from "./tab-switcher"

const decodeClientMessage = Schema.decodeUnknownEffect(SpotlightClientMessage)
const encodeServerMessage = Schema.encodeEffect(SpotlightServerMessage)

// A reply only fails to send once Spotlight has closed, so a failed reply is dropped
const reply = (port: BrowserPort, message: SpotlightServerMessage) =>
  encodeServerMessage(message).pipe(
    Effect.orDie,
    Effect.flatMap((encoded) => port.post(encoded)),
    Effect.ignore,
  )

export class SpotlightHub extends Context.Service<
  SpotlightHub,
  {
    /**
     * Serves a Spotlight connection until it disconnects, handling messages one at a time in the
     * order they arrive. A search that a later one on the connection replaced before its turn came
     * goes unanswered.
     *
     * @param choose - Opens the chosen result. `windowId` is the window Spotlight was opened over.
     *   Failures must be returned inside the `SpotlightOutcome`.
     * @param announce - Tells on the page of `tabId` of the screenshot kept as `mediaId`, and of
     *   whether Spotlight copied it. Run once Spotlight has closed, or a second after it said so.
     */
    serve<R>(
      port: BrowserPort,
      choose: (
        windowId: WindowId,
        result: SpotlightResult,
        target: SpotlightTarget,
      ) => Effect.Effect<SpotlightOutcome, never, R>,
      announce: (
        tabId: TabId,
        mediaId: MediaId,
        copied: boolean | null,
      ) => Effect.Effect<void, never, R>,
    ): Effect.Effect<void, never, R>
    /**
     * Keeps `picturing` for the next Spotlight to connect, which runs it once it has answered that
     * Spotlight's first search and sends what it pictured, for Spotlight to draw behind its results.
     */
    picture<R>(
      picturing: Effect.Effect<Option.Option<TabPicture>, never, R>,
    ): Effect.Effect<void, never, R>
    /**
     * Starts reading what the next Spotlight to connect searches in, the bookmarks and the history
     * of the last week, for it to search what this reads rather than read it itself.
     */
    readonly readAheadForNext: Effect.Effect<void>
  }
>()("katip/background/SpotlightHub") {
  static readonly layer = Layer.effect(
    SpotlightHub,
    Effect.gen(function* () {
      // The services search needs are captured here, so serve requires only what choose does
      const searchContext =
        yield* Effect.context<Effect.Services<ReturnType<typeof findSpotlightResults>>>()
      const toPicture = yield* Ref.make<Option.Option<Effect.Effect<Option.Option<TabPicture>>>>(
        Option.none(),
      )

      const readForNext = yield* Ref.make<Option.Option<SpotlightSources>>(Option.none())

      const readAheadForNext = Effect.gen(function* () {
        const sources = yield* makeSpotlightSources
        yield* Ref.set(readForNext, Option.some(sources))
        // Not a child of the caller's fiber, which ends once the window is asked for, well before
        // the reading does. Started at once rather than once the caller next waits, so that its
        // first question to Chrome goes ahead of the window's opening instead of queueing behind it
        yield* Effect.forkDetach(Effect.provideContext(readAhead(sources), searchContext), {
          startImmediately: true,
        })
      })

      const picture = <R>(picturing: Effect.Effect<Option.Option<TabPicture>, never, R>) =>
        Effect.flatMap(Effect.context<R>(), (context) =>
          Ref.set(toPicture, Option.some(Effect.provideContext(picturing, context))),
        )

      // Not run as Spotlight opens, though the page could change meanwhile: what Chrome pictures
      // then arrives, is saved and is sent while Spotlight's first search is being answered, and
      // holds its results up. Spotlight fades the picture in slowly, so it isn't missed being late
      const sendPicture = (
        port: BrowserPort,
        picturing: Effect.Effect<Option.Option<TabPicture>>,
      ) =>
        Effect.flatMap(picturing, (pictured) =>
          Option.match(pictured, {
            onNone: () => Effect.void,
            onSome: ({ tabId, image }) => reply(port, { _tag: "Pictured", tabId, image }),
          }),
        )

      // Taken by the Spotlight that connects, like the picture: one opened later would otherwise
      // leave out the pages visited since
      const takeSources = Effect.flatMap(Ref.getAndSet(readForNext, Option.none()), (read) =>
        Effect.all([
          Option.match(read, { onNone: () => makeSpotlightSources, onSome: Effect.succeed }),
          Ref.make(Option.isNone(read)),
        ]),
      )

      const serve = <R>(
        port: BrowserPort,
        choose: (
          windowId: WindowId,
          result: SpotlightResult,
          target: SpotlightTarget,
        ) => Effect.Effect<SpotlightOutcome, never, R>,
        announce: (
          tabId: TabId,
          mediaId: MediaId,
          copied: boolean | null,
        ) => Effect.Effect<void, never, R>,
      ) =>
        // Taken by the Spotlight that connects: one opened later without a picture of its own would
        // otherwise draw this one's page behind its results
        Effect.flatMap(Ref.getAndSet(toPicture, Option.none()), (pending) =>
          Effect.flatMap(
            Effect.all([takeSources, Ref.make(0), Ref.make(pending)]),
            ([[sources, stillToReadAhead], searchesArrived, stillToPicture]) => {
              const pictureOnce = Effect.flatMap(
                Ref.getAndSet(stillToPicture, Option.none()),
                (picturing) =>
                  Option.isSome(picturing)
                    ? Effect.asVoid(Effect.forkChild(sendPicture(port, picturing.value)))
                    : Effect.void,
              )
              // For a Spotlight connecting with nothing read for it, as one whose address was opened
              // by hand. Not before its first answer, which it would hold up, nor once a key is typed,
              // which would wait for it
              const readAheadOnce = Effect.flatMap(
                Ref.getAndSet(stillToReadAhead, false),
                (still) =>
                  still
                    ? Effect.asVoid(
                        Effect.forkChild(Effect.provideContext(readAhead(sources), searchContext)),
                      )
                    : Effect.void,
              )
              const handle = (message: SpotlightClientMessage) =>
                Match.valueTags(message, {
                  Search: ({ requestId, windowId, query, mode }) =>
                    findSpotlightResults(windowId, query, mode, sources).pipe(
                      Effect.provideContext(searchContext),
                      Effect.flatMap(({ results, spaceTheme }) =>
                        reply(port, { _tag: "SearchResults", requestId, results, spaceTheme }),
                      ),
                      Effect.andThen(pictureOnce),
                      Effect.andThen(readAheadOnce),
                    ),
                  Choose: ({ requestId, windowId, result, target }) =>
                    Effect.flatMap(choose(windowId, result, target), (outcome) =>
                      reply(port, { _tag: "ChoiceSettled", requestId, outcome }),
                    ),
                  // Not told on the page while Spotlight is still over it: the flash would be
                  // hidden behind it
                  ScreenshotCopied: ({ requestId, tabId, mediaId, copied }) =>
                    Effect.andThen(
                      reply(port, {
                        _tag: "ChoiceSettled",
                        requestId,
                        outcome: { _tag: "Succeeded" },
                      }),
                      Effect.asVoid(
                        Effect.forkDetach(
                          Effect.andThen(
                            Effect.ignore(port.disconnected.pipe(Effect.timeout("1 second"))),
                            announce(tabId, mediaId, copied),
                          ),
                        ),
                      ),
                    ),
                })
              const arrive = Effect.fnUntraced(function* (raw: unknown) {
                const message = yield* Effect.option(decodeClientMessage(raw))
                if (Option.isNone(message) || message.value._tag !== "Search") {
                  return { message, searchNumber: null }
                }
                return {
                  message,
                  searchNumber: yield* Ref.updateAndGet(searchesArrived, (n) => n + 1),
                }
              })
              // Not every search is answered in turn: over a long history each takes a tenth of a
              // second or more, so the searches typed meanwhile would queue up, and the answer to
              // what was typed last, the only one Spotlight shows, would come a second or more late
              const isReplaced = (searchNumber: number | null) =>
                Effect.map(
                  Ref.get(searchesArrived),
                  (arrived) => searchNumber !== null && searchNumber < arrived,
                )
              return port.messages.pipe(
                Stream.mapEffect(arrive),
                // Read ahead of the answers: read only as each turn came, the later searches
                // would still be unread, and no search would look replaced
                Stream.buffer({ capacity: "unbounded" }),
                Stream.runForEach(({ message, searchNumber }) =>
                  Effect.flatMap(isReplaced(searchNumber), (replaced) =>
                    replaced
                      ? Effect.void
                      : Option.match(message, { onNone: () => Effect.void, onSome: handle }),
                  ),
                ),
              )
            },
          ),
        )

      return SpotlightHub.of({ serve, picture, readAheadForNext })
    }),
  )
}
