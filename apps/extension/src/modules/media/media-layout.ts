import type { FrameScheme, MediaAmount, MediaBackground, MediaEdit, MediaFrame } from "./media-item"

const PADDING: Readonly<Record<MediaAmount, number>> = {
  None: 0,
  Small: 0.04,
  Medium: 0.08,
  Large: 0.14,
}
const ROUNDNESS: Readonly<Record<MediaAmount, number>> = {
  None: 0,
  Small: 0.012,
  Medium: 0.025,
  Large: 0.05,
}
const SHADOW: Readonly<Record<MediaAmount, { readonly blur: number; readonly drop: number }>> = {
  None: { blur: 0, drop: 0 },
  Small: { blur: 0.02, drop: 0.006 },
  Medium: { blur: 0.045, drop: 0.014 },
  Large: { blur: 0.08, drop: 0.028 },
}

const BACKGROUND_BLUR: Readonly<Record<MediaAmount, number>> = {
  None: 0,
  Small: 0.008,
  Medium: 0.02,
  Large: 0.04,
}
const BLUR_REACH = 3

const TITLE_BAR: Readonly<Record<Exclude<MediaFrame, "None">, number>> = {
  MacWindow: 0.026,
  Safari: 0.042,
}
const LIGHT = 0.0115

export const FRAME_COLORS: Readonly<
  Record<
    FrameScheme,
    { readonly bar: string; readonly edge: string; readonly address: string; readonly text: string }
  >
> = {
  Light: { bar: "#ececee", edge: "#d6d6d8", address: "#ffffff", text: "#6e6e73" },
  Dark: { bar: "#2c2c2e", edge: "#141416", address: "#3a3a3c", text: "#aeaeb2" },
}

export const TRAFFIC_LIGHTS = ["#ff5f57", "#febc2e", "#28c840"] as const

export interface Rect {
  readonly left: number
  readonly top: number
  readonly width: number
  readonly height: number
}

export interface WindowFrame {
  readonly kind: Exclude<MediaFrame, "None">
  readonly scheme: FrameScheme
  readonly titleBar: number
  readonly lights: { readonly size: number; readonly gap: number; readonly inset: number }
  readonly address: {
    readonly width: number
    readonly height: number
    readonly radius: number
    readonly fontSize: number
  } | null
}

export interface MediaLayout {
  readonly width: number
  readonly height: number
  readonly window: Rect
  readonly picture: Rect
  readonly radius: number
  readonly shadow: { readonly blur: number; readonly drop: number } | null
  readonly background: MediaBackground
  readonly backgroundEffect: {
    readonly blur: number
    readonly scale: number
    readonly grayscale: boolean
  } | null
  readonly frame: WindowFrame | null
}

const frameOf = (edit: MediaEdit, pictureWidth: number): WindowFrame | null => {
  if (edit.frame === "None") return null
  const titleBar = Math.max(1, Math.round(pictureWidth * TITLE_BAR[edit.frame]))
  const size = Math.max(1, Math.round(pictureWidth * LIGHT))
  const addressHeight = Math.round(titleBar * 0.58)
  return {
    kind: edit.frame,
    scheme: edit.frameScheme,
    titleBar,
    lights: { size, gap: Math.round(size * 0.66), inset: Math.round(size * 1.1) },
    address:
      edit.frame === "Safari"
        ? {
            width: Math.round(pictureWidth * 0.42),
            height: addressHeight,
            radius: Math.round(addressHeight * 0.32),
            fontSize: Math.round(addressHeight * 0.5),
          }
        : null,
  }
}

export const mediaLayoutOf = (
  size: { readonly width: number; readonly height: number },
  edit: MediaEdit,
): MediaLayout => {
  const shorter = Math.min(size.width, size.height)
  const scaled = (share: number) => Math.round(shorter * share * edit.scale)
  const padding = scaled(PADDING[edit.padding])
  const pictureWidth = Math.max(1, Math.round(size.width * edit.scale))
  const pictureHeight = Math.max(1, Math.round(size.height * edit.scale))
  const frame = frameOf(edit, pictureWidth)
  const titleBar = frame?.titleBar ?? 0
  const shadow = SHADOW[edit.shadow]
  const width = pictureWidth + padding * 2
  const height = pictureHeight + titleBar + padding * 2
  const blurShare = BACKGROUND_BLUR[edit.backgroundBlur]
  // Not square for a window with no roundness chosen: a Mac's windows have rounded corners, and a
  // square one doesn't read as a window
  const roundness = frame !== null && edit.roundness === "None" ? "Small" : edit.roundness
  return {
    width,
    height,
    window: { left: padding, top: padding, width: pictureWidth, height: pictureHeight + titleBar },
    picture: { left: padding, top: padding + titleBar, width: pictureWidth, height: pictureHeight },
    radius: scaled(ROUNDNESS[roundness]),
    shadow:
      edit.shadow === "None" ? null : { blur: scaled(shadow.blur), drop: scaled(shadow.drop) },
    background: edit.background,
    backgroundEffect:
      edit.background._tag === "None" || (blurShare === 0 && !edit.backgroundGrayscale)
        ? null
        : {
            blur: Math.round(Math.min(width, height) * blurShare),
            scale: 1 + 2 * BLUR_REACH * blurShare,
            grayscale: edit.backgroundGrayscale,
          },
    frame,
  }
}

export const addressShownOf = (pageUrl: string): string => {
  if (!URL.canParse(pageUrl)) return ""
  const url = new URL(pageUrl)
  if (url.protocol !== "file:") return url.hostname.replace(/^www\./, "")
  const name = url.pathname.split("/").at(-1) ?? ""
  try {
    return decodeURIComponent(name)
  } catch {
    return name
  }
}
