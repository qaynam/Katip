import { Array, Option, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { SpaceId } from "#modules/space"
import { BookmarkId, TabId } from "#platform/browser"
import {
  claimRestoreRecord,
  RESTORE_WINDOW_MS,
  RestoreSnapshot,
  restoreTab,
  startRestore,
  takeSnapshot,
  RestoreRecord,
} from "./restore"
import {
  assignTab,
  bindLiveItem,
  bindPinned,
  emptyWorkspace,
  setTitleOverride,
  trackedTab,
} from "./workspace"

const tabId = (value: number) => TabId.make(value)
const spaceId = (value: string) => SpaceId.make(value)
const always = () => true

const record = (url: string, overrides: Partial<RestoreRecord> = {}): RestoreRecord => ({
  url,
  spaceId: spaceId("work"),
  pinned: null,
  liveItem: null,
  titleOverride: null,
  lastActiveAt: null,
  ...overrides,
})

describe("snapshots", () => {
  it("record the tabs that belong to a Space with their URLs, in the order given", () => {
    const workspace = assignTab(
      assignTab(emptyWorkspace, tabId(1), spaceId("home"), 0),
      tabId(2),
      spaceId("work"),
      0,
    )

    const snapshot = takeSnapshot(workspace, [
      { tabId: tabId(2), url: "https://b.example/" },
      { tabId: tabId(1), url: "https://a.example/" },
    ])

    expect(snapshot.map((r) => [r.url, r.spaceId])).toStrictEqual([
      ["https://b.example/", "work"],
      ["https://a.example/", "home"],
    ])
  })

  it("record when each tab was last in front, to be kept through the restart", () => {
    const workspace = assignTab(emptyWorkspace, tabId(1), spaceId("home"), 4_200)

    const snapshot = takeSnapshot(workspace, [{ tabId: tabId(1), url: "https://a.example/" }])

    expect(snapshot.map((r) => r.lastActiveAt)).toStrictEqual([4_200])
  })

  it("leave out tabs that belong to no Space and tabs without a URL", () => {
    const workspace = assignTab(emptyWorkspace, tabId(1), spaceId("home"), 0)

    const snapshot = takeSnapshot(workspace, [
      { tabId: tabId(1), url: "" },
      { tabId: tabId(2), url: "https://untracked.example/" },
    ])

    expect(snapshot).toStrictEqual([])
  })
})

describe("claiming restore records", () => {
  it("claims the record whose URL matches exactly", () => {
    const queue = startRestore([record("https://a.example/"), record("https://b.example/")], 0)

    const claimed = claimRestoreRecord(queue, "https://b.example/", 1, always)

    expect(
      Option.map(claimed, ([found, rest]) => [found.url, rest.records.map((r) => r.url)]),
    ).toStrictEqual(Option.some(["https://b.example/", ["https://a.example/"]]))
  })

  it("claims records sharing a URL one at a time, in recorded order", () => {
    const first = record("https://same.example/", { spaceId: spaceId("home") })
    const second = record("https://same.example/", { spaceId: spaceId("work") })
    const queue = startRestore([first, second], 0)

    const claimed = claimRestoreRecord(queue, "https://same.example/", 1, always)

    expect(Option.map(claimed, ([found, rest]) => [found, rest.records])).toStrictEqual(
      Option.some([first, [second]]),
    )
  })

  it("doesn't match a URL that differs only in its query", () => {
    const queue = startRestore([record("https://a.example/?x=1")], 0)

    const claimed = claimRestoreRecord(queue, "https://a.example/?x=2", 1, always)

    expect(claimed).toStrictEqual(Option.none())
  })

  it("doesn't match once the restore window has passed", () => {
    const queue = startRestore([record("https://a.example/")], 0)

    const claimed = claimRestoreRecord(queue, "https://a.example/", RESTORE_WINDOW_MS + 1, always)

    expect(claimed).toStrictEqual(Option.none())
  })

  it("doesn't match a record whose Space was deleted", () => {
    const queue = startRestore([record("https://a.example/", { spaceId: spaceId("gone") })], 0)

    const claimed = claimRestoreRecord(queue, "https://a.example/", 1, (id) => id !== "gone")

    expect(claimed).toStrictEqual(Option.none())
  })
})

describe("restoring a tab", () => {
  it("gives the new tab ID the record's Space, pin binding and tab name", () => {
    const pinned = { bookmarkId: BookmarkId.make("b1"), pinnedUrl: "https://a.example/" }

    const workspace = restoreTab(
      emptyWorkspace,
      tabId(7),
      record("https://a.example/next", { pinned, titleOverride: "Mail" }),
      500,
    )

    expect(trackedTab(workspace, tabId(7))).toStrictEqual(
      Option.some({
        tabId: tabId(7),
        spaceId: spaceId("work"),
        pinned,
        liveItem: null,
        titleOverride: "Mail",
        lastActiveAt: 500,
      }),
    )
  })

  it("keeps the time the tab was last in front before the restart, never later than now", () => {
    const restoredAt = 10_000

    const times = [4_000, 25_000].map(
      (lastActiveAt) =>
        restoreTab(
          emptyWorkspace,
          tabId(7),
          record("https://a.example/", { lastActiveAt }),
          restoredAt,
        ).tabs[0]?.lastActiveAt,
    )

    expect(times).toStrictEqual([4_000, restoredAt])
  })

  it("reads a record kept without the time as one left at the time of restoring", () => {
    const kept = Schema.decodeUnknownSync(RestoreRecord)({
      url: "https://a.example/",
      spaceId: "work",
      pinned: null,
      titleOverride: null,
    })

    expect(restoreTab(emptyWorkspace, tabId(7), kept, 500).tabs[0]?.lastActiveAt).toBe(500)
  })

  it("brings back the pin and tab name the snapshot recorded", () => {
    const pinned = { bookmarkId: BookmarkId.make("b1"), pinnedUrl: "https://a.example/" }
    const before = setTitleOverride(
      bindPinned(assignTab(emptyWorkspace, tabId(1), spaceId("work"), 0), tabId(1), pinned),
      tabId(1),
      Option.some("Mail"),
    )

    const saved = Option.getOrThrow(
      Array.head(takeSnapshot(before, [{ tabId: tabId(1), url: "https://a.example/next" }])),
    )
    const after = restoreTab(emptyWorkspace, tabId(9), saved, 0)

    expect(
      Option.map(trackedTab(after, tabId(9)), (t) => [t.pinned, t.titleOverride]),
    ).toStrictEqual(Option.some([pinned, "Mail"]))
  })

  it("brings back the live folder item the snapshot recorded", () => {
    const liveItem = {
      folderId: BookmarkId.make("live"),
      item: {
        id: "mail-1",
        title: "Invoice attached",
        subtitle: "Hanako Sato",
        url: "https://mail.google.com/mail/u/0/#inbox/mail-1",
        updatedAt: 100,
      },
    }
    const before = bindLiveItem(
      assignTab(emptyWorkspace, tabId(1), spaceId("work"), 0),
      tabId(1),
      liveItem,
    )

    const saved = Option.getOrThrow(
      Array.head(takeSnapshot(before, [{ tabId: tabId(1), url: liveItem.item.url }])),
    )
    const after = restoreTab(emptyWorkspace, tabId(9), saved, 0)

    expect(Option.map(trackedTab(after, tabId(9)), (t) => t.liveItem)).toStrictEqual(
      Option.some(liveItem),
    )
  })

  it("reads a snapshot saved before tabs could be bound to live items as bound to none", () => {
    const saved = [
      { url: "https://a.example/", spaceId: "work", pinned: null, titleOverride: null },
    ]

    const snapshot = Schema.decodeUnknownSync(RestoreSnapshot)(saved)

    expect(snapshot.map((record) => record.liveItem)).toStrictEqual([null])
  })
})
