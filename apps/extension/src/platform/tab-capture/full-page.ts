export interface PageMeasure {
  readonly viewportWidth: number
  readonly viewportHeight: number
  readonly scrollHeight: number
  readonly scrollLeft: number
  readonly scrollTop: number
  readonly pixelRatio: number
}

const MAX_CANVAS_SIDE = 32_767
const MAX_CANVAS_AREA = 16_384 * 16_384

const MAX_FRAMES = 60

export const framePlanOf = (
  page: PageMeasure,
): { readonly tops: ReadonlyArray<number>; readonly height: number } => {
  const viewport = Math.max(1, Math.floor(page.viewportHeight))
  const deviceWidth = Math.max(1, page.viewportWidth * page.pixelRatio)
  const largestDeviceHeight = Math.min(MAX_CANVAS_SIDE, Math.floor(MAX_CANVAS_AREA / deviceWidth))
  const height = Math.max(
    viewport,
    Math.min(
      Math.floor(page.scrollHeight),
      Math.floor(largestDeviceHeight / page.pixelRatio),
      viewport * MAX_FRAMES,
    ),
  )
  const tops: Array<number> = []
  for (let top = 0; top < height; top += viewport) {
    const placed = Math.min(top, height - viewport)
    if (tops.at(-1) !== placed) tops.push(placed)
  }
  return { tops, height }
}

// Not sharing MARK or helpers among the functions run in the page: Chrome sends each one there as
// source text, without what's outside it
export const measurePage = (): PageMeasure => {
  const scroller = document.scrollingElement ?? document.documentElement
  return {
    viewportWidth: window.innerWidth,
    viewportHeight: window.innerHeight,
    scrollHeight: Math.max(scroller.scrollHeight, document.body?.scrollHeight ?? 0),
    scrollLeft: window.scrollX,
    scrollTop: window.scrollY,
    pixelRatio: window.devicePixelRatio,
  }
}

export const scrollPageTo = async (top: number, hidesFixed: boolean): Promise<number> => {
  const MARK = "data-katip-screenshot-hidden"
  if (hidesFixed) {
    for (const element of document.querySelectorAll<HTMLElement>("body *")) {
      if (element.hasAttribute(MARK)) continue
      const { position } = getComputedStyle(element)
      if (position !== "fixed" && position !== "sticky") continue
      // Not cleared once done: what the page set inline is kept here, to be put back
      element.setAttribute(
        MARK,
        JSON.stringify([
          element.style.getPropertyValue("visibility"),
          element.style.getPropertyPriority("visibility"),
        ]),
      )
      element.style.setProperty("visibility", "hidden", "important")
    }
  }
  // Not smooth, as a page may ask of every scroll: the picture would catch it on the way
  window.scrollTo({ top, left: 0, behavior: "instant" })
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  return window.scrollY
}

export const restorePage = (left: number, top: number): void => {
  const MARK = "data-katip-screenshot-hidden"
  for (const element of document.querySelectorAll<HTMLElement>(`[${MARK}]`)) {
    const [value, priority] = JSON.parse(element.getAttribute(MARK) ?? '["",""]') as [
      string,
      string,
    ]
    if (value === "") element.style.removeProperty("visibility")
    else element.style.setProperty("visibility", value, priority)
    element.removeAttribute(MARK)
  }
  window.scrollTo({ top, left, behavior: "instant" })
}

const bitmapOf = async (dataUrl: string) => createImageBitmap(await (await fetch(dataUrl)).blob())

export const stitchFrames = async (
  frames: ReadonlyArray<{ readonly top: number; readonly image: string }>,
  height: number,
  viewportWidth: number,
): Promise<Blob> => {
  const [first, ...rest] = frames
  if (first === undefined) throw new Error("no picture of the page was taken")
  // Not decoded all at once: each picture of a large screen takes tens of megabytes
  const firstBitmap = await bitmapOf(first.image)
  const scale = firstBitmap.width / viewportWidth
  const canvas = new OffscreenCanvas(firstBitmap.width, Math.round(height * scale))
  const context = canvas.getContext("2d")
  if (context === null) throw new Error("the canvas can't be drawn on")
  context.drawImage(firstBitmap, 0, Math.round(first.top * scale))
  firstBitmap.close()
  for (const frame of rest) {
    const bitmap = await bitmapOf(frame.image)
    context.drawImage(bitmap, 0, Math.round(frame.top * scale))
    bitmap.close()
  }
  return canvas.convertToBlob({ type: "image/png" })
}
