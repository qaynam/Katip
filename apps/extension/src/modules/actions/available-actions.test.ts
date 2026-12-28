import { Option } from "effect"
import { describe, expect, it } from "vitest"
import { makeTranslator } from "#modules/i18n"
import { SpaceId } from "#modules/space"
import type { Action } from "./action"
import {
  actionKeywords,
  actionTitle,
  availableActions,
  type ActionContext,
  type ActionTarget,
} from "./available-actions"

const home = SpaceId.make("home")
const work = SpaceId.make("work")
const hobby = SpaceId.make("hobby")

const spaces = [
  { id: home, name: "Home" },
  { id: work, name: "Work" },
  { id: hobby, name: "Hobbies" },
]

const tabIn = (
  spaceId: SpaceId,
  state: {
    readonly kind?: "Pinned" | "Temporary" | "LiveItem"
    readonly hasLeftPinnedUrl?: boolean
    readonly isMuted?: boolean
    readonly isWebPage?: boolean
    readonly split?: ActionTarget["split"]
  } = {},
): ActionTarget => ({
  name: "Design notes",
  isWebPage: state.isWebPage ?? true,
  isMuted: state.isMuted ?? false,
  split: state.split ?? "Unsplit",
  isFavorite: false,
  membership: Option.some({
    spaceId,
    kind: state.kind ?? "Temporary",
    hasLeftPinnedUrl: state.hasLeftPinnedUrl ?? false,
  }),
})

const favoriteTab: ActionTarget = {
  name: "Mail",
  isWebPage: true,
  isMuted: false,
  split: "Unavailable",
  isFavorite: true,
  membership: Option.none(),
}

const context = (overrides: Partial<ActionContext> = {}): ActionContext => ({
  activeTab: Option.some(tabIn(home)),
  activeSpaceId: Option.some(home),
  spaces,
  isSidebarOpen: true,
  ...overrides,
})

const en = makeTranslator("en")

const titlesIn = (actionContext: ActionContext, translator = en) =>
  availableActions(actionContext).map((action) => actionTitle(action, actionContext, translator))

describe("available actions", () => {
  it("when the active tab is a temporary tab of a Space, lists every action in a fixed order", () => {
    expect(titlesIn(context())).toStrictEqual([
      "Copy URL",
      "Copy URL as Markdown Link",
      "Take Screenshot",
      "Take Full-Page Screenshot",
      "Pin Tab",
      "Add to Favorites",
      "Rename Tab",
      "Duplicate Tab",
      "Reload Tab",
      "Hard Reload Tab",
      "Open in Split View",
      "Zoom In",
      "Zoom Out",
      "Reset Zoom",
      "Move Tab to New Window",
      "View Page Source",
      "Close Tab",
      "Archive Tab",
      "Close Other Tabs",
      "Close Tabs Below",
      "Mute Tab",
      "Move Tab to Work",
      "Move Tab to Hobbies",
      "Close All Temporary Tabs",
      "Unload Other Tabs",
      "Create Space",
      "Rename Space",
      "Edit Space Theme",
      "Toggle Sidebar",
      "Open Archive",
      "Open Downloads",
      "Open Media",
      "Search History",
      "Open Settings",
    ])
  })

  const tagsFor = (target: ActionTarget) =>
    availableActions(context({ activeTab: Option.some(target) })).map(({ _tag }) => _tag)

  it("for a pinned tab that moved on from its page, offers going back to it or pinning the page now shown", () => {
    const pinnedTags = (hasLeftPinnedUrl: boolean) =>
      tagsFor(tabIn(home, { kind: "Pinned", hasLeftPinnedUrl })).filter(
        (tag) => tag === "GoBackToPinnedUrl" || tag === "ReplacePinnedUrl",
      )

    expect([pinnedTags(true), pinnedTags(false)]).toStrictEqual([
      ["GoBackToPinnedUrl", "ReplacePinnedUrl"],
      [],
    ])
  })

  it("offers closing the other tabs and those below only for a temporary tab", () => {
    const closing = (kind: "Pinned" | "Temporary" | "LiveItem") =>
      tagsFor(tabIn(home, { kind })).filter(
        (tag) => tag === "CloseOtherTabs" || tag === "CloseTabsBelow",
      )

    expect([closing("Temporary"), closing("Pinned"), closing("LiveItem")]).toStrictEqual([
      ["CloseOtherTabs", "CloseTabsBelow"],
      [],
      [],
    ])
  })

  it("for a page that isn't on the web or a file, leaves out screenshots and the page's source", () => {
    const tags = tagsFor(tabIn(home, { isWebPage: false }))

    expect(
      ["TakeScreenshot", "TakeFullPageScreenshot", "ViewSource"].filter((tag) =>
        tags.includes(tag as Action["_tag"]),
      ),
    ).toStrictEqual([])
  })

  it("offers renaming the tab starting from the name it has, and the Space from its own", () => {
    const renames = availableActions(context()).filter(
      (action) => action._tag === "RenameTab" || action._tag === "RenameSpace",
    )

    expect(renames).toStrictEqual([
      { _tag: "RenameTab", name: "Design notes" },
      { _tag: "RenameSpace", name: "Home" },
    ])
  })

  it("lists a move for each Space other than the one the tab is in", () => {
    const moves = availableActions(context({ activeTab: Option.some(tabIn(work)) })).filter(
      (action): action is Extract<Action, { _tag: "MoveTabToSpace" }> =>
        action._tag === "MoveTabToSpace",
    )

    expect(moves.map((action) => action.spaceId)).toStrictEqual([home, hobby])
  })

  it("without an active tab, leaves out the actions on a tab", () => {
    expect(titlesIn(context({ activeTab: Option.none() }))).toStrictEqual([
      "Close All Temporary Tabs",
      "Create Space",
      "Rename Space",
      "Edit Space Theme",
      "Toggle Sidebar",
      "Open Archive",
      "Open Downloads",
      "Open Media",
      "Search History",
      "Open Settings",
    ])
  })

  it("for a Favorite, leaves out pinning, naming, archiving and moving it to a Space or a window", () => {
    expect(tagsFor(favoriteTab)).toStrictEqual([
      "CopyUrl",
      "CopyMarkdownLink",
      "TakeScreenshot",
      "TakeFullPageScreenshot",
      "ToggleFavorite",
      "DuplicateTab",
      "ReloadTab",
      "HardReloadTab",
      "ZoomIn",
      "ZoomOut",
      "ResetZoom",
      "ViewSource",
      "CloseTab",
      "ToggleMute",
      "CloseTemporaryTabs",
      "UnloadOtherTabs",
      "CreateSpace",
      "RenameSpace",
      "EditSpaceTheme",
      "ToggleSidebar",
      "OpenArchive",
      "OpenDownloads",
      "OpenMedia",
      "SearchHistory",
      "OpenSettings",
    ])
  })

  const splitTags = (split: ActionTarget["split"]) =>
    availableActions(context({ activeTab: Option.some(tabIn(home, { split })) }))
      .map(({ _tag }) => _tag)
      .filter((tag) => tag === "OpenInSplitView" || tag === "Unsplit" || tag === "ReverseSplit")

  it("for a tab in a split view, offers separating it and swapping its sides instead of splitting it again", () => {
    expect(splitTags("Split")).toStrictEqual(["Unsplit", "ReverseSplit"])
  })

  it("for a tab that can't be split, offers nothing about split views", () => {
    expect(splitTags("Unavailable")).toStrictEqual([])
  })

  it("whatever the window and tab, offers creating a Space, the sidebar, the archive, downloads, history and settings", () => {
    const tags = availableActions(
      context({ activeTab: Option.none(), activeSpaceId: Option.none() }),
    ).map(({ _tag }) => _tag)

    expect(tags).toStrictEqual([
      "CreateSpace",
      "ToggleSidebar",
      "OpenArchive",
      "OpenDownloads",
      "OpenMedia",
      "SearchHistory",
      "OpenSettings",
    ])
  })

  it("offers toggling the sidebar marked with whether it is open now", () => {
    const toggles = (isSidebarOpen: boolean) =>
      availableActions(context({ isSidebarOpen })).filter(
        (action) => action._tag === "ToggleSidebar",
      )

    expect([toggles(true), toggles(false)]).toStrictEqual([
      [{ _tag: "ToggleSidebar", isOpen: true }],
      [{ _tag: "ToggleSidebar", isOpen: false }],
    ])
  })

  it("without a shown Space, leaves out closing the temporary tabs and changing the Space", () => {
    const tags = availableActions(context({ activeSpaceId: Option.none() })).map(({ _tag }) => _tag)

    expect(
      ["CloseTemporaryTabs", "RenameSpace", "EditSpaceTheme"].filter((tag) =>
        tags.includes(tag as Action["_tag"]),
      ),
    ).toStrictEqual([])
  })
})

describe("action names", () => {
  it("for a pinned tab, names the action for unpinning", () => {
    const pinned = context({ activeTab: Option.some(tabIn(home, { kind: "Pinned" })) })

    expect(actionTitle({ _tag: "TogglePin" }, pinned, en)).toBe("Unpin Tab")
  })

  it("for a Favorite, names the action for taking it out of the Favorites", () => {
    const favorite = context({ activeTab: Option.some(favoriteTab) })

    expect([
      actionTitle({ _tag: "ToggleFavorite" }, context(), en),
      actionTitle({ _tag: "ToggleFavorite" }, favorite, makeTranslator("ja")),
    ]).toStrictEqual(["Add to Favorites", "Favorites から外す"])
  })

  it("for a muted tab, names the action for unmuting", () => {
    const muted = context({ activeTab: Option.some(tabIn(home, { isMuted: true })) })

    expect(actionTitle({ _tag: "ToggleMute" }, muted, en)).toBe("Unmute Tab")
  })

  it("names the commands on a split view after the split view", () => {
    const split = context({ activeTab: Option.some(tabIn(home, { split: "Split" })) })

    expect(
      [{ _tag: "Unsplit" } as const, { _tag: "ReverseSplit" } as const].map((action) =>
        actionTitle(action, split, makeTranslator("ja")),
      ),
    ).toStrictEqual(["分割を解除", "分割の左右を入れ替え"])
  })

  it("names the action in the translator's language", () => {
    expect(
      actionTitle({ _tag: "MoveTabToSpace", spaceId: work }, context(), makeTranslator("es")),
    ).toBe("Mover pestaña a Work")
  })
})

describe("other names of actions", () => {
  it("find the commands on split views by what else people call them", () => {
    const ja = makeTranslator("ja")

    expect(
      [
        { _tag: "OpenInSplitView" } as const,
        { _tag: "Unsplit" } as const,
        { _tag: "ReverseSplit" } as const,
      ].map((action) => [actionKeywords(action, en), actionKeywords(action, ja)]),
    ).toStrictEqual([
      [
        ["Split with New Tab", "Split Screen", "Side by Side"],
        ["新しいタブと分割", "画面分割", "左右に並べる"],
      ],
      [
        ["Unsplit", "Close Split View", "Exit Split View"],
        ["分割解消", "分割をやめる", "分割を閉じる"],
      ],
      [
        ["Swap Sides", "Swap Split Tabs"],
        ["左右反転", "左右を交換"],
      ],
    ])
  })

  it("find a screenshot, a reload without the cache, unloading tabs and zooming by what else people call them", () => {
    const ja = makeTranslator("ja")
    const found = (typed: string) =>
      (
        [
          { _tag: "TakeScreenshot" },
          { _tag: "HardReloadTab" },
          { _tag: "UnloadOtherTabs" },
          { _tag: "ZoomIn" },
        ] as const
      )
        .filter((action) =>
          [...actionKeywords(action, en), ...actionKeywords(action, ja)].includes(typed),
        )
        .map(({ _tag }) => _tag)

    expect(["スクショ", "Bypass Cache", "タブを休ませる", "ズーム"].map(found)).toStrictEqual([
      ["TakeScreenshot"],
      ["HardReloadTab"],
      ["UnloadOtherTabs"],
      ["ZoomIn"],
    ])
  })

  it("are none for a command whose name is all it is called", () => {
    expect(actionKeywords({ _tag: "CopyUrl" }, en)).toStrictEqual([])
  })
})
