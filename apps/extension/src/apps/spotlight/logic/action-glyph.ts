import { Match } from "effect"
import type { Action } from "#modules/actions"

export type ActionGlyph =
  | "link"
  | "markdown"
  | "pin"
  | "duplicate"
  | "split"
  | "close"
  | "speaker"
  | "move"
  | "sweep"
  | "sidebar"
  | "archive"
  | "download"
  | "clock"
  | "settings"
  | "camera"
  | "star"
  | "rename"
  | "reload"
  | "zoom"
  | "window"
  | "code"
  | "moon"
  | "plus"
  | "drop"
  | "image"

/**
 * The icon of a command. One per command whatever the tab's state, and one for commands that go
 * opposite ways: a pin for pinning and unpinning alike, a speaker for muting and unmuting, a split
 * page for splitting, separating and swapping, a magnifier for zooming in and out, as the title
 * already says which way it goes.
 */
export const actionGlyphOf = (action: Action): ActionGlyph =>
  Match.valueTags(action, {
    CopyUrl: () => "link" as const,
    CopyMarkdownLink: () => "markdown" as const,
    TakeScreenshot: () => "camera" as const,
    TakeFullPageScreenshot: () => "camera" as const,
    TogglePin: () => "pin" as const,
    ToggleFavorite: () => "star" as const,
    RenameTab: () => "rename" as const,
    DuplicateTab: () => "duplicate" as const,
    ReloadTab: () => "reload" as const,
    HardReloadTab: () => "reload" as const,
    OpenInSplitView: () => "split" as const,
    Unsplit: () => "split" as const,
    ReverseSplit: () => "split" as const,
    GoBackToPinnedUrl: () => "pin" as const,
    ReplacePinnedUrl: () => "pin" as const,
    ZoomIn: () => "zoom" as const,
    ZoomOut: () => "zoom" as const,
    ResetZoom: () => "zoom" as const,
    MoveTabToNewWindow: () => "window" as const,
    ViewSource: () => "code" as const,
    CloseTab: () => "close" as const,
    ArchiveTab: () => "archive" as const,
    CloseOtherTabs: () => "close" as const,
    CloseTabsBelow: () => "close" as const,
    ToggleMute: () => "speaker" as const,
    MoveTabToSpace: () => "move" as const,
    CloseTemporaryTabs: () => "sweep" as const,
    UnloadOtherTabs: () => "moon" as const,
    CreateSpace: () => "plus" as const,
    RenameSpace: () => "rename" as const,
    EditSpaceTheme: () => "drop" as const,
    ToggleSidebar: () => "sidebar" as const,
    OpenArchive: () => "archive" as const,
    OpenDownloads: () => "download" as const,
    OpenMedia: () => "image" as const,
    SearchHistory: () => "clock" as const,
    OpenSettings: () => "settings" as const,
  })
