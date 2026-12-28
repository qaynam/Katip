import { describe, expect, it } from "@effect/vitest"
import { Array, Clock, Effect, Layer, Option, type Scope } from "effect"
import { FakeBrowser, type TabSeed } from "#platform/browser-testing"
import { themeOf } from "#modules/theme"
import { ClipboardRecorder } from "#platform/clipboard"
import { FakeScripting } from "#platform/scripting"
import { untoldUpdate } from "#modules/updates"
import { OperationTimeLimit } from "./program"
import {
  Alarms,
  Bookmarks,
  type BrowserTab,
  Storage,
  Tabs,
  TabId,
  type WindowId,
} from "#platform/browser"
import type {
  CommandOutcome,
  PinnedItemView,
  PinnedNodeView,
  SidebarView,
  SpaceView,
} from "#protocol"
import {
  backgroundTestLayer,
  backgroundTestLayerWith,
  eventually,
  openSidebar,
  spaceNamed,
  startBackground,
} from "./testing/background-harness"

const inBackground = <A, E>(
  effect: Effect.Effect<A, E, Layer.Success<typeof backgroundTestLayer> | Scope.Scope>,
) => effect.pipe(Effect.scoped, Effect.provide(backgroundTestLayer))

const temporaryTabsIn = (space: SpaceView) =>
  space.temporaryEntries.flatMap((entry) =>
    entry._tag === "TemporaryTab" ? [entry.tab] : [...entry.tabs],
  )

const temporaryTitles = (view: SidebarView, spaceName: string) =>
  Option.map(spaceNamed(view, spaceName), (space) => temporaryTabsIn(space).map((tab) => tab.title))

const pinnedItems = (view: SidebarView, spaceName: string): ReadonlyArray<PinnedItemView> =>
  Option.match(spaceNamed(view, spaceName), {
    onNone: () => [],
    onSome: (space) =>
      space.pinned._tag === "Available"
        ? space.pinned.nodes.filter((node) => node._tag === "PinnedItem")
        : [],
  })

const activeSpaceName = (view: SidebarView) =>
  Option.map(
    Array.findFirst(view.spaces, (space) => space.id === view.activeSpaceId),
    (space) => space.name,
  )

describe("startup", () => {
  it.live("with no Spaces, creates Home and puts the open tabs in it", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        const { windowId } = yield* fake.seedWindow({
          tabs: [
            { url: "https://a.example/", title: "A" },
            { url: "https://b.example/", title: "B" },
          ],
        })

        yield* startBackground
        const sidebar = yield* openSidebar(windowId)
        const view = yield* sidebar.viewWhere((v) =>
          Option.exists(temporaryTitles(v, "Home"), (titles) => titles.length === 2),
        )

        expect(view.spaces.map((space) => space.name)).toStrictEqual(["Home"])
      }),
    ),
  )

  it.live(
    "closing a Favorite right after a restart leaves the restore record for a tab opened later with the same URL",
    () =>
      inBackground(
        Effect.gen(function* () {
          const fake = yield* FakeBrowser
          yield* fake.seedStorage("local", {
            "katip/spaces": [
              { id: "home", name: "Home", color: "grey" },
              { id: "work", name: "Work", color: "blue" },
            ],
            "katip/restore-snapshot": [
              { url: "https://mail.example/", spaceId: "work", pinned: null, titleOverride: null },
            ],
          })
          const {
            windowId,
            tabIds: [favorite],
          } = yield* fake.seedWindow({
            tabs: [
              { url: "https://mail.example/", title: "Mail", pinned: true },
              { url: "https://home.example/", title: "Home page", active: true },
            ],
          })
          yield* startBackground
          const sidebar = yield* openSidebar(windowId)
          yield* sidebar.viewWhere((v) => v.spaces.length === 2)

          yield* (yield* Tabs).remove([favorite])
          yield* (yield* Tabs).create({ windowId, url: "https://mail.example/", active: false })
          const view = yield* sidebar.viewWhere((v) =>
            v.spaces.some((space) =>
              temporaryTabsIn(space).some((tab) => tab.url === "https://mail.example/"),
            ),
          )

          expect(
            temporaryTitles(view, "Work").pipe(Option.map((titles) => titles.length)),
          ).toStrictEqual(Option.some(1))
        }),
      ),
  )

  it.live("after a browser restart, tabs matching a recorded URL return to their Space", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        yield* fake.seedStorage("local", {
          "katip/spaces": [
            { id: "home", name: "Home", color: "grey" },
            { id: "work", name: "Work", color: "blue" },
          ],
          "katip/restore-snapshot": [
            { url: "https://work.example/", spaceId: "work", pinned: null, titleOverride: null },
          ],
        })
        const { windowId } = yield* fake.seedWindow({
          tabs: [
            { url: "https://home.example/", title: "Home page" },
            { url: "https://work.example/", title: "Work page" },
          ],
        })

        yield* startBackground
        const sidebar = yield* openSidebar(windowId)
        const view = yield* sidebar.viewWhere((v) =>
          Option.exists(temporaryTitles(v, "Work"), (titles) => titles.length === 1),
        )

        expect([temporaryTitles(view, "Home"), temporaryTitles(view, "Work")]).toStrictEqual([
          Option.some(["Home page"]),
          Option.some(["Work page"]),
        ])
      }),
    ),
  )
})

describe("quitting and restarting the browser", () => {
  it.live(
    "a tab pinned in a folder is open as the same pin after quitting and reopening",
    () =>
      inBackground(
        Effect.gen(function* () {
          const fake = yield* FakeBrowser
          const storage = yield* Storage
          const first = yield* fake.seedWindow({
            tabs: [
              { url: "https://mail.example/", title: "Mail" },
              { url: "https://other.example/", title: "Other" },
            ],
          })
          // Closing the first session's scope makes sure its background has stopped
          yield* Effect.scoped(
            Effect.gen(function* () {
              yield* startBackground
              const sidebar = yield* openSidebar(first.windowId)
              const initial = yield* sidebar.viewWhere((v) => v.spaces.length === 1)
              const folder = yield* sidebar.run({
                _tag: "CreateFolder",
                spaceId: initial.activeSpaceId,
                parentId: null,
              })
              const folderId = folder._tag === "Succeeded" ? folder.createdBookmarkId : null
              yield* sidebar.run({
                _tag: "PlaceTabInPinned",
                tabId: first.tabIds[0],
                placement: { spaceId: initial.activeSpaceId, parentId: folderId, index: 0 },
              })
              // The restore snapshot is saved after a delay, so wait until it is
              yield* Effect.sleep("1500 millis")

              yield* fake.closeWindow(first.windowId)
              yield* Effect.sleep("1500 millis")
            }),
          )
          yield* storage.session.remove("katip/workspace")
          yield* storage.session.remove("katip/restore-queue")
          const restored = yield* fake.seedWindow({
            tabs: [
              { url: "https://mail.example/", title: "Mail" },
              { url: "https://other.example/", title: "Other" },
            ],
          })
          yield* startBackground
          // The fake reuses the first start's connection channel, so a connection made before the
          // second background subscribes to it reaches no one. Real Chrome makes a channel on every
          // start and holds connections until the subscription, so it doesn't happen there
          yield* Effect.sleep("300 millis")
          const reopened = yield* openSidebar(restored.windowId)
          const view = yield* reopened.viewWhere((v) =>
            Option.exists(spaceNamed(v, "Home"), (space) => space.pinned._tag === "Available"),
          )
          const folderView = Option.getOrThrow(spaceNamed(view, "Home")).pinned
          const pins =
            folderView._tag === "Available"
              ? folderView.nodes.flatMap((node) =>
                  node._tag === "PinnedFolder" ? node.children : [],
                )
              : []

          expect(
            pins.map((pin) =>
              pin._tag === "PinnedItem" ? [pin.title, pin.openTab?.tab.tabId] : pin,
            ),
          ).toStrictEqual([["Mail", restored.tabIds[0]]])
        }),
      ),
    20_000,
  )
})

describe("Space commands", () => {
  it.live("creating a Space switches to it and opens a new tab in it", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        const { windowId } = yield* fake.seedWindow({ tabs: [{ url: "https://a.example/" }] })
        yield* startBackground
        const sidebar = yield* openSidebar(windowId)

        const outcome = yield* sidebar.run({ _tag: "CreateSpace", windowId })
        const view = yield* sidebar.viewWhere((v) =>
          Option.exists(spaceNamed(v, "Space 2"), (space) => temporaryTabsIn(space).length === 1),
        )

        expect([outcome._tag, activeSpaceName(view)]).toStrictEqual([
          "Succeeded",
          Option.some("Space 2"),
        ])
      }),
    ),
  )

  it.live(
    "deleting a Space moves its temporary tabs to a remaining Space instead of closing them",
    () =>
      inBackground(
        Effect.gen(function* () {
          const fake = yield* FakeBrowser
          const { windowId } = yield* fake.seedWindow({ tabs: [{ url: "https://a.example/" }] })
          yield* startBackground
          const sidebar = yield* openSidebar(windowId)
          yield* sidebar.run({ _tag: "CreateSpace", windowId })
          const created = yield* sidebar.viewWhere((v) => v.spaces.length === 2)
          const doomed = Option.getOrThrow(spaceNamed(created, "Space 2"))

          yield* sidebar.run({ _tag: "DeleteSpace", spaceId: doomed.id })
          const view = yield* sidebar.viewWhere((v) => v.spaces.length === 1)

          expect(
            Option.map(spaceNamed(view, "Home"), (s) => temporaryTabsIn(s).length),
          ).toStrictEqual(Option.some(2))
        }),
      ),
  )

  it.live(
    "changing the theme shows in the view, and a synced tab group takes the color closest to it",
    () =>
      inBackground(
        Effect.gen(function* () {
          const fake = yield* FakeBrowser
          yield* fake.seedStorage("sync", { "katip/settings": { syncTabGroups: true } })
          const { windowId } = yield* fake.seedWindow({ tabs: [{ url: "https://a.example/" }] })
          yield* startBackground
          const sidebar = yield* openSidebar(windowId)
          const before = yield* sidebar.viewWhere((v) => v.spaces.length === 1)
          const pink = themeOf([{ hue: 350, chroma: 0.7 }])

          yield* sidebar.run({ _tag: "SetSpaceTheme", spaceId: before.activeSpaceId, theme: pink })
          const view = yield* sidebar.viewWhere((v) => v.spaces[0]?.theme.colors[0]?.hue === 350)
          const groupColor = yield* eventually(
            Effect.map(fake.snapshot, (snapshot) =>
              Option.filter(
                Option.fromNullishOr(snapshot.groups[0]?.color),
                (color) => color === "pink",
              ),
            ),
          )

          expect([view.spaces[0]?.theme, groupColor]).toStrictEqual([pink, "pink"])
        }),
      ),
  )

  it.live("the last Space can't be deleted", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        const { windowId } = yield* fake.seedWindow({ tabs: [{ url: "https://a.example/" }] })
        yield* startBackground
        const sidebar = yield* openSidebar(windowId)
        const view = yield* sidebar.viewWhere((v) => v.spaces.length === 1)

        const outcome = yield* sidebar.run({ _tag: "DeleteSpace", spaceId: view.activeSpaceId })

        expect(outcome).toStrictEqual({ _tag: "Failed", reason: "The last Space can't be deleted" })
      }),
    ),
  )
})

describe("display language", () => {
  it.live(
    "with Spanish chosen, the first Space's name and the reason for a refusal are in Spanish",
    () =>
      inBackground(
        Effect.gen(function* () {
          const fake = yield* FakeBrowser
          yield* fake.seedStorage("sync", { "katip/settings": { locale: "es" } })
          const { windowId } = yield* fake.seedWindow({ tabs: [{ url: "https://a.example/" }] })
          yield* startBackground
          const sidebar = yield* openSidebar(windowId)
          const view = yield* sidebar.viewWhere((v) => v.spaces.length === 1)

          const outcome = yield* sidebar.run({ _tag: "DeleteSpace", spaceId: view.activeSpaceId })

          expect([view.spaces.map((space) => space.name), outcome]).toStrictEqual([
            ["Inicio"],
            { _tag: "Failed", reason: "No se puede eliminar el último espacio" },
          ])
        }),
      ),
  )

  it.live("with Spanish chosen, a new folder and a new Space get Spanish names", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        yield* fake.seedStorage("sync", { "katip/settings": { locale: "es" } })
        const { windowId } = yield* fake.seedWindow({ tabs: [{ url: "https://a.example/" }] })
        yield* startBackground
        const sidebar = yield* openSidebar(windowId)
        const home = (yield* sidebar.viewWhere((v) => v.spaces.length === 1)).activeSpaceId

        yield* sidebar.run({ _tag: "CreateFolder", spaceId: home, parentId: null })
        yield* sidebar.run({ _tag: "CreateSpace", windowId })
        const view = yield* sidebar.viewWhere((v) => v.spaces.length === 2)
        const folders = Option.match(spaceNamed(view, "Inicio"), {
          onNone: () => [],
          onSome: (space) =>
            space.pinned._tag === "Available" ? space.pinned.nodes.map((node) => node.title) : [],
        })

        expect([view.spaces.map((space) => space.name), folders]).toStrictEqual([
          ["Inicio", "Espacio 2"],
          ["Nueva carpeta"],
        ])
      }),
    ),
  )
})

describe("tabs", () => {
  it.live("a tab opened while a Space is active becomes a temporary tab of that Space", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        const { windowId } = yield* fake.seedWindow({ tabs: [{ url: "https://a.example/" }] })
        yield* startBackground
        const sidebar = yield* openSidebar(windowId)
        yield* sidebar.run({ _tag: "CreateSpace", windowId })
        yield* sidebar.viewWhere((v) => v.spaces.length === 2)

        yield* (yield* Tabs).create({ windowId, url: "https://new.example/", active: false })
        const view = yield* sidebar.viewWhere((v) =>
          Option.exists(spaceNamed(v, "Space 2"), (space) => temporaryTabsIn(space).length === 2),
        )

        expect(
          Option.map(spaceNamed(view, "Space 2"), (s) => temporaryTabsIn(s).map((t) => t.url)),
        ).toStrictEqual(Option.some(["https://new.example/", "chrome://newtab/"]))
      }),
    ),
  )

  it.live(
    "moving a Favorite to another window makes it a temporary tab of the Space shown in the destination window",
    () =>
      inBackground(
        Effect.gen(function* () {
          const fake = yield* FakeBrowser
          const {
            tabIds: [favorite],
          } = yield* fake.seedWindow({
            tabs: [{ url: "https://favorite.example/", pinned: true }, { active: true }],
          })
          const { windowId: destination } = yield* fake.seedWindow({ tabs: [{}], focused: true })
          yield* startBackground
          const sidebar = yield* openSidebar(destination)
          yield* sidebar.run({ _tag: "CreateSpace", windowId: destination })
          yield* sidebar.viewWhere((v) =>
            Option.exists(activeSpaceName(v), (name) => name === "Space 2"),
          )

          yield* (yield* Tabs).move([favorite], { windowId: destination, index: "end" })
          const view = yield* sidebar.viewWhere((v) =>
            v.spaces.some((space) =>
              temporaryTabsIn(space).some((tab) => tab.url === "https://favorite.example/"),
            ),
          )

          expect(
            view.spaces
              .filter((space) =>
                temporaryTabsIn(space).some((tab) => tab.url === "https://favorite.example/"),
              )
              .map((space) => space.name),
          ).toStrictEqual(["Space 2"])
        }),
      ),
  )

  it.live("closing a pinned tab leaves a closed pin", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        const { windowId, tabIds } = yield* fake.seedWindow({
          tabs: [{ url: "https://mail.example/", title: "Mail" }, { url: "https://b.example/" }],
        })
        yield* startBackground
        const sidebar = yield* openSidebar(windowId)
        yield* sidebar.viewWhere((v) => v.spaces.length === 1)

        yield* sidebar.run({ _tag: "PinTab", tabId: tabIds[0] })
        yield* sidebar.viewWhere((v) => pinnedItems(v, "Home").some((p) => p.openTab !== null))
        yield* sidebar.run({ _tag: "CloseTab", tabId: tabIds[0] })
        const view = yield* sidebar.viewWhere((v) =>
          pinnedItems(v, "Home").some((p) => p.openTab === null),
        )

        expect(pinnedItems(view, "Home").map((p) => [p.title, p.url, p.openTab])).toStrictEqual([
          ["Mail", "https://mail.example/", null],
        ])
      }),
    ),
  )

  it.live("opening a closed pin opens a tab bound to that pin", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        const { windowId, tabIds } = yield* fake.seedWindow({
          tabs: [{ url: "https://mail.example/", title: "Mail" }, { url: "https://b.example/" }],
        })
        yield* startBackground
        const sidebar = yield* openSidebar(windowId)
        yield* sidebar.viewWhere((v) => v.spaces.length === 1)
        yield* sidebar.run({ _tag: "PinTab", tabId: tabIds[0] })
        yield* sidebar.run({ _tag: "CloseTab", tabId: tabIds[0] })
        const closed = yield* sidebar.viewWhere((v) =>
          pinnedItems(v, "Home").some((p) => p.openTab === null),
        )
        const pin = Option.getOrThrow(Array.head(pinnedItems(closed, "Home")))

        yield* sidebar.run({ _tag: "OpenPinnedItem", windowId, bookmarkId: pin.bookmarkId })
        const view = yield* sidebar.viewWhere((v) =>
          pinnedItems(v, "Home").some((p) => p.openTab !== null),
        )

        expect({
          temporary: temporaryTitles(view, "Home").pipe(Option.map((titles) => titles.length)),
          openedUrl: pinnedItems(view, "Home")[0]?.openTab?.tab.url,
        }).toStrictEqual({ temporary: Option.some(1), openedUrl: "https://mail.example/" })
      }),
    ),
  )

  it.live("toggling the pin with the shortcut creates the bookmark, then removes it", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        const { windowId, tabIds } = yield* fake.seedWindow({
          tabs: [{ url: "https://a.example/", title: "A", active: true }],
        })
        yield* startBackground
        const sidebar = yield* openSidebar(windowId)
        yield* sidebar.viewWhere((v) => v.spaces.length === 1)
        const tab = yield* (yield* Tabs).get(tabIds[0])
        const toggle = fake.emit({
          _tag: "CommandTriggered",
          command: "quick-pin-toggle",
          tab: Option.some(tab),
        })
        const searchPin = Effect.map(
          (yield* Bookmarks).search({ url: "https://a.example/" }),
          (found) => found.length,
        )

        yield* toggle
        const pinned = yield* eventually(
          Effect.map(
            searchPin,
            Option.liftPredicate((n) => n === 1),
          ),
        )
        yield* toggle
        const unpinned = yield* eventually(
          Effect.map(
            searchPin,
            Option.liftPredicate((n) => n === 0),
          ),
        )

        expect([pinned, unpinned]).toStrictEqual([1, 0])
      }),
    ),
  )
})

describe("muting from the side panel", () => {
  it.live("mutes the tab, and unmutes it", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        const { windowId, tabIds } = yield* fake.seedWindow({
          tabs: [{ url: "https://a.example/" }],
        })
        yield* startBackground
        const sidebar = yield* openSidebar(windowId)
        yield* sidebar.viewWhere((v) => v.spaces.length === 1)
        const isMuted = Effect.map((yield* Tabs).get(tabIds[0]), (tab) => tab.muted)

        yield* sidebar.run({ _tag: "SetTabMuted", tabId: tabIds[0], muted: true })
        const afterMuting = yield* isMuted
        yield* sidebar.run({ _tag: "SetTabMuted", tabId: tabIds[0], muted: false })

        expect([afterMuting, yield* isMuted]).toStrictEqual([true, false])
      }),
    ),
  )
})

describe("tabs opened from another tab", () => {
  const temporaryUrls = (view: SidebarView) =>
    Option.map(spaceNamed(view, "Home"), (space) => temporaryTabsIn(space).map((tab) => tab.url))

  const showsTemporaryTabs = (count: number) => (view: SidebarView) =>
    Option.exists(temporaryUrls(view), (urls) => urls.length === count)

  const showNewTabsAtTheBottom = Storage.use((storage) =>
    storage.sync.set("katip/settings", { newTabsOnTop: false }),
  )

  it.live("a link opened from a temporary tab shows right below it", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        const { windowId, tabIds } = yield* fake.seedWindow({
          tabs: [
            { url: "https://a.example/" },
            { url: "https://b.example/" },
            { url: "https://c.example/" },
          ],
        })
        yield* startBackground
        const sidebar = yield* openSidebar(windowId)
        yield* sidebar.viewWhere(showsTemporaryTabs(3))

        yield* fake.openLink(tabIds[1], "https://link.example/")
        const view = yield* sidebar.viewWhere(showsTemporaryTabs(4))

        expect(temporaryUrls(view)).toStrictEqual(
          Option.some([
            "https://c.example/",
            "https://b.example/",
            "https://link.example/",
            "https://a.example/",
          ]),
        )
      }),
    ),
  )

  it.live(
    "links opened one after another from a temporary tab show right below it, the latest first",
    () =>
      inBackground(
        Effect.gen(function* () {
          const fake = yield* FakeBrowser
          const { windowId, tabIds } = yield* fake.seedWindow({
            tabs: [
              { url: "https://a.example/" },
              { url: "https://b.example/" },
              { url: "https://c.example/" },
            ],
          })
          yield* startBackground
          const sidebar = yield* openSidebar(windowId)
          yield* sidebar.viewWhere(showsTemporaryTabs(3))

          yield* fake.openLink(tabIds[1], "https://first.example/")
          yield* sidebar.viewWhere(showsTemporaryTabs(4))
          yield* fake.openLink(tabIds[1], "https://second.example/")
          const view = yield* sidebar.viewWhere(showsTemporaryTabs(5))

          expect(temporaryUrls(view)).toStrictEqual(
            Option.some([
              "https://c.example/",
              "https://b.example/",
              "https://second.example/",
              "https://first.example/",
              "https://a.example/",
            ]),
          )
        }),
      ),
  )

  it.live("a link opened from a pin shows at the top of the temporary tabs", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        const { windowId, tabIds } = yield* fake.seedWindow({
          tabs: [
            { url: "https://a.example/" },
            { url: "https://mail.example/" },
            { url: "https://b.example/" },
          ],
        })
        yield* startBackground
        const sidebar = yield* openSidebar(windowId)
        yield* sidebar.viewWhere(showsTemporaryTabs(3))
        yield* sidebar.run({ _tag: "PinTab", tabId: tabIds[1] })
        yield* sidebar.viewWhere(showsTemporaryTabs(2))

        yield* fake.openLink(tabIds[1], "https://link.example/")
        const view = yield* sidebar.viewWhere(showsTemporaryTabs(3))

        expect(temporaryUrls(view)).toStrictEqual(
          Option.some(["https://link.example/", "https://b.example/", "https://a.example/"]),
        )
      }),
    ),
  )

  it.live(
    "with new tabs shown at the bottom, a link opened from a temporary tab still shows right below it",
    () =>
      inBackground(
        Effect.gen(function* () {
          const fake = yield* FakeBrowser
          const { windowId, tabIds } = yield* fake.seedWindow({
            tabs: [
              { url: "https://a.example/" },
              { url: "https://b.example/" },
              { url: "https://c.example/" },
            ],
          })
          yield* showNewTabsAtTheBottom
          yield* startBackground
          const sidebar = yield* openSidebar(windowId)
          yield* sidebar.viewWhere(showsTemporaryTabs(3))

          yield* fake.openLink(tabIds[1], "https://first.example/")
          yield* sidebar.viewWhere(showsTemporaryTabs(4))
          yield* fake.openLink(tabIds[1], "https://second.example/")
          const view = yield* sidebar.viewWhere(showsTemporaryTabs(5))

          expect(temporaryUrls(view)).toStrictEqual(
            Option.some([
              "https://a.example/",
              "https://b.example/",
              "https://second.example/",
              "https://first.example/",
              "https://c.example/",
            ]),
          )
        }),
      ),
  )

  it.live(
    "with new tabs shown at the bottom, a link opened from a pin still shows at the top",
    () =>
      inBackground(
        Effect.gen(function* () {
          const fake = yield* FakeBrowser
          const { windowId, tabIds } = yield* fake.seedWindow({
            tabs: [
              { url: "https://a.example/" },
              { url: "https://mail.example/" },
              { url: "https://b.example/" },
            ],
          })
          yield* showNewTabsAtTheBottom
          yield* startBackground
          const sidebar = yield* openSidebar(windowId)
          yield* sidebar.viewWhere(showsTemporaryTabs(3))
          yield* sidebar.run({ _tag: "PinTab", tabId: tabIds[1] })
          yield* sidebar.viewWhere(showsTemporaryTabs(2))

          yield* fake.openLink(tabIds[1], "https://link.example/")
          const view = yield* sidebar.viewWhere(showsTemporaryTabs(3))

          expect(temporaryUrls(view)).toStrictEqual(
            Option.some(["https://link.example/", "https://a.example/", "https://b.example/"]),
          )
        }),
      ),
  )

  it.live("a new tab page Chrome opens with an opener stays where new tabs show", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        const { windowId, tabIds } = yield* fake.seedWindow({
          tabs: [{ url: "https://a.example/" }, { url: "https://b.example/" }],
        })
        yield* startBackground
        const sidebar = yield* openSidebar(windowId)
        yield* sidebar.viewWhere(showsTemporaryTabs(2))

        yield* (yield* Tabs).create({ windowId, url: "chrome://newtab/", openerTabId: tabIds[0] })
        const view = yield* sidebar.viewWhere(showsTemporaryTabs(3))

        expect(temporaryUrls(view)).toStrictEqual(
          Option.some(["chrome://newtab/", "https://b.example/", "https://a.example/"]),
        )
      }),
    ),
  )
})

describe("a new tab shows in its place from the first view that lists it", () => {
  const temporaryTabIds = (view: SidebarView) =>
    Option.match(spaceNamed(view, "Home"), {
      onNone: (): ReadonlyArray<TabId> => [],
      onSome: (space) => temporaryTabsIn(space).map((tab) => tab.tabId),
    })

  const listsUrl = (url: string) => (view: SidebarView) =>
    Option.exists(spaceNamed(view, "Home"), (space) =>
      temporaryTabsIn(space).some((tab) => tab.url === url),
    )

  /** Each order the views list the temporary tabs in while `tabId` is among them, once. */
  const ordersListing = (views: ReadonlyArray<SidebarView>, tabId: TabId) =>
    Array.dedupe(views.map(temporaryTabIds).filter((ids) => ids.includes(tabId)))

  /**
   * Starts the background with temporary tabs a, b and c in that index order, and opens a side
   * panel. `viewsBefore` counts the views it received by then.
   */
  const startWithTemporaryTabs = (newTabsOnTop: boolean) =>
    Effect.gen(function* () {
      const fake = yield* FakeBrowser
      const { windowId, tabIds } = yield* fake.seedWindow({
        tabs: [
          { url: "https://a.example/" },
          { url: "https://b.example/", active: true },
          { url: "https://c.example/" },
        ],
      })
      yield* Storage.use((storage) => storage.sync.set("katip/settings", { newTabsOnTop }))
      yield* startBackground
      const sidebar = yield* openSidebar(windowId)
      yield* sidebar.viewWhere((view) => temporaryTabIds(view).length === 3)
      const viewsBefore = (yield* sidebar.receivedViews).length
      return { windowId, tabIds, sidebar, viewsBefore }
    })

  const bothWays = [{ newTabsOnTop: true }, { newTabsOnTop: false }]

  it.live.each(bothWays)(
    "a link from a temporary tab lists right below it, even before its URL arrives (newTabsOnTop: $newTabsOnTop)",
    ({ newTabsOnTop }) =>
      inBackground(
        Effect.gen(function* () {
          const fake = yield* FakeBrowser
          const {
            tabIds: [a, b, c],
            sidebar,
            viewsBefore,
          } = yield* startWithTemporaryTabs(newTabsOnTop)

          const link = yield* fake.openLinkBeforeLoading(b, { active: true })
          yield* sidebar.viewWhere((view) => temporaryTabIds(view).includes(link))
          yield* fake.updatePage(link, { url: "https://link.example/", status: "loading" })
          yield* sidebar.viewWhere(listsUrl("https://link.example/"))

          expect(
            ordersListing((yield* sidebar.receivedViews).slice(viewsBefore), link),
          ).toStrictEqual([newTabsOnTop ? [c, b, link, a] : [a, b, link, c]])
        }),
      ),
  )

  it.live.each(bothWays)(
    "a link from a pin lists at the top of the temporary tabs, even before its URL arrives (newTabsOnTop: $newTabsOnTop)",
    ({ newTabsOnTop }) =>
      inBackground(
        Effect.gen(function* () {
          const fake = yield* FakeBrowser
          const {
            tabIds: [a, pin, c],
            sidebar,
          } = yield* startWithTemporaryTabs(newTabsOnTop)
          yield* sidebar.run({ _tag: "PinTab", tabId: pin })
          yield* sidebar.viewWhere((view) => temporaryTabIds(view).length === 2)
          const viewsBefore = (yield* sidebar.receivedViews).length

          const link = yield* fake.openLinkBeforeLoading(pin, { active: true })
          yield* sidebar.viewWhere((view) => temporaryTabIds(view).includes(link))
          yield* fake.updatePage(link, { url: "https://link.example/", status: "loading" })
          yield* sidebar.viewWhere(listsUrl("https://link.example/"))

          expect(
            ordersListing((yield* sidebar.receivedViews).slice(viewsBefore), link),
          ).toStrictEqual([newTabsOnTop ? [link, c, a] : [link, a, c]])
        }),
      ),
  )

  it.live("a link whose tab Chrome won't move still lists, where Chrome opened it", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        const {
          tabIds: [a, b, c],
          sidebar,
        } = yield* startWithTemporaryTabs(true)
        yield* fake.failNext("tabs.move")

        const link = yield* fake.openLinkBeforeLoading(b)
        const view = yield* sidebar.viewWhere((v) => temporaryTabIds(v).includes(link))

        expect(temporaryTabIds(view)).toStrictEqual([c, link, b, a])
      }),
    ),
  )

  it.live.each(bothWays)(
    "a link opened in the background with its URL already known lists right below its tab (newTabsOnTop: $newTabsOnTop)",
    ({ newTabsOnTop }) =>
      inBackground(
        Effect.gen(function* () {
          const {
            windowId,
            tabIds: [a, b, c],
            sidebar,
            viewsBefore,
          } = yield* startWithTemporaryTabs(newTabsOnTop)

          const link = yield* (yield* Tabs).create({
            windowId,
            url: "https://link.example/",
            openerTabId: b,
            active: false,
          })
          yield* sidebar.viewWhere(listsUrl("https://link.example/"))

          expect(
            ordersListing((yield* sidebar.receivedViews).slice(viewsBefore), link.id),
          ).toStrictEqual([newTabsOnTop ? [c, b, link.id, a] : [a, b, link.id, c]])
        }),
      ),
  )

  it.live.each(bothWays)(
    "a tab from the New Tab row lists where new tabs show (newTabsOnTop: $newTabsOnTop)",
    ({ newTabsOnTop }) =>
      inBackground(
        Effect.gen(function* () {
          const {
            windowId,
            tabIds: [a, b, c],
            sidebar,
            viewsBefore,
          } = yield* startWithTemporaryTabs(newTabsOnTop)

          yield* sidebar.run({ _tag: "OpenNewTab", windowId })
          const view = yield* sidebar.viewWhere((v) => temporaryTabIds(v).length === 4)
          const opened = temporaryTabIds(view).find((id) => ![a, b, c].includes(id)) as TabId

          expect(
            ordersListing((yield* sidebar.receivedViews).slice(viewsBefore), opened),
          ).toStrictEqual([newTabsOnTop ? [opened, c, b, a] : [a, b, c, opened]])
        }),
      ),
  )

  it.live.each([
    { newTabsOnTop: true, opener: "no opener" },
    { newTabsOnTop: false, opener: "no opener" },
    { newTabsOnTop: true, opener: "the active tab as its opener" },
    { newTabsOnTop: false, opener: "the active tab as its opener" },
  ])(
    "a new tab page opened with $opener lists where new tabs show (newTabsOnTop: $newTabsOnTop)",
    ({ newTabsOnTop, opener }) =>
      inBackground(
        Effect.gen(function* () {
          const {
            windowId,
            tabIds: [a, b, c],
            sidebar,
            viewsBefore,
          } = yield* startWithTemporaryTabs(newTabsOnTop)

          const opened = yield* (yield* Tabs).create({
            windowId,
            url: "chrome://newtab/",
            ...(opener === "no opener" ? {} : { openerTabId: b }),
          })
          yield* sidebar.viewWhere(listsUrl("chrome://newtab/"))

          expect(
            ordersListing((yield* sidebar.receivedViews).slice(viewsBefore), opened.id),
          ).toStrictEqual([newTabsOnTop ? [opened.id, c, b, a] : [a, b, c, opened.id]])
        }),
      ),
  )
})

describe("split view", () => {
  const entriesShape = (view: SidebarView) =>
    Option.match(spaceNamed(view, "Home"), {
      onNone: () => [],
      onSome: (space) =>
        space.temporaryEntries.map((entry) =>
          entry._tag === "TemporaryTab" ? entry.tab.title : entry.tabs.map((tab) => tab.title),
        ),
    })

  const pinnedSplits = (view: SidebarView) =>
    Option.match(spaceNamed(view, "Home"), {
      onNone: () => [],
      onSome: (space) =>
        space.pinned._tag === "Available"
          ? space.pinned.nodes.filter((node) => node._tag === "PinnedSplit")
          : [],
    })

  const splitIdIn = (view: SidebarView) =>
    Option.getOrThrow(
      Array.findFirst(Option.getOrThrow(spaceNamed(view, "Home")).temporaryEntries, (entry) =>
        entry._tag === "TemporarySplit" ? Option.some(entry.splitViewId) : Option.none(),
      ),
    )

  const seedThreeTabs = Effect.gen(function* () {
    const fake = yield* FakeBrowser
    return yield* fake.seedWindow({
      tabs: [
        { url: "https://a.example/", title: "A" },
        { url: "https://b.example/", title: "B" },
        { url: "https://c.example/", title: "C" },
      ],
    })
  })

  it.live(
    "dropping a tab onto another makes a split view, shown as one row in left-right order",
    () =>
      inBackground(
        Effect.gen(function* () {
          const { windowId, tabIds } = yield* seedThreeTabs
          yield* startBackground
          const sidebar = yield* openSidebar(windowId)
          yield* sidebar.viewWhere((v) => v.spaces.length === 1)

          const outcome = yield* sidebar.run({
            _tag: "SplitTabs",
            tabId: tabIds[2],
            withTabId: tabIds[0],
            side: "Right",
          })
          const view = yield* sidebar.viewWhere((v) => entriesShape(v).length === 2)

          // New tabs are shown on top by default, so the rows are in the reverse of Chrome's order
          expect([outcome._tag, entriesShape(view)]).toStrictEqual(["Succeeded", ["B", ["A", "C"]]])
        }),
      ),
  )

  it.live("a tab dropped on the left of another goes on the left of the split view", () =>
    inBackground(
      Effect.gen(function* () {
        const { windowId, tabIds } = yield* seedThreeTabs
        yield* startBackground
        const sidebar = yield* openSidebar(windowId)
        yield* sidebar.viewWhere((v) => v.spaces.length === 1)

        const outcome = yield* sidebar.run({
          _tag: "SplitTabs",
          tabId: tabIds[2],
          withTabId: tabIds[0],
          side: "Left",
        })
        const view = yield* sidebar.viewWhere((v) => entriesShape(v).length === 2)

        expect([outcome._tag, entriesShape(view)]).toStrictEqual(["Succeeded", ["B", ["C", "A"]]])
      }),
    ),
  )

  describe("letting a tab go over the page", () => {
    // The fake's window is 1280 px wide at the left of the screen, with a 300 px side panel on its
    // right, so the page spans x = 0 to 980
    const letGoOverPage = (tabId: TabId, windowId: WindowId, x: number) =>
      ({
        _tag: "SplitWithShownTab",
        tabId,
        windowId,
        x,
        y: 400,
        panelLeft: 980,
        panelRight: 1280,
      }) as const

    it.live("on the left of the page, splits it to the left of the shown tab", () =>
      inBackground(
        Effect.gen(function* () {
          const { windowId, tabIds } = yield* seedThreeTabs
          yield* startBackground
          const sidebar = yield* openSidebar(windowId)
          yield* sidebar.viewWhere((v) => entriesShape(v).length === 3)

          const outcome = yield* sidebar.run(letGoOverPage(tabIds[2], windowId, 100))
          const view = yield* sidebar.viewWhere((v) => entriesShape(v).length === 2)

          expect([outcome._tag, entriesShape(view)]).toStrictEqual(["Succeeded", ["B", ["C", "A"]]])
        }),
      ),
    )

    it.live("on the right of the page, splits it to the right of the shown tab", () =>
      inBackground(
        Effect.gen(function* () {
          const { windowId, tabIds } = yield* seedThreeTabs
          yield* startBackground
          const sidebar = yield* openSidebar(windowId)
          yield* sidebar.viewWhere((v) => entriesShape(v).length === 3)

          const outcome = yield* sidebar.run(letGoOverPage(tabIds[2], windowId, 900))
          const view = yield* sidebar.viewWhere((v) => entriesShape(v).length === 2)

          expect([outcome._tag, entriesShape(view)]).toStrictEqual(["Succeeded", ["B", ["A", "C"]]])
        }),
      ),
    )

    it.live("in the middle of the page, splits nothing", () =>
      inBackground(
        Effect.gen(function* () {
          const { windowId, tabIds } = yield* seedThreeTabs
          yield* startBackground
          const sidebar = yield* openSidebar(windowId)
          yield* sidebar.viewWhere((v) => entriesShape(v).length === 3)

          const outcome = yield* sidebar.run(letGoOverPage(tabIds[2], windowId, 490))
          const anySplit = (yield* (yield* Tabs).query({ windowId })).some((tab) =>
            Option.isSome(tab.splitViewId),
          )

          expect([outcome._tag, anySplit]).toStrictEqual(["Succeeded", false])
        }),
      ),
    )

    it.live("with the shown tab itself, splits nothing", () =>
      inBackground(
        Effect.gen(function* () {
          const { windowId, tabIds } = yield* seedThreeTabs
          yield* startBackground
          const sidebar = yield* openSidebar(windowId)
          yield* sidebar.viewWhere((v) => entriesShape(v).length === 3)

          const outcome = yield* sidebar.run(letGoOverPage(tabIds[0], windowId, 100))
          const anySplit = (yield* (yield* Tabs).query({ windowId })).some((tab) =>
            Option.isSome(tab.splitViewId),
          )

          expect([outcome._tag, anySplit]).toStrictEqual(["Succeeded", false])
        }),
      ),
    )
  })

  it.live(
    "dropping while another tab is shown brings the dragged tab to the front, so the split view shows",
    () =>
      inBackground(
        Effect.gen(function* () {
          const fake = yield* FakeBrowser
          const { windowId, tabIds } = yield* fake.seedWindow({
            tabs: [
              { url: "https://a.example/", title: "A" },
              { url: "https://b.example/", title: "B", active: true },
              { url: "https://c.example/", title: "C" },
            ],
          })
          yield* startBackground
          const sidebar = yield* openSidebar(windowId)
          yield* sidebar.viewWhere((v) => v.spaces.length === 1)

          yield* sidebar.run({
            _tag: "SplitTabs",
            tabId: tabIds[2],
            withTabId: tabIds[0],
            side: "Right",
          })
          const dragged = yield* (yield* Tabs).get(tabIds[2])

          expect([dragged.active, Option.isSome(dragged.splitViewId)]).toStrictEqual([true, true])
        }),
      ),
  )

  it.live(
    "reversing a split view swaps its tabs, which stay split, with the one in front still in front",
    () =>
      inBackground(
        Effect.gen(function* () {
          const { windowId, tabIds } = yield* seedThreeTabs
          yield* startBackground
          const sidebar = yield* openSidebar(windowId)
          yield* sidebar.viewWhere((v) => v.spaces.length === 1)
          yield* sidebar.run({
            _tag: "SplitTabs",
            tabId: tabIds[2],
            withTabId: tabIds[0],
            side: "Right",
          })
          const split = yield* sidebar.viewWhere((v) => entriesShape(v).length === 2)

          const outcome = yield* sidebar.run({
            _tag: "ReverseSplit",
            splitViewId: splitIdIn(split),
          })
          const view = yield* sidebar.viewWhere((v) =>
            entriesShape(v).some((entry) => typeof entry !== "string" && entry[0] === "C"),
          )
          const shown = yield* (yield* Tabs).get(tabIds[2])

          expect([outcome._tag, entriesShape(view), shown.active]).toStrictEqual([
            "Succeeded",
            ["B", ["C", "A"]],
            true,
          ])
        }),
      ),
  )

  it.live("separating a split view turns it back into two single rows", () =>
    inBackground(
      Effect.gen(function* () {
        const { windowId, tabIds } = yield* seedThreeTabs
        yield* startBackground
        const sidebar = yield* openSidebar(windowId)
        yield* sidebar.viewWhere((v) => v.spaces.length === 1)
        yield* sidebar.run({
          _tag: "SplitTabs",
          tabId: tabIds[1],
          withTabId: tabIds[0],
          side: "Right",
        })
        const split = yield* sidebar.viewWhere((v) => entriesShape(v).length === 2)

        yield* sidebar.run({
          _tag: "Unsplit",
          splitViewId: splitIdIn(split),
        })
        const view = yield* sidebar.viewWhere((v) => entriesShape(v).length === 3)

        expect(entriesShape(view)).toStrictEqual(["C", "B", "A"])
      }),
    ),
  )

  it.live("pinning a split view makes a split pin, which stays when its tabs close", () =>
    inBackground(
      Effect.gen(function* () {
        const { windowId, tabIds } = yield* seedThreeTabs
        yield* startBackground
        const sidebar = yield* openSidebar(windowId)
        const initial = yield* sidebar.viewWhere((v) => v.spaces.length === 1)
        yield* sidebar.run({
          _tag: "SplitTabs",
          tabId: tabIds[1],
          withTabId: tabIds[0],
          side: "Right",
        })
        const split = yield* sidebar.viewWhere((v) => entriesShape(v).length === 2)

        yield* sidebar.run({
          _tag: "PlaceSplitInPinned",
          splitViewId: splitIdIn(split),
          placement: { spaceId: initial.activeSpaceId, parentId: null, index: 0 },
        })
        yield* sidebar.viewWhere((v) => pinnedSplits(v).length === 1)
        yield* sidebar.run({ _tag: "CloseTab", tabId: tabIds[0] })
        yield* sidebar.run({ _tag: "CloseTab", tabId: tabIds[1] })
        const view = yield* sidebar.viewWhere((v) =>
          pinnedSplits(v).some((pin) => pin.items.every((item) => item.openTab === null)),
        )

        expect(
          pinnedSplits(view).map((pin) => [pin.title, pin.items.map((item) => item.title)]),
        ).toStrictEqual([["A | B", ["A", "B"]]])
      }),
    ),
  )

  it.live(
    "pinning one tab of a split view (from the shortcut or Spotlight) makes a split pin of both tabs",
    () =>
      inBackground(
        Effect.gen(function* () {
          const { windowId, tabIds } = yield* seedThreeTabs
          yield* startBackground
          const sidebar = yield* openSidebar(windowId)
          yield* sidebar.viewWhere((v) => v.spaces.length === 1)
          yield* sidebar.run({
            _tag: "SplitTabs",
            tabId: tabIds[1],
            withTabId: tabIds[0],
            side: "Right",
          })
          yield* sidebar.viewWhere((v) => entriesShape(v).length === 2)

          yield* sidebar.run({ _tag: "PinTab", tabId: tabIds[0] })
          const view = yield* sidebar.viewWhere((v) => pinnedSplits(v).length === 1)

          expect({
            pins: pinnedSplits(view).map((pin) => pin.items.map((item) => item.title)),
            temporary: entriesShape(view),
          }).toStrictEqual({ pins: [["A", "B"]], temporary: ["C"] })
        }),
      ),
  )

  it.live("opening a closed split pin opens both tabs side by side in a split view", () =>
    inBackground(
      Effect.gen(function* () {
        const { windowId, tabIds } = yield* seedThreeTabs
        yield* startBackground
        const sidebar = yield* openSidebar(windowId)
        const initial = yield* sidebar.viewWhere((v) => v.spaces.length === 1)
        yield* sidebar.run({
          _tag: "SplitTabs",
          tabId: tabIds[1],
          withTabId: tabIds[0],
          side: "Right",
        })
        const split = yield* sidebar.viewWhere((v) => entriesShape(v).length === 2)
        yield* sidebar.run({
          _tag: "PlaceSplitInPinned",
          splitViewId: splitIdIn(split),
          placement: { spaceId: initial.activeSpaceId, parentId: null, index: 0 },
        })
        yield* sidebar.run({ _tag: "CloseTab", tabId: tabIds[0] })
        yield* sidebar.run({ _tag: "CloseTab", tabId: tabIds[1] })
        const closed = yield* sidebar.viewWhere((v) =>
          pinnedSplits(v).some((pin) => pin.items.every((item) => item.openTab === null)),
        )
        const pin = Option.getOrThrow(Array.head(pinnedSplits(closed)))

        yield* sidebar.run({ _tag: "OpenPinnedItem", windowId, bookmarkId: pin.bookmarkId })
        const view = yield* sidebar.viewWhere((v) =>
          pinnedSplits(v).some((p) => p.items.every((item) => item.openTab !== null)),
        )
        const reopened = Option.getOrThrow(Array.head(pinnedSplits(view)))
        const [left, right] = reopened.items.map((item) => item.openTab?.tab.splitViewId ?? null)

        expect([left !== null, left === right]).toStrictEqual([true, true])
      }),
    ),
  )
})

describe("moving folders", () => {
  const pinnedNodesOf = (view: SidebarView, spaceName: string): ReadonlyArray<PinnedNodeView> =>
    Option.match(spaceNamed(view, spaceName), {
      onNone: () => [],
      onSome: (space) => (space.pinned._tag === "Available" ? space.pinned.nodes : []),
    })

  const createdIdOf = (outcome: CommandOutcome) =>
    outcome._tag === "Succeeded" && outcome.createdBookmarkId !== null
      ? Effect.succeed(outcome.createdBookmarkId)
      : Effect.die(new Error("couldn't create the folder"))

  it.live(
    "moving a folder into a folder of another Space moves the open tabs of its pins to that Space too",
    () =>
      inBackground(
        Effect.gen(function* () {
          const fake = yield* FakeBrowser
          const { windowId, tabIds } = yield* fake.seedWindow({
            tabs: [{ url: "https://mail.example/", title: "Mail" }, { url: "https://b.example/" }],
          })
          yield* startBackground
          const sidebar = yield* openSidebar(windowId)
          const home = (yield* sidebar.viewWhere((v) => v.spaces.length === 1)).activeSpaceId
          const folderId = yield* createdIdOf(
            yield* sidebar.run({ _tag: "CreateFolder", spaceId: home, parentId: null }),
          )
          yield* sidebar.run({
            _tag: "PlaceTabInPinned",
            tabId: tabIds[0],
            placement: { spaceId: home, parentId: folderId, index: 0 },
          })
          yield* sidebar.run({ _tag: "CreateSpace", windowId })
          const work = Option.getOrThrow(
            spaceNamed(yield* sidebar.viewWhere((v) => v.spaces.length === 2), "Space 2"),
          ).id
          const targetId = yield* createdIdOf(
            yield* sidebar.run({ _tag: "CreateFolder", spaceId: work, parentId: null }),
          )

          const outcome = yield* sidebar.run({
            _tag: "MovePinnedItem",
            bookmarkId: folderId,
            placement: { spaceId: work, parentId: targetId, index: 0 },
          })
          const openPinsInMovedFolder = (view: SidebarView) =>
            pinnedNodesOf(view, "Space 2").flatMap((target) =>
              target._tag === "PinnedFolder"
                ? target.children.flatMap((moved) =>
                    moved._tag === "PinnedFolder"
                      ? moved.children.flatMap((pin) =>
                          pin._tag === "PinnedItem" && pin.openTab !== null
                            ? [[pin.title, pin.openTab.tab.tabId] as const]
                            : [],
                        )
                      : [],
                  )
                : [],
            )
          const view = yield* sidebar.viewWhere((v) => openPinsInMovedFolder(v).length > 0)

          expect({
            outcome: outcome._tag,
            moved: openPinsInMovedFolder(view),
            leftInHome: pinnedNodesOf(view, "Home").length,
          }).toStrictEqual({
            outcome: "Succeeded",
            moved: [["Mail", tabIds[0]]],
            leftInHome: 0,
          })
        }),
      ),
  )

  it.live(
    "moving a folder that holds folders beyond the depth limit is refused with a reason",
    () =>
      inBackground(
        Effect.gen(function* () {
          const fake = yield* FakeBrowser
          const { windowId } = yield* fake.seedWindow({ tabs: [{ url: "https://a.example/" }] })
          yield* startBackground
          const sidebar = yield* openSidebar(windowId)
          const home = (yield* sidebar.viewWhere((v) => v.spaces.length === 1)).activeSpaceId
          const outer = yield* createdIdOf(
            yield* sidebar.run({ _tag: "CreateFolder", spaceId: home, parentId: null }),
          )
          yield* sidebar.run({ _tag: "CreateFolder", spaceId: home, parentId: outer })
          const target = yield* createdIdOf(
            yield* sidebar.run({ _tag: "CreateFolder", spaceId: home, parentId: null }),
          )

          const outcome = yield* sidebar.run({
            _tag: "MovePinnedItem",
            bookmarkId: outer,
            placement: { spaceId: home, parentId: target, index: 0 },
          })

          expect(outcome).toStrictEqual({
            _tag: "Failed",
            reason: "It can't be moved any deeper",
          })
        }),
      ),
  )

  it.live("moving a folder into a folder inside itself is refused with a reason", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        const { windowId } = yield* fake.seedWindow({ tabs: [{ url: "https://a.example/" }] })
        yield* startBackground
        const sidebar = yield* openSidebar(windowId)
        const home = (yield* sidebar.viewWhere((v) => v.spaces.length === 1)).activeSpaceId
        const outer = yield* createdIdOf(
          yield* sidebar.run({ _tag: "CreateFolder", spaceId: home, parentId: null }),
        )
        const inner = yield* createdIdOf(
          yield* sidebar.run({ _tag: "CreateFolder", spaceId: home, parentId: outer }),
        )

        const outcome = yield* sidebar.run({
          _tag: "MovePinnedItem",
          bookmarkId: outer,
          placement: { spaceId: home, parentId: inner, index: 0 },
        })

        expect(outcome).toStrictEqual({
          _tag: "Failed",
          reason: "A folder can't be moved into itself",
        })
      }),
    ),
  )
})

describe("folder icons", () => {
  const homeFolders = (view: SidebarView) =>
    Option.match(spaceNamed(view, "Home"), {
      onNone: () => [],
      onSome: (space) =>
        space.pinned._tag === "Available"
          ? space.pinned.nodes.filter((node) => node._tag === "PinnedFolder")
          : [],
    })

  const createFolderIn = (sidebar: Effect.Success<ReturnType<typeof openSidebar>>) =>
    Effect.gen(function* () {
      const home = (yield* sidebar.viewWhere((v) => v.spaces.length === 1)).activeSpaceId
      const outcome = yield* sidebar.run({ _tag: "CreateFolder", spaceId: home, parentId: null })
      return outcome._tag === "Succeeded" && outcome.createdBookmarkId !== null
        ? outcome.createdBookmarkId
        : yield* Effect.die(new Error("couldn't create the folder"))
    })

  it.live("the icon chosen for a folder shows on the folder in the view", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        const { windowId } = yield* fake.seedWindow({ tabs: [{ url: "https://a.example/" }] })
        yield* startBackground
        const sidebar = yield* openSidebar(windowId)
        const folderId = yield* createFolderIn(sidebar)

        yield* sidebar.run({ _tag: "SetFolderIcon", bookmarkId: folderId, icon: "planet" })
        const view = yield* sidebar.viewWhere((v) =>
          homeFolders(v).some((folder) => folder.icon !== null),
        )

        expect(homeFolders(view).map((folder) => folder.icon)).toStrictEqual(["planet"])
      }),
    ),
  )

  it.live("a folder whose icon was removed has no icon in the view", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        const { windowId } = yield* fake.seedWindow({ tabs: [{ url: "https://a.example/" }] })
        yield* startBackground
        const sidebar = yield* openSidebar(windowId)
        const folderId = yield* createFolderIn(sidebar)
        yield* sidebar.run({ _tag: "SetFolderIcon", bookmarkId: folderId, icon: "planet" })
        yield* sidebar.viewWhere((v) => homeFolders(v).some((folder) => folder.icon !== null))

        yield* sidebar.run({ _tag: "SetFolderIcon", bookmarkId: folderId, icon: null })
        const view = yield* sidebar.viewWhere((v) =>
          homeFolders(v).every((folder) => folder.icon === null),
        )

        expect(homeFolders(view).map((folder) => folder.icon)).toStrictEqual([null])
      }),
    ),
  )

  it.live("setting an icon on a pin that isn't a folder is refused with a reason", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        const { windowId, tabIds } = yield* fake.seedWindow({
          tabs: [{ url: "https://mail.example/" }, { url: "https://b.example/" }],
        })
        yield* startBackground
        const sidebar = yield* openSidebar(windowId)
        yield* sidebar.viewWhere((v) => v.spaces.length === 1)
        yield* sidebar.run({ _tag: "PinTab", tabId: tabIds[0] })
        const pinned = yield* sidebar.viewWhere((v) => pinnedItems(v, "Home").length === 1)
        const pin = Option.getOrThrow(Array.head(pinnedItems(pinned, "Home")))

        const outcome = yield* sidebar.run({
          _tag: "SetFolderIcon",
          bookmarkId: pin.bookmarkId,
          icon: "star",
        })

        expect(outcome).toStrictEqual({ _tag: "Failed", reason: "Folder not found" })
      }),
    ),
  )
})

describe("when a Chrome API doesn't respond", () => {
  it.live("an operation past the time limit is cut off, and later operations still run", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        const { windowId, tabIds } = yield* fake.seedWindow({
          tabs: [{ url: "https://a.example/" }, { url: "https://b.example/" }],
        })
        const createSplitNeverReturns = Layer.effect(
          Tabs,
          Tabs.useSync((tabs) => Tabs.of({ ...tabs, createSplit: () => Effect.never })),
        )
        yield* startBackground.pipe(
          Effect.provide(createSplitNeverReturns),
          Effect.provideService(OperationTimeLimit, "200 millis"),
        )
        const sidebar = yield* openSidebar(windowId)
        yield* sidebar.viewWhere((v) => v.spaces.length === 1)

        const split = yield* sidebar.run({
          _tag: "SplitTabs",
          tabId: tabIds[1],
          withTabId: tabIds[0],
          side: "Right",
        })
        const activate = yield* sidebar.run({ _tag: "ActivateTab", tabId: tabIds[1] })

        expect([split, activate._tag]).toStrictEqual([
          { _tag: "Failed", reason: "Didn't finish in time" },
          "Succeeded",
        ])
      }),
    ),
  )
})

describe("Chrome without the split view API", () => {
  it.live("the view says splitting isn't possible, and splitting is refused with a reason", () =>
    Effect.gen(function* () {
      const fake = yield* FakeBrowser
      const { windowId, tabIds } = yield* fake.seedWindow({
        tabs: [{ url: "https://a.example/" }, { url: "https://b.example/" }],
      })
      yield* startBackground
      const sidebar = yield* openSidebar(windowId)
      const view = yield* sidebar.viewWhere((v) => v.spaces.length === 1)

      const outcome = yield* sidebar.run({
        _tag: "SplitTabs",
        tabId: tabIds[1],
        withTabId: tabIds[0],
        side: "Right",
      })

      expect([view.canSplit, outcome]).toStrictEqual([
        false,
        { _tag: "Failed", reason: "Split view isn't available in this version of Chrome" },
      ])
    }).pipe(
      Effect.scoped,
      Effect.provide(backgroundTestLayerWith(FakeBrowser.layerWith({ supportsSplitView: false }))),
    ),
  )
})

describe("Spotlight", () => {
  it.live(
    "opened from the side panel, it opens in a popup window apart from the calling window",
    () =>
      inBackground(
        Effect.gen(function* () {
          const fake = yield* FakeBrowser
          const { windowId } = yield* fake.seedWindow({ tabs: [{ url: "https://a.example/" }] })
          yield* startBackground
          const sidebar = yield* openSidebar(windowId)
          yield* sidebar.viewWhere((v) => v.spaces.length === 1)

          const outcome = yield* sidebar.run({ _tag: "OpenSpotlight", windowId })
          const windows = (yield* fake.snapshot).windows

          expect([
            outcome._tag,
            windows
              .filter((window) => window.id !== windowId)
              .map((window) => Option.getOrNull(window.type)),
          ]).toStrictEqual(["Succeeded", ["popup"]])
        }),
      ),
  )
})

describe("the downloads page", () => {
  it.live("opens as a temporary tab of the Space shown in the window", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        const { windowId } = yield* fake.seedWindow({ tabs: [{ url: "https://a.example/" }] })
        yield* startBackground
        const sidebar = yield* openSidebar(windowId)
        yield* sidebar.viewWhere((v) => v.spaces.length === 1)

        const homeTemporaryUrls = (v: SidebarView) =>
          Option.match(spaceNamed(v, "Home"), {
            onNone: (): ReadonlyArray<string> => [],
            onSome: (space) => temporaryTabsIn(space).map((tab) => tab.url),
          })

        const outcome = yield* sidebar.run({ _tag: "OpenDownloadsPage", windowId })
        const view = yield* sidebar.viewWhere((v) =>
          homeTemporaryUrls(v).includes("chrome://downloads/"),
        )

        expect([
          outcome._tag,
          homeTemporaryUrls(view).includes("chrome://downloads/"),
        ]).toStrictEqual(["Succeeded", true])
      }),
    ),
  )
})

describe("onboarding", () => {
  const onboardingTabs = Tabs.use((tabs) =>
    Effect.map(tabs.query({}), (all) =>
      all.filter((tab) =>
        Option.contains(tab.url, "chrome-extension://katip-test/onboarding/index.html"),
      ),
    ),
  )

  it.live("opens in a tab when Katip is first installed", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        yield* fake.seedWindow({ tabs: [{ url: "https://a.example/" }] })
        yield* startBackground

        yield* fake.emit({
          _tag: "RuntimeInstalled",
          reason: "install",
          previousVersion: Option.none(),
        })

        const opened = yield* eventually(
          Effect.map(onboardingTabs, (tabs) =>
            tabs.length > 0 ? Option.some(tabs) : Option.none(),
          ),
        )
        expect(opened).toHaveLength(1)
      }),
    ),
  )

  it.live("is left for the side panel to tell about the version Katip is updated to", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        yield* fake.seedWindow({ tabs: [{ url: "https://a.example/" }] })
        yield* startBackground

        yield* fake.emit({
          _tag: "RuntimeInstalled",
          reason: "update",
          previousVersion: Option.some("1.5.0"),
        })

        expect(yield* eventually(untoldUpdate)).toBe("0.0.0-test")
      }),
    ),
  )

  it.live("doesn't open when Katip is updated", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        const { tabIds } = yield* fake.seedWindow({ tabs: [{ url: "https://a.example/" }] })
        yield* startBackground

        yield* fake.emit({
          _tag: "RuntimeInstalled",
          reason: "update",
          previousVersion: Option.some("1.5.0"),
        })
        // Events are handled in the order they come, so once a later event has taken effect, the
        // update has been handled too
        const tab = yield* (yield* Tabs).get(tabIds[0])
        yield* fake.emit({
          _tag: "CommandTriggered",
          command: "open-spotlight",
          tab: Option.some(tab),
        })
        yield* eventually(
          Effect.map(fake.snapshot, ({ windows }) =>
            windows.some((window) => Option.contains(window.type, "popup"))
              ? Option.some(true)
              : Option.none(),
          ),
        )

        expect(yield* onboardingTabs).toStrictEqual([])
      }),
    ),
  )
})

describe("copy shortcuts", () => {
  const pageNoticesIn = (tabId: TabId) =>
    Effect.map(
      FakeScripting.use((scripting) => scripting.functionExecutions),
      (executions) =>
        executions.flatMap((execution) =>
          execution.tabId === tabId && execution.name === "showPageToast" ? execution.args : [],
        ),
    )

  const pressShortcut = Effect.fnUntraced(function* (command: string, tab: BrowserTab) {
    yield* (yield* FakeBrowser).emit({ _tag: "CommandTriggered", command, tab: Option.some(tab) })
  })

  /** Saves the copy shortcut settings the way the options page does, while Katip is running. */
  const turnOn = (pageShortcuts: { readonly copyUrl?: true; readonly copyMarkdownLink?: true }) =>
    Storage.use((storage) => storage.sync.set("katip/settings", { pageShortcuts }))

  const startWithPage = (page: TabSeed) =>
    Effect.gen(function* () {
      const fake = yield* FakeBrowser
      const { windowId, tabIds } = yield* fake.seedWindow({ tabs: [{ ...page, active: true }] })
      yield* startBackground
      const sidebar = yield* openSidebar(windowId)
      yield* sidebar.viewWhere((v) => v.spaces.length === 1)
      return { sidebar, tab: yield* (yield* Tabs).get(tabIds[0]) }
    })

  const noticesShownIn = (tabId: TabId) =>
    eventually(
      Effect.map(
        pageNoticesIn(tabId),
        Option.liftPredicate((all) => all.length > 0),
      ),
    )

  // Commands run one at a time in the order pressed, so once a later pin toggle has pinned the
  // tab, every shortcut pressed before it has finished
  const pressPinToggleAndWait = Effect.fnUntraced(function* (tab: BrowserTab) {
    yield* pressShortcut("quick-pin-toggle", tab)
    yield* eventually(
      Effect.map(
        Bookmarks.use((bookmarks) => bookmarks.search({ url: Option.getOrThrow(tab.url) })),
        Option.liftPredicate((found) => found.length > 0),
      ),
    )
  })

  it.live(
    "copy-current-url, once turned on in the settings, copies the active tab's URL and shows a notice on that page",
    () =>
      inBackground(
        Effect.gen(function* () {
          const { tab } = yield* startWithPage({ url: "https://copy.example/page?q=1" })
          yield* turnOn({ copyUrl: true })

          yield* pressShortcut("copy-current-url", tab)
          const notices = yield* noticesShownIn(tab.id)

          expect([yield* (yield* ClipboardRecorder).written, notices]).toStrictEqual([
            ["https://copy.example/page?q=1"],
            [
              {
                lang: "en",
                dir: "ltr",
                tone: "Done",
                title: "Copied URL",
                action: {
                  _tag: "Share",
                  label: "Share",
                  title: "",
                  url: "https://copy.example/page?q=1",
                },
              },
            ],
          ])
        }),
      ),
  )

  it.live("copy-current-url-as-markdown, once turned on in the settings, copies [title](URL)", () =>
    inBackground(
      Effect.gen(function* () {
        const { tab } = yield* startWithPage({
          url: "https://copy.example/page",
          title: "Release notes",
        })
        yield* turnOn({ copyMarkdownLink: true })

        yield* pressShortcut("copy-current-url-as-markdown", tab)
        const notices = yield* noticesShownIn(tab.id)

        expect([yield* (yield* ClipboardRecorder).written, notices]).toStrictEqual([
          ["[Release notes](https://copy.example/page)"],
          [
            {
              lang: "en",
              dir: "ltr",
              tone: "Done",
              title: "Copied Markdown link",
              action: {
                _tag: "Share",
                label: "Share",
                title: "Release notes",
                url: "https://copy.example/page",
              },
            },
          ],
        ])
      }),
    ),
  )

  it.live(
    "with the default settings, neither copy shortcut copies anything or shows a notice",
    () =>
      inBackground(
        Effect.gen(function* () {
          const { tab } = yield* startWithPage({ url: "https://copy.example/" })

          yield* pressShortcut("copy-current-url", tab)
          yield* pressShortcut("copy-current-url-as-markdown", tab)
          yield* pressPinToggleAndWait(tab)

          expect([
            yield* (yield* ClipboardRecorder).written,
            yield* pageNoticesIn(tab.id),
          ]).toStrictEqual([[], []])
        }),
      ),
  )

  it.live("turning on one copy shortcut leaves the other one off", () =>
    inBackground(
      Effect.gen(function* () {
        const { tab } = yield* startWithPage({ url: "https://copy.example/", title: "Docs" })
        yield* turnOn({ copyMarkdownLink: true })

        yield* pressShortcut("copy-current-url", tab)
        yield* pressShortcut("copy-current-url-as-markdown", tab)
        yield* pressPinToggleAndWait(tab)

        expect(yield* (yield* ClipboardRecorder).written).toStrictEqual([
          "[Docs](https://copy.example/)",
        ])
      }),
    ),
  )

  it.live(
    "shows the notice in the side panel when it can't be shown on the page (such as a chrome:// page)",
    () =>
      inBackground(
        Effect.gen(function* () {
          const { sidebar, tab } = yield* startWithPage({ url: "https://copy.example/" })
          yield* turnOn({ copyUrl: true })
          yield* (yield* FakeScripting).failNextInjectionInto(tab.id)

          yield* pressShortcut("copy-current-url", tab)
          const notice = yield* sidebar.noticeWhere(() => true)

          expect([notice, yield* pageNoticesIn(tab.id)]).toStrictEqual(["Copied URL", []])
        }),
      ),
  )

  it.live("on a tab without a URL, copies nothing and says it couldn't copy", () =>
    inBackground(
      Effect.gen(function* () {
        const { tab } = yield* startWithPage({ url: "https://copy.example/" })
        yield* turnOn({ copyUrl: true })

        yield* pressShortcut("copy-current-url", {
          ...tab,
          url: Option.none(),
          pendingUrl: Option.none(),
        })
        const notices = yield* noticesShownIn(tab.id)

        expect([yield* (yield* ClipboardRecorder).written, notices]).toStrictEqual([
          [],
          [{ lang: "en", dir: "ltr", tone: "Alert", title: "Couldn’t copy" }],
        ])
      }),
    ),
  )
})

describe("auto archive", () => {
  it.live("a temporary tab unused for longer than the threshold is archived and closed", () =>
    inBackground(
      Effect.gen(function* () {
        const fake = yield* FakeBrowser
        const { windowId, tabIds } = yield* fake.seedWindow({
          tabs: [
            { url: "https://active.example/", active: true },
            { url: "https://stale.example/", title: "Stale tab" },
          ],
        })
        yield* fake.seedStorage("sync", {
          "katip/settings": { autoArchive: { enabled: true, idleMinutes: 1 } },
        })
        yield* fake.seedStorage("local", {
          "katip/spaces": [{ id: "home", name: "Home", color: "grey" }],
        })
        yield* fake.seedStorage("session", {
          "katip/workspace": {
            tabs: tabIds.map((tabId) => ({
              tabId,
              spaceId: "home",
              pinned: null,
              titleOverride: null,
              lastActiveAt: 0,
            })),
            windows: [{ windowId, activeSpaceId: "home" }],
          },
        })
        yield* startBackground
        const sidebar = yield* openSidebar(windowId)
        yield* sidebar.viewWhere((v) => v.spaces.length === 1)
        // The first view arrives without waiting for startup reconciliation, so wait for the alarm
        // to be scheduled separately
        yield* eventually(
          Effect.map(
            Alarms.use((alarms) => alarms.getAll),
            (all) => Array.findFirst(all, (alarm) => alarm.name === "katip/auto-archive"),
          ),
        )

        yield* fake.fireAlarm("katip/auto-archive")
        const view = yield* sidebar.viewWhere((v) => v.archive.length === 1)

        expect({
          archived: view.archive.map((entry) => entry.title),
          open: temporaryTitles(view, "Home").pipe(Option.map((titles) => titles.length)),
          closedTabStillExists: (yield* fake.snapshot).tabs.some(
            (tab) => tab.id === TabId.make(tabIds[1]),
          ),
        }).toStrictEqual({
          archived: ["Stale tab"],
          open: Option.some(1),
          closedTabStillExists: false,
        })
      }),
    ),
  )

  const autoArchiveEveryMinute = (fake: FakeBrowser["Service"]) =>
    Effect.andThen(
      fake.seedStorage("sync", {
        "katip/settings": { autoArchive: { enabled: true, idleMinutes: 1 } },
      }),
      fake.seedStorage("local", { "katip/spaces": [{ id: "home", name: "Home", color: "grey" }] }),
    )

  const untilScheduled = eventually(
    Effect.map(
      Alarms.use((alarms) => alarms.getAll),
      (all) => Array.findFirst(all, (alarm) => alarm.name === "katip/auto-archive"),
    ),
  )

  it.live(
    "after a restart, a tab goes by the time it was last in front before it, not the time of restarting",
    () =>
      inBackground(
        Effect.gen(function* () {
          const fake = yield* FakeBrowser
          yield* autoArchiveEveryMinute(fake)
          const now = yield* Clock.currentTimeMillis
          const recordOf = (url: string, lastActiveAt: number) => ({
            url,
            spaceId: "home",
            pinned: null,
            titleOverride: null,
            lastActiveAt,
          })
          yield* fake.seedStorage("local", {
            "katip/restore-snapshot": [
              recordOf("https://front.example/", now - 600_000),
              recordOf("https://stale.example/", now - 600_000),
              recordOf("https://recent.example/", now - 10_000),
            ],
          })
          const { windowId } = yield* fake.seedWindow({
            tabs: [
              { url: "https://front.example/", title: "Front", active: true },
              { url: "https://stale.example/", title: "Stale" },
              { url: "https://recent.example/", title: "Recent" },
            ],
          })
          yield* startBackground
          const sidebar = yield* openSidebar(windowId)
          yield* untilScheduled
          yield* sidebar.viewWhere((v) =>
            Option.exists(temporaryTitles(v, "Home"), (titles) => titles.length === 3),
          )

          yield* fake.fireAlarm("katip/auto-archive")
          const view = yield* sidebar.viewWhere((v) => v.archive.length === 1)

          expect([
            view.archive.map((entry) => entry.title),
            Option.map(temporaryTitles(view, "Home"), (titles) => titles.toSorted()),
          ]).toStrictEqual([["Stale"], Option.some(["Front", "Recent"])])
        }),
      ),
  )

  it.live(
    "a tab long in front isn't archived right after it's left: its time is when it was left",
    () =>
      inBackground(
        Effect.gen(function* () {
          const fake = yield* FakeBrowser
          yield* autoArchiveEveryMinute(fake)
          const { windowId, tabIds } = yield* fake.seedWindow({
            tabs: [
              { url: "https://read.example/", title: "Read for long", active: true },
              { url: "https://next.example/", title: "Next" },
              { url: "https://idle.example/", title: "Idle" },
            ],
          })
          yield* fake.seedStorage("session", {
            "katip/workspace": {
              tabs: tabIds.map((tabId) => ({
                tabId,
                spaceId: "home",
                pinned: null,
                titleOverride: null,
                lastActiveAt: 0,
              })),
              windows: [{ windowId, activeSpaceId: "home" }],
            },
          })
          yield* startBackground
          const sidebar = yield* openSidebar(windowId)
          yield* untilScheduled

          yield* Tabs.use((tabs) => tabs.update(TabId.make(tabIds[1]), { active: true }))
          yield* sidebar.viewWhere((v) =>
            Option.exists(spaceNamed(v, "Home"), (space) =>
              temporaryTabsIn(space).some((tab) => tab.title === "Next" && tab.isActive),
            ),
          )
          yield* fake.fireAlarm("katip/auto-archive")
          const view = yield* sidebar.viewWhere((v) => v.archive.length === 1)

          expect([
            view.archive.map((entry) => entry.title),
            Option.map(temporaryTitles(view, "Home"), (titles) => titles.toSorted()),
          ]).toStrictEqual([["Idle"], Option.some(["Next", "Read for long"])])
        }),
      ),
  )
})
