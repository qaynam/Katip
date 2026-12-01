import { Context, Deferred, Effect, Layer, Match, Option, Ref, Schema, Stream } from "effect"
import type { BrowserPort, WindowId } from "#platform/browser"
import {
  SpotlightClientMessage,
  type SpotlightOutcome,
  type SpotlightResult,
  type SpotlightTarget,
  SpotlightServerMessage,
} from "#protocol"
import { findSpotlightResults, readRecentHistory } from "./spotlight-results"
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
     */
    serve<R>(
      port: BrowserPort,
      choose: (
        windowId: WindowId,
        result: SpotlightResult,
        target: SpotlightTarget,
      ) => Effect.Effect<SpotlightOutcome, never, R>,
    ): Effect.Effect<void, never, R>
    /**
     * Runs `picturing` on its own, and sends what it pictured to the next Spotlight to connect once
     * it's done, for Spotlight to draw behind its results.
     */
    picture<R>(
      picturing: Effect.Effect<Option.Option<TabPicture>, never, R>,
    ): Effect.Effect<void, never, R>
  }
>()("katip/background/SpotlightHub") {
  static readonly layer = Layer.effect(
    SpotlightHub,
    Effect.gen(function* () {
      // The services search needs are captured here, so serve requires only what choose does
      const searchContext =
        yield* Effect.context<Effect.Services<ReturnType<typeof findSpotlightResults>>>()
      const picturing = yield* Ref.make<
        Option.Option<Deferred.Deferred<Option.Option<TabPicture>>>
      >(Option.none())

      const picture = <R>(effect: Effect.Effect<Option.Option<TabPicture>, never, R>) =>
        Effect.gen(function* () {
          const done = yield* Deferred.make<Option.Option<TabPicture>>()
          yield* Ref.set(picturing, Option.some(done))
          yield* Effect.forkDetach(Deferred.into(effect, done))
        })

      // Not waited for before answering searches: Chrome can take a while to picture a page
      const sendPicture = (
        port: BrowserPort,
        pending: Deferred.Deferred<Option.Option<TabPicture>>,
      ) =>
        Effect.flatMap(Deferred.await(pending), (pictured) =>
          Option.match(pictured, {
            onNone: () => Effect.void,
            onSome: ({ tabId, image }) => reply(port, { _tag: "Pictured", tabId, image }),
          }),
        )

      const serve = <R>(
        port: BrowserPort,
        choose: (
          windowId: WindowId,
          result: SpotlightResult,
          target: SpotlightTarget,
        ) => Effect.Effect<SpotlightOutcome, never, R>,
      ) =>
        // Taken by the Spotlight that connects: one opened later without a picture of its own would
        // otherwise draw this one's page behind its results
        Effect.flatMap(Ref.getAndSet(picturing, Option.none()), (pending) =>
          Effect.andThen(
            Option.isSome(pending)
              ? Effect.forkChild(sendPicture(port, pending.value))
              : Effect.void,
            // Read for each Spotlight opened rather than kept between them, which would leave out
            // the pages visited since
            Effect.flatMap(
              Effect.all([Effect.cached(readRecentHistory), Ref.make(0)]),
              ([recentHistory, searchesArrived]) => {
                const handle = (message: SpotlightClientMessage) =>
                  Match.valueTags(message, {
                    Search: ({ requestId, windowId, query, mode }) =>
                      findSpotlightResults(windowId, query, mode, recentHistory).pipe(
                        Effect.provideContext(searchContext),
                        Effect.flatMap(({ results, spaceTheme }) =>
                          reply(port, { _tag: "SearchResults", requestId, results, spaceTheme }),
                        ),
                      ),
                    Choose: ({ requestId, windowId, result, target }) =>
                      Effect.flatMap(choose(windowId, result, target), (outcome) =>
                        reply(port, { _tag: "ChoiceSettled", requestId, outcome }),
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
          ),
        )

      return SpotlightHub.of({ serve, picture })
    }),
  )
}
