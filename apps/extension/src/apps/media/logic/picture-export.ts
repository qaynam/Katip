import {
  addressShownOf,
  FRAME_COLORS,
  type MediaBackground,
  type MediaEdit,
  type MediaId,
  type MediaLayout,
  mediaLayoutOf,
  type PhotoName,
  TRAFFIC_LIGHTS,
  WALLPAPERS,
} from "#modules/media"
import { ADDRESS_FONT, filterOf, SHADOW_COLOR } from "./preview"

type Context = OffscreenCanvasRenderingContext2D

export interface ExportSources {
  readonly pageUrl: string
  readonly backdropOf: (id: MediaId) => Promise<Blob | null>
  readonly photoOf: (name: PhotoName) => Promise<Blob>
}

const linearGradientOf = (
  context: Context,
  paint: Extract<MediaBackground, { _tag: "Gradient" }>,
  layout: MediaLayout,
) => {
  const radians = (paint.angle * Math.PI) / 180
  const dx = Math.sin(radians)
  const dy = -Math.cos(radians)
  const half = (Math.abs(layout.width * dx) + Math.abs(layout.height * dy)) / 2
  const middle = { x: layout.width / 2, y: layout.height / 2 }
  const gradient = context.createLinearGradient(
    middle.x - dx * half,
    middle.y - dy * half,
    middle.x + dx * half,
    middle.y + dy * half,
  )
  gradient.addColorStop(0, paint.from)
  gradient.addColorStop(1, paint.to)
  return gradient
}

// Not faded to a "transparent" black, which would gray the edge of every glow
const clearOf = (hex: string) => `${hex}00`

const paintCovering = async (context: Context, layout: MediaLayout, file: Blob) => {
  const image = await createImageBitmap(file)
  const scale = Math.max(layout.width / image.width, layout.height / image.height)
  const width = image.width * scale
  const height = image.height * scale
  context.drawImage(image, (layout.width - width) / 2, (layout.height - height) / 2, width, height)
  image.close()
}

const paintBackground = async (context: Context, layout: MediaLayout, sources: ExportSources) => {
  const paint = layout.background
  const all = [0, 0, layout.width, layout.height] as const
  switch (paint._tag) {
    case "None":
      return
    case "Color":
      context.fillStyle = paint.color
      context.fillRect(...all)
      return
    case "Gradient":
      context.fillStyle = linearGradientOf(context, paint, layout)
      context.fillRect(...all)
      return
    case "Wallpaper": {
      const { base, glows } = WALLPAPERS[paint.name]
      const longer = Math.max(layout.width, layout.height)
      context.fillStyle = base
      context.fillRect(...all)
      for (const glow of glows) {
        const x = glow.x * layout.width
        const y = glow.y * layout.height
        const gradient = context.createRadialGradient(x, y, 0, x, y, glow.reach * longer)
        gradient.addColorStop(0, glow.color)
        gradient.addColorStop(1, clearOf(glow.color))
        context.fillStyle = gradient
        context.fillRect(...all)
      }
      return
    }
    case "Photo":
      await paintCovering(context, layout, await sources.photoOf(paint.name))
      return
    case "Image": {
      const file = await sources.backdropOf(paint.backdropId)
      if (file !== null) await paintCovering(context, layout, file)
      return
    }
  }
}

// Not painted through the filter where it ends up: blurred there, the background would fade to
// see-through along the picture's edges. Painted apart, it's drawn through the filter larger instead
const paintBackgroundWithEffect = async (
  context: Context,
  layout: MediaLayout,
  sources: ExportSources,
) => {
  const effect = layout.backgroundEffect
  if (effect === null) {
    await paintBackground(context, layout, sources)
    return
  }
  const apart = new OffscreenCanvas(layout.width, layout.height)
  const apartContext = apart.getContext("2d")
  if (apartContext === null) throw new Error("the canvas can't be drawn on")
  await paintBackground(apartContext, layout, sources)
  context.save()
  context.filter = filterOf(effect, (pixels) => `${pixels}px`)
  context.translate(layout.width / 2, layout.height / 2)
  context.scale(effect.scale, effect.scale)
  context.drawImage(apart, -layout.width / 2, -layout.height / 2)
  context.restore()
}

const fittedText = (context: Context, text: string, width: number) => {
  if (context.measureText(text).width <= width) return text
  let cut = text
  while (cut.length > 0 && context.measureText(`${cut}…`).width > width) cut = cut.slice(0, -1)
  return `${cut}…`
}

const paintTitleBar = (context: Context, layout: MediaLayout, pageUrl: string) => {
  const frame = layout.frame
  if (frame === null) return
  const { left, top, width } = layout.window
  const colors = FRAME_COLORS[frame.scheme]
  context.fillStyle = colors.bar
  context.fillRect(left, top, width, frame.titleBar)
  context.fillStyle = colors.edge
  context.fillRect(left, top + frame.titleBar - 1, width, 1)
  const middle = top + frame.titleBar / 2
  TRAFFIC_LIGHTS.forEach((color, index) => {
    const x =
      left +
      frame.lights.inset +
      frame.lights.size / 2 +
      index * (frame.lights.size + frame.lights.gap)
    context.fillStyle = color
    context.beginPath()
    context.arc(x, middle, frame.lights.size / 2, 0, Math.PI * 2)
    context.fill()
  })
  const address = frame.address
  if (address === null) return
  const fieldLeft = left + (width - address.width) / 2
  context.fillStyle = colors.address
  context.beginPath()
  context.roundRect(
    fieldLeft,
    middle - address.height / 2,
    address.width,
    address.height,
    address.radius,
  )
  context.fill()
  context.fillStyle = colors.text
  context.font = `${address.fontSize}px ${ADDRESS_FONT}`
  context.textAlign = "center"
  context.textBaseline = "middle"
  context.fillText(
    fittedText(context, addressShownOf(pageUrl), address.width - address.height),
    fieldLeft + address.width / 2,
    middle,
  )
}

export const exportPicture = async (
  file: Blob,
  edit: MediaEdit,
  sources: ExportSources,
): Promise<Blob> => {
  const bitmap = await createImageBitmap(file)
  const layout = mediaLayoutOf({ width: bitmap.width, height: bitmap.height }, edit)
  const canvas = new OffscreenCanvas(layout.width, layout.height)
  const context = canvas.getContext("2d")
  if (context === null) throw new Error("the canvas can't be drawn on")
  await paintBackgroundWithEffect(context, layout, sources)
  const { window, picture, radius } = layout
  const outline = () => {
    context.beginPath()
    context.roundRect(window.left, window.top, window.width, window.height, radius)
  }
  if (layout.shadow !== null) {
    // Not cast by the window itself: drawn clipped to its rounded corners, it would clip its shadow
    context.save()
    context.shadowColor = SHADOW_COLOR
    context.shadowBlur = layout.shadow.blur
    context.shadowOffsetY = layout.shadow.drop
    outline()
    context.fill()
    context.restore()
  }
  context.save()
  outline()
  context.clip()
  paintTitleBar(context, layout, sources.pageUrl)
  context.drawImage(bitmap, picture.left, picture.top, picture.width, picture.height)
  context.restore()
  bitmap.close()
  return canvas.convertToBlob({ type: "image/png" })
}
