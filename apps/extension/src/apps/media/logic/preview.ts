import {
  type MediaBackground,
  type MediaId,
  type MediaLayout,
  PHOTOS,
  type PhotoName,
  type Rect,
  WALLPAPERS,
} from "#modules/media"

export interface BackgroundUrls {
  readonly backdropOf: (id: MediaId) => string | null
  readonly photoOf: (name: PhotoName) => string | null
}

export const SHADOW_COLOR = "rgb(0 0 0 / 0.35)"

export const ADDRESS_FONT = `-apple-system, BlinkMacSystemFont, "Helvetica Neue", sans-serif`

// Not a share of the screen alone: in a short window, the picture would run past the bottom of the
// stage it's shown on
const PREVIEW_HEIGHT = "min(100cqh, 70svh)"

const percentOf = (part: number, whole: number) => `${(part / whole) * 100}%`

export const cssBackgroundOf = (
  background: MediaBackground,
  size: { readonly width: number; readonly height: number },
  urls: BackgroundUrls,
): string | null => {
  switch (background._tag) {
    case "None":
      return null
    case "Color":
      return background.color
    case "Gradient":
      return `linear-gradient(${background.angle}deg, ${background.from}, ${background.to})`
    case "Wallpaper": {
      const { base, glows } = WALLPAPERS[background.name]
      const longer = Math.max(size.width, size.height)
      // Not in percents, which a circle's size can't be given in: in shares of the box's width
      const glowsOnTop = [...glows]
        .reverse()
        .map(
          (glow) =>
            `radial-gradient(circle ${((glow.reach * longer) / size.width) * 100}cqw at ${glow.x * 100}% ${glow.y * 100}%, ${glow.color}, transparent)`,
        )
      return [...glowsOnTop, base].join(", ")
    }
    case "Photo": {
      const { tone } = PHOTOS[background.name]
      const url = urls.photoOf(background.name)
      return url === null ? tone : `url("${url}") center / cover no-repeat, ${tone}`
    }
    case "Image": {
      const url = urls.backdropOf(background.backdropId)
      return url === null ? null : `url("${url}") center / cover no-repeat`
    }
  }
}

export const filterOf = (
  effect: NonNullable<MediaLayout["backgroundEffect"]>,
  lengthOf: (pixels: number) => string,
): string =>
  [
    ...(effect.blur === 0 ? [] : [`blur(${lengthOf(effect.blur)})`]),
    ...(effect.grayscale ? ["grayscale(1)"] : []),
  ].join(" ")

const rectOf = (rect: Rect, layout: MediaLayout) => ({
  left: percentOf(rect.left, layout.width),
  top: percentOf(rect.top, layout.height),
  width: percentOf(rect.width, layout.width),
  height: percentOf(rect.height, layout.height),
})

export const previewOf = (layout: MediaLayout, urls: BackgroundUrls) => {
  const { width, height, frame } = layout
  const widths = (length: number) => `${(length / width) * 100}cqw`
  return {
    frameWidth: `min(100%, ${width}px, calc(${PREVIEW_HEIGHT} * ${width / height}))`,
    aspectRatio: `${width} / ${height}`,
    background: cssBackgroundOf(layout.background, layout, urls),
    backgroundEffect:
      layout.backgroundEffect === null
        ? null
        : {
            filter: filterOf(layout.backgroundEffect, widths),
            transform: `scale(${layout.backgroundEffect.scale})`,
          },
    window: rectOf(layout.window, layout),
    radius: widths(layout.radius),
    shadow:
      layout.shadow === null
        ? null
        : `0 ${widths(layout.shadow.drop)} ${widths(layout.shadow.blur)} ${SHADOW_COLOR}`,
    frame:
      frame === null
        ? null
        : {
            kind: frame.kind,
            scheme: frame.scheme,
            titleBar: widths(frame.titleBar),
            light: widths(frame.lights.size),
            lightGap: widths(frame.lights.gap),
            lightInset: widths(frame.lights.inset),
            address:
              frame.address === null
                ? null
                : {
                    width: widths(frame.address.width),
                    height: widths(frame.address.height),
                    radius: widths(frame.address.radius),
                    fontSize: widths(frame.address.fontSize),
                  },
          },
  }
}
