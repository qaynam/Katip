import { Effect, Option, Schema } from "effect"

export const MediaId = Schema.String.pipe(Schema.brand("MediaId"))
export type MediaId = typeof MediaId.Type

export const HexColor = Schema.String.pipe(Schema.check(Schema.isPattern(/^#[0-9a-f]{6}$/i)))

export const WallpaperName = Schema.Literals([
  "Aurora",
  "Sunset",
  "Lagoon",
  "Meadow",
  "Blossom",
  "Dune",
  "Nebula",
  "Glacier",
  "Ember",
  "Mist",
])
export type WallpaperName = typeof WallpaperName.Type

export const PhotoName = Schema.Literals([
  "Waves",
  "Flow",
  "Yosemite",
  "Dolomites",
  "MountainLayers",
  "Orbit",
  "DuskRidges",
  "MistyForest",
  "CloudSea",
  "NoctilucentClouds",
])
export type PhotoName = typeof PhotoName.Type

export const MediaBackground = Schema.TaggedUnion({
  None: {},
  Color: { color: HexColor },
  Gradient: { from: HexColor, to: HexColor, angle: Schema.Int },
  Wallpaper: { name: WallpaperName },
  Photo: { name: PhotoName },
  Image: { backdropId: MediaId },
})
export type MediaBackground = typeof MediaBackground.Type

export const MediaAmount = Schema.Literals(["None", "Small", "Medium", "Large"])
export type MediaAmount = typeof MediaAmount.Type

export const MediaScale = Schema.Literals([1, 0.75, 0.5, 0.25])
export type MediaScale = typeof MediaScale.Type

export const MediaFrame = Schema.Literals(["None", "MacWindow", "Safari"])
export type MediaFrame = typeof MediaFrame.Type

export const FrameScheme = Schema.Literals(["Light", "Dark"])
export type FrameScheme = typeof FrameScheme.Type

export const MediaEdit = Schema.Struct({
  background: MediaBackground,
  // Defaulted rather than required: an edit kept before these were offered would otherwise be
  // read as no edit at all, losing the rest of it
  backgroundBlur: MediaAmount.pipe(Schema.withDecodingDefaultKey(Effect.succeed("None" as const))),
  backgroundGrayscale: Schema.Boolean.pipe(Schema.withDecodingDefaultKey(Effect.succeed(false))),
  frame: MediaFrame,
  frameScheme: FrameScheme,
  padding: MediaAmount,
  roundness: MediaAmount,
  shadow: MediaAmount,
  scale: MediaScale,
})
export type MediaEdit = typeof MediaEdit.Type

export const uneditedMedia: MediaEdit = {
  background: { _tag: "None" },
  backgroundBlur: "None",
  backgroundGrayscale: false,
  frame: "None",
  frameScheme: "Light",
  padding: "None",
  roundness: "None",
  shadow: "None",
  scale: 1,
}

// Not left with no padding when a window is first put around the picture: the window would fill the
// picture's width, with nothing of the background around it
export const frameChangeOf = (edit: MediaEdit, frame: MediaFrame): Partial<MediaEdit> =>
  edit.frame === "None" && frame !== "None" && edit.padding === "None"
    ? { frame, padding: "Medium" }
    : { frame }

const Size = Schema.Struct({ width: Schema.Number, height: Schema.Number })

export const PageLink = Schema.Struct({ text: Schema.String, href: Schema.String })
export type PageLink = typeof PageLink.Type

// Not required: a screenshot kept before these were read would otherwise lose all that's told of it
const ReadLater = Schema.NullOr(Schema.String).pipe(
  Schema.withDecodingDefaultKey(Effect.succeed(null)),
)

export const ScreenshotContext = Schema.Struct({
  favIconUrl: Schema.NullOr(Schema.String),
  description: Schema.NullOr(Schema.String),
  language: Schema.NullOr(Schema.String),
  colorScheme: Schema.NullOr(Schema.Literals(["Light", "Dark"])),
  viewport: Schema.NullOr(Size),
  pixelRatio: Schema.NullOr(Schema.Number),
  zoom: Schema.NullOr(Schema.Number),
  scroll: Schema.NullOr(Schema.Struct({ top: Schema.Number, height: Schema.Number })),
  window: Schema.NullOr(Schema.Struct({ ...Size.fields, state: Schema.NullOr(Schema.String) })),
  browser: Schema.NullOr(Schema.String),
  system: Schema.NullOr(Schema.String),
  locale: Schema.NullOr(Schema.String),
  timeZone: Schema.NullOr(Schema.String),
  spaceName: Schema.NullOr(Schema.String),
  canonicalUrl: ReadLater,
  siteName: ReadLater,
  author: ReadLater,
  publishedAt: ReadLater,
  selectedText: ReadLater,
  visibleText: ReadLater,
  topText: ReadLater,
  links: Schema.Array(PageLink).pipe(Schema.withDecodingDefaultKey(Effect.succeed([]))),
  fileSize: Schema.Number,
})
export type ScreenshotContext = typeof ScreenshotContext.Type

const MediaDetails = {
  id: MediaId,
  createdAt: Schema.Number,
  width: Schema.Int,
  height: Schema.Int,
}

export const MediaItem = Schema.Struct({
  ...MediaDetails,
  kind: Schema.Literals(["Screenshot"]),
  title: Schema.String,
  pageUrl: Schema.String,
  context: Schema.NullOr(ScreenshotContext),
  edit: MediaEdit,
  // Not required: a piece kept before this was told would be dropped. It's taken as seen, so as
  // not to be told of as new
  viewed: Schema.Boolean.pipe(Schema.withDecodingDefaultKey(Effect.succeed(true))),
})
export type MediaItem = typeof MediaItem.Type

export const Backdrop = Schema.Struct({ ...MediaDetails, kind: Schema.Literals(["Backdrop"]) })
export type Backdrop = typeof Backdrop.Type

const decodeItem = Schema.decodeUnknownOption(
  Schema.Struct({
    ...MediaItem.fields,
    edit: Schema.Unknown,
    context: Schema.optionalKey(Schema.Unknown),
  }),
)
const decodeEdit = Schema.decodeUnknownOption(MediaEdit)
const decodeContext = Schema.decodeUnknownOption(ScreenshotContext)
const decodeBackdrop = Schema.decodeUnknownOption(Backdrop)

// Not dropped for an edit or a context that can't be read, as one kept by an older version: the
// picture is what matters, and it's kept unedited, with nothing told of it
export const mediaItemOf = (details: unknown): Option.Option<MediaItem> =>
  Option.map(decodeItem(details), (item) => ({
    ...item,
    context: Option.getOrNull(decodeContext(item.context)),
    edit: Option.getOrElse(decodeEdit(item.edit), () => uneditedMedia),
  }))

export const backdropOf = (details: unknown): Option.Option<Backdrop> => decodeBackdrop(details)
