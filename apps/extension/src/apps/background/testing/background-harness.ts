import { Array, Effect, Layer, Option, Ref, Schedule, Schema, Stream } from "effect"
import { FakeBrowser } from "#platform/browser-testing"
import { ClipboardRecorder } from "#platform/clipboard"
import { FakeHistory } from "#platform/history"
import { FakeHttp } from "#platform/http"
import { KeyboardShortcuts } from "#platform/keyboard-shortcuts"
import { FakeNotifications } from "#platform/notifications"
import { FakePermissions } from "#platform/permissions"
import { FakeScripting } from "#platform/scripting"
import { FakeMediaStore } from "#platform/media-store"
import { FakeTabCapture } from "#platform/tab-capture"
import { FakeTabPages } from "#platform/tab-pages"
import type { WindowId } from "#platform/browser"
import {
  ClientMessage,
  RequestId,
  ServerMessage,
  SIDEBAR_PORT_NAME,
  type CommandOutcome,
  type SidebarCommand,
  type SidebarView,
  type SpaceView,
} from "#protocol"
import { ExtensionInfo } from "../extension-info"
import { FakePageSound } from "./fake-page-sound"
import { applicationLayer, program } from "../program"
import { BrowserLanguages } from "../translation"

/** The background's test layer, with `browser` as the fake browser. */
export const backgroundTestLayerWith = (browser: typeof FakeBrowser.layer) =>
  Layer.mergeAll(
    browser,
    ClipboardRecorder.layer,
    FakeHttp.layer,
    FakePermissions.layer,
    FakeHistory.layer,
    FakeScripting.layer,
    FakeTabCapture.layer,
    FakeTabPages.layer,
    FakeMediaStore.layer,
    FakeNotifications.layer,
    KeyboardShortcuts.layerTest({}),
    FakePageSound.layer,
    // Fixed, so the expected notices and names don't depend on the language of the machine
    // running the tests
    Layer.succeed(BrowserLanguages, ["en"]),
  )

export const backgroundTestLayer = backgroundTestLayerWith(FakeBrowser.layer)

/**
 * Starts the background.
 *
 * Saved values are read at startup, so seed storage before this. A layer built outside the test
 * would read the storage while still empty, before the seeding.
 */
export const startBackground = Effect.forkScoped(
  program.pipe(Effect.provide(applicationLayer.pipe(Layer.provideMerge(ExtensionInfo.layerTest)))),
)

class NotYet extends Schema.TaggedError<NotYet>()("NotYet", {}) {}

/** Polls `probe` at short intervals for a few seconds, until it yields a value. */
export const eventually = <A, E, R>(probe: Effect.Effect<Option.Option<A>, E, R>) =>
  probe.pipe(
    Effect.flatMap(
      Option.match({ onNone: () => Effect.fail(new NotYet()), onSome: Effect.succeed }),
    ),
    Effect.retry({ schedule: Schedule.spaced("10 millis"), times: 300 }),
  )

const encodeClientMessage = Schema.encodeEffect(ClientMessage)
const decodeServerMessage = Schema.decodeUnknownEffect(ServerMessage)

/**
 * Connects to the background as a side panel, and receives the views and command outcomes it
 * sends.
 */
export const openSidebar = (windowId: WindowId) =>
  Effect.gen(function* () {
    const fake = yield* FakeBrowser
    const port = yield* fake.connect(SIDEBAR_PORT_NAME)
    const views = yield* Ref.make<ReadonlyArray<SidebarView>>([])
    // Also remembers how many views had arrived with each outcome, so only later views count as
    // showing the command's effect
    const outcomes = yield* Ref.make<
      ReadonlyMap<number, { readonly outcome: CommandOutcome; readonly viewsBefore: number }>
    >(new Map())
    const nextRequestId = yield* Ref.make(1)
    const notices = yield* Ref.make<ReadonlyArray<SidebarNotice>>([])
    const firstFreshView = yield* Ref.make(0)

    yield* port.messages.pipe(
      Stream.mapEffect((raw) => decodeServerMessage(raw)),
      Stream.runForEach((message) => {
        switch (message._tag) {
          case "ViewUpdated":
            return Ref.update(views, (all) => [...all, message.view])
          case "CommandSettled":
            return Effect.flatMap(Ref.get(views), (received) =>
              Ref.update(outcomes, (all) =>
                new Map(all).set(message.requestId, {
                  outcome: message.outcome,
                  viewsBefore: received.length,
                }),
              ),
            )
          case "Notice":
            return Ref.update(notices, (all) => [...all, message])
          case "ShowPanel":
          case "CloseSidePanel":
            return Effect.void
        }
      }),
      Effect.forkScoped,
    )

    const send = (message: ClientMessage) =>
      Effect.flatMap(encodeClientMessage(message), (encoded) => port.post(encoded))

    yield* send({ _tag: "Subscribe", windowId })

    const viewWhere = (predicate: (view: SidebarView) => boolean) =>
      eventually(
        Effect.map(Effect.all([Ref.get(views), Ref.get(firstFreshView)]), ([all, first]) =>
          Array.findLast(all.slice(first), predicate),
        ),
      )

    const run = (command: SidebarCommand) =>
      Effect.gen(function* () {
        const requestId = RequestId.make(yield* Ref.getAndUpdate(nextRequestId, (n) => n + 1))
        yield* send({ _tag: "Run", requestId, command })
        const settled = yield* eventually(
          Effect.map(Ref.get(outcomes), (all) => Option.fromNullishOr(all.get(requestId))),
        )
        yield* Ref.set(firstFreshView, settled.viewsBefore)
        return settled.outcome
      })

    const noticeWhere = (predicate: (notice: string) => boolean) =>
      eventually(
        Effect.map(Ref.get(notices), (all) =>
          Array.findLast(
            all.map(({ message }) => message),
            predicate,
          ),
        ),
      )

    /** The latest notice the predicate holds for, with the tab it switches to, if any. */
    const fullNoticeWhere = (predicate: (notice: SidebarNotice) => boolean) =>
      eventually(Effect.map(Ref.get(notices), (all) => Array.findLast(all, predicate)))

    return { viewWhere, run, noticeWhere, fullNoticeWhere, receivedViews: Ref.get(views) }
  })

type SidebarNotice = Extract<ServerMessage, { readonly _tag: "Notice" }>

export const spaceNamed = (view: SidebarView, name: string): Option.Option<SpaceView> =>
  Array.findFirst(view.spaces, (space) => space.name === name)
