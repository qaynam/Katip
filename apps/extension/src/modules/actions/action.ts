import { Schema } from "effect"
import { SpaceId } from "#modules/space"

/**
 * An operation run from Spotlight's commands, on the active tab of the window it was run from.
 */
export const Action = Schema.TaggedUnion({
  CopyUrl: {},
  CopyMarkdownLink: {},
  TakeScreenshot: {},
  TakeFullPageScreenshot: {},
  TogglePin: {},
  ToggleFavorite: {},
  RenameTab: { name: Schema.String },
  DuplicateTab: {},
  ReloadTab: {},
  HardReloadTab: {},
  // Not run by the background: Spotlight turns into a search for the page to show beside the tab,
  // which is then opened with the SplitView target
  OpenInSplitView: {},
  Unsplit: {},
  ReverseSplit: {},
  GoBackToPinnedUrl: {},
  ReplacePinnedUrl: {},
  ZoomIn: {},
  ZoomOut: {},
  ResetZoom: {},
  MoveTabToNewWindow: {},
  ViewSource: {},
  CloseTab: {},
  ArchiveTab: {},
  CloseOtherTabs: {},
  CloseTabsBelow: {},
  ToggleMute: {},
  MoveTabToSpace: { spaceId: SpaceId },
  CloseTemporaryTabs: {},
  UnloadOtherTabs: {},
  CreateSpace: { name: Schema.String },
  RenameSpace: { name: Schema.String },
  EditSpaceTheme: {},
  // isOpen tells whether the side panel was open in the window when the action was offered. Only a
  // key press in Spotlight can open it, so Spotlight opens it itself and the background only ever
  // closes it
  ToggleSidebar: { isOpen: Schema.Boolean },
  OpenArchive: {},
  OpenDownloads: {},
  OpenMedia: {},
  // Not run by the background: Spotlight turns into a search of the browsing history alone
  SearchHistory: {},
  OpenSettings: {},
})
export type Action = typeof Action.Type
