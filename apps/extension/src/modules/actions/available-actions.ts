import { Array, Match, Option } from "effect"
import type { Translator } from "#modules/i18n"
import type { SpaceId } from "#modules/space"
import type { Action } from "./action"

export interface ActionTarget {
  readonly name: string
  readonly isWebPage: boolean
  readonly isMuted: boolean
  /**
   * Whether the tab is shown side by side with another. `Unavailable` when it can't be: the browser
   * has no split view, or the tab is a Favorite, which Chrome never splits.
   */
  readonly split: "Unavailable" | "Unsplit" | "Split"
  readonly isFavorite: boolean
  /**
   * The Space the tab belongs to and what it is there. None for a tab outside every Space, such as
   * a Favorite.
   */
  readonly membership: Option.Option<{
    readonly spaceId: SpaceId
    readonly kind: "Pinned" | "Temporary" | "LiveItem"
    readonly hasLeftPinnedUrl: boolean
  }>
}

export interface ActionContext {
  /** The active tab of the window the action runs in. */
  readonly activeTab: Option.Option<ActionTarget>
  /** The Space shown in the window the action runs in. */
  readonly activeSpaceId: Option.Option<SpaceId>
  /** The Spaces, in the order their actions are listed. */
  readonly spaces: ReadonlyArray<{ readonly id: SpaceId; readonly name: string }>
  /** Whether the side panel is open in the window the action runs in. */
  readonly isSidebarOpen: boolean
}

const splitActions: Readonly<Record<ActionTarget["split"], ReadonlyArray<Action>>> = {
  Unavailable: [],
  Unsplit: [{ _tag: "OpenInSplitView" }],
  Split: [{ _tag: "Unsplit" }, { _tag: "ReverseSplit" }],
}

const when = (condition: boolean, actions: ReadonlyArray<Action>) => (condition ? actions : [])

const tabActions = (target: ActionTarget, context: ActionContext): ReadonlyArray<Action> => {
  const membership = Option.getOrNull(target.membership)
  const inSpace = membership !== null
  const canBeFavorite = target.isFavorite || (inSpace && Option.isSome(context.activeSpaceId))
  return [
    { _tag: "CopyUrl" },
    { _tag: "CopyMarkdownLink" },
    ...when(target.isWebPage, [{ _tag: "TakeScreenshot" }, { _tag: "TakeFullPageScreenshot" }]),
    ...when(inSpace, [{ _tag: "TogglePin" }]),
    ...when(canBeFavorite, [{ _tag: "ToggleFavorite" }]),
    ...when(inSpace, [{ _tag: "RenameTab", name: target.name }]),
    { _tag: "DuplicateTab" },
    { _tag: "ReloadTab" },
    { _tag: "HardReloadTab" },
    ...splitActions[target.split],
    ...when(membership?.kind === "Pinned" && membership.hasLeftPinnedUrl, [
      { _tag: "GoBackToPinnedUrl" },
      { _tag: "ReplacePinnedUrl" },
    ]),
    { _tag: "ZoomIn" },
    { _tag: "ZoomOut" },
    { _tag: "ResetZoom" },
    ...when(!target.isFavorite, [{ _tag: "MoveTabToNewWindow" }]),
    ...when(target.isWebPage, [{ _tag: "ViewSource" }]),
    { _tag: "CloseTab" },
    ...when(inSpace, [{ _tag: "ArchiveTab" }]),
    ...when(membership?.kind === "Temporary", [
      { _tag: "CloseOtherTabs" },
      { _tag: "CloseTabsBelow" },
    ]),
    { _tag: "ToggleMute" },
    ...(membership === null
      ? []
      : context.spaces
          .filter((space) => space.id !== membership.spaceId)
          .map((space): Action => ({ _tag: "MoveTabToSpace", spaceId: space.id }))),
  ]
}

const spaceActions = (context: ActionContext): ReadonlyArray<Action> => {
  const shown = Option.flatMap(context.activeSpaceId, (spaceId) =>
    Array.findFirst(context.spaces, (space) => space.id === spaceId),
  )
  return [
    { _tag: "CreateSpace", name: "" },
    ...Option.match(shown, {
      onNone: () => [],
      onSome: (space): ReadonlyArray<Action> => [
        { _tag: "RenameSpace", name: space.name },
        { _tag: "EditSpaceTheme" },
      ],
    }),
  ]
}

/**
 * Returns the actions available for the current window and tab, in a fixed order.
 *
 * Without an active tab, actions on a tab are left out. For a tab outside every Space (such as a
 * Favorite), pinning, naming, archiving and moving to another Space are left out. Closing the
 * other tabs and those below is for a temporary tab, and going back to the pinned page for a
 * pinned tab that has moved on from it. Screenshots and the page's source are for a page on the
 * web or a file.
 */
export const availableActions = (context: ActionContext): ReadonlyArray<Action> => [
  ...Option.match(context.activeTab, {
    onNone: () => [],
    onSome: (target) => tabActions(target, context),
  }),
  ...(Option.isSome(context.activeSpaceId) ? [{ _tag: "CloseTemporaryTabs" } as const] : []),
  ...(Option.isSome(context.activeTab) ? [{ _tag: "UnloadOtherTabs" } as const] : []),
  ...spaceActions(context),
  { _tag: "ToggleSidebar", isOpen: context.isSidebarOpen },
  { _tag: "OpenArchive" },
  { _tag: "OpenDownloads" },
  { _tag: "OpenMedia" },
  { _tag: "SearchHistory" },
  { _tag: "OpenSettings" },
]

const isPinned = (context: ActionContext) =>
  Option.exists(
    Option.flatMap(context.activeTab, (target) => target.membership),
    (membership) => membership.kind === "Pinned",
  )

const isMuted = (context: ActionContext) =>
  Option.exists(context.activeTab, (target) => target.isMuted)

const isFavorite = (context: ActionContext) =>
  Option.exists(context.activeTab, (target) => target.isFavorite)

/**
 * The action's name. Pinning, muting and making a Favorite are named for the change from the tab's
 * current state.
 */
export const actionTitle = (
  action: Action,
  context: ActionContext,
  translator: Translator,
): string =>
  Match.valueTags(action, {
    CopyUrl: () => translator.t("actions.copyUrl"),
    CopyMarkdownLink: () => translator.t("actions.copyMarkdownLink"),
    TakeScreenshot: () => translator.t("actions.takeScreenshot"),
    TakeFullPageScreenshot: () => translator.t("actions.takeFullPageScreenshot"),
    TogglePin: () => translator.t(isPinned(context) ? "actions.unpinTab" : "actions.pinTab"),
    ToggleFavorite: () =>
      translator.t(isFavorite(context) ? "actions.removeFromFavorites" : "actions.addToFavorites"),
    RenameTab: () => translator.t("actions.renameTab"),
    DuplicateTab: () => translator.t("actions.duplicateTab"),
    ReloadTab: () => translator.t("actions.reloadTab"),
    HardReloadTab: () => translator.t("actions.hardReloadTab"),
    OpenInSplitView: () => translator.t("actions.openInSplitView"),
    Unsplit: () => translator.t("actions.unsplit"),
    ReverseSplit: () => translator.t("actions.reverseSplit"),
    GoBackToPinnedUrl: () => translator.t("actions.goBackToPinnedUrl"),
    ReplacePinnedUrl: () => translator.t("actions.replacePinnedUrl"),
    ZoomIn: () => translator.t("actions.zoomIn"),
    ZoomOut: () => translator.t("actions.zoomOut"),
    ResetZoom: () => translator.t("actions.resetZoom"),
    MoveTabToNewWindow: () => translator.t("actions.moveTabToNewWindow"),
    ViewSource: () => translator.t("actions.viewSource"),
    CloseTab: () => translator.t("actions.closeTab"),
    ArchiveTab: () => translator.t("actions.archiveTab"),
    CloseOtherTabs: () => translator.t("actions.closeOtherTabs"),
    CloseTabsBelow: () => translator.t("actions.closeTabsBelow"),
    ToggleMute: () => translator.t(isMuted(context) ? "actions.unmuteTab" : "actions.muteTab"),
    MoveTabToSpace: ({ spaceId }) =>
      translator.t("actions.moveTabToSpace", {
        space: Option.getOrElse(
          Option.map(
            Array.findFirst(context.spaces, (space) => space.id === spaceId),
            (space) => space.name,
          ),
          () => "",
        ),
      }),
    CloseTemporaryTabs: () => translator.t("actions.closeTemporaryTabs"),
    UnloadOtherTabs: () => translator.t("actions.unloadOtherTabs"),
    CreateSpace: () => translator.t("actions.createSpace"),
    RenameSpace: () => translator.t("actions.renameSpace"),
    EditSpaceTheme: () => translator.t("actions.editSpaceTheme"),
    ToggleSidebar: () => translator.t("actions.toggleSidebar"),
    OpenArchive: () => translator.t("actions.openArchive"),
    OpenDownloads: () => translator.t("actions.openDownloads"),
    OpenMedia: () => translator.t("actions.openMedia"),
    SearchHistory: () => translator.t("actions.searchHistory"),
    OpenSettings: () => translator.t("actions.openSettings"),
  })

const keywordsOf = (list: string) =>
  list
    .split(",")
    .map((keyword) => keyword.trim())
    .filter((keyword) => keyword !== "")

export const actionKeywords = (action: Action, translator: Translator): ReadonlyArray<string> => {
  switch (action._tag) {
    case "OpenInSplitView":
      return keywordsOf(translator.t("actions.keywords.openInSplitView"))
    case "Unsplit":
      return keywordsOf(translator.t("actions.keywords.unsplit"))
    case "ReverseSplit":
      return keywordsOf(translator.t("actions.keywords.reverseSplit"))
    case "TakeScreenshot":
    case "TakeFullPageScreenshot":
      return keywordsOf(translator.t("actions.keywords.screenshot"))
    case "HardReloadTab":
      return keywordsOf(translator.t("actions.keywords.hardReloadTab"))
    case "UnloadOtherTabs":
      return keywordsOf(translator.t("actions.keywords.unloadOtherTabs"))
    case "ZoomIn":
    case "ZoomOut":
    case "ResetZoom":
      return keywordsOf(translator.t("actions.keywords.zoom"))
    default:
      return []
  }
}
