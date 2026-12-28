import type { TextDirection } from "#modules/i18n"

/** What the notice of a screenshot just taken shows, and what it does. */
export interface ScreenshotNotice {
  /** The language tag of Katip's language, which the notice is written and laid out in. */
  readonly lang: string
  readonly dir: TextDirection
  /** The screenshot, as a PNG data URL. */
  readonly picture: string
  readonly title: string
  /** Shown under the title: where the screenshot went, as whether it was copied. */
  readonly status: string
  /** Whether `status` tells of something that went wrong, as a copy that failed. */
  readonly isAlert: boolean
  /** The button that opens the screenshot to edit, which posts `message` on a port of `portName`. */
  readonly edit: { readonly label: string; readonly portName: string; readonly message: unknown }
}

/**
 * Flashes the page white, as a phone does when it takes a screenshot, and shrinks the screenshot
 * into a notice at the top of the page, on the side its lines end on, with a button to edit it.
 *
 * @remarks
 * Injected into a tab as the `func` of `chrome.scripting.executeScript`. Chrome sends the function
 * as source text, so it cannot reach outer variables or imports: every value it uses, constants
 * included, is written inside it.
 *
 * Drawn inside a Shadow DOM so that the page's CSS and the notice's CSS cannot affect each other.
 */
export const showScreenshotToast = (notice: ScreenshotNotice): void => {
  const flashMs = 800
  const shrinkDelayMs = 240
  const shrinkMs = 950
  const showMs = 320
  const stayMs = 6_000
  const leaveMs = 360
  const thumbnailWidth = 248

  // Not fetched from its data URL: a page's Content Security Policy may forbid that
  const binary = atob(notice.picture.slice(notice.picture.indexOf(",") + 1))
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index)
  const file = new Blob([bytes], { type: "image/png" })

  const style = `
:host {
  all: initial;
}

.flash {
  position: fixed;
  inset: 0;
  z-index: 2147483647;
  background: rgb(255 255 255);
  pointer-events: none;
  animation: katip-flash ${flashMs}ms cubic-bezier(0.3, 0.5, 0.3, 1) forwards;
}

/* Not drawn in the notice from the start: shrunk into it from over the page, it shows where the
   picture came from */
.shot {
  position: fixed;
  top: 0;
  left: 0;
  z-index: 2147483646;
  width: 100vw;
  height: 100vh;
  transform-origin: 0 0;
  pointer-events: none;
}

.card {
  --background: rgb(250 250 252 / 0.78);
  --text: rgb(28 28 31 / 0.92);
  --muted: rgb(28 28 31 / 0.56);
  --alert: #d0362c;
  --border: rgb(0 0 0 / 0.1);
  --shadow: 0 18px 44px rgb(0 0 0 / 0.2), 0 2px 6px rgb(0 0 0 / 0.08);
  --enters-from: calc(100% + 24px);

  position: fixed;
  top: 16px;
  inset-inline-end: 16px;
  z-index: 2147483647;
  box-sizing: border-box;
  width: ${thumbnailWidth + 16}px;
  max-width: calc(100vw - 32px);
  padding: 8px;
  border: 0.5px solid var(--border);
  border-radius: 16px;
  background: var(--background);
  box-shadow: var(--shadow);
  color: var(--text);
  font: 500 13px/1.35 -apple-system, BlinkMacSystemFont, "SF Pro Text", "Hiragino Sans",
    "Hiragino Kaku Gothic ProN", "Noto Sans JP", system-ui, sans-serif;
  letter-spacing: -0.003em;
  -webkit-font-smoothing: antialiased;
  -webkit-user-select: none;
  user-select: none;
  -webkit-backdrop-filter: blur(28px) saturate(1.6);
  backdrop-filter: blur(28px) saturate(1.6);
}

/* Not left out of the layout before it's shown: the screenshot is shrunk into its picture's place */
.card.waiting {
  opacity: 0;
}

.card.shown {
  animation: katip-card-in ${showMs}ms cubic-bezier(0.2, 0.8, 0.2, 1) both;
}

/* Slid in from the side its lines end on, which translateX doesn't follow by itself */
.card[dir="rtl"] {
  --enters-from: calc(-100% - 24px);
}

.card.leaving {
  animation: katip-card-out ${leaveMs}ms cubic-bezier(0.4, 0, 1, 1) forwards;
}

@media (prefers-color-scheme: dark) {
  .card {
    --background: rgb(34 34 40 / 0.74);
    --text: rgb(255 255 255 / 0.92);
    --muted: rgb(255 255 255 / 0.56);
    --alert: #ff7a70;
    --border: rgb(255 255 255 / 0.12);
    --shadow: 0 18px 44px rgb(0 0 0 / 0.46), 0 2px 6px rgb(0 0 0 / 0.24);
  }
}

.picture {
  display: block;
  width: 100%;
  margin: 0;
  padding: 0;
  overflow: hidden;
  border: none;
  border-radius: 9px;
  background: rgb(127 127 127 / 0.16);
  box-shadow: inset 0 0 0 0.5px var(--border);
  cursor: pointer;
}

.picture canvas {
  display: block;
  width: 100%;
  height: auto;
}

.row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 2px 2px 6px;
}

.text {
  flex: 1 1 auto;
  min-width: 0;
}

.title,
.status {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.title {
  font-weight: 600;
}

.status {
  color: var(--muted);
  font-size: 12px;
  font-weight: 400;
}

.status.alert {
  color: var(--alert);
}

.edit {
  display: grid;
  flex: none;
  place-items: center;
  width: 30px;
  height: 30px;
  margin: 0;
  padding: 0;
  border: 0.5px solid var(--border);
  border-radius: 9px;
  background: transparent;
  color: var(--text);
  cursor: pointer;
}

.edit:hover {
  background: rgb(0 0 0 / 0.06);
}

@media (prefers-color-scheme: dark) {
  .edit:hover {
    background: rgb(255 255 255 / 0.1);
  }
}

.picture:focus-visible,
.edit:focus-visible {
  outline: 2px solid var(--muted);
  outline-offset: 2px;
}

svg {
  width: 16px;
  height: 16px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.5;
  stroke-linecap: round;
  stroke-linejoin: round;
}

@keyframes katip-flash {
  from {
    opacity: 0.94;
  }
  to {
    opacity: 0;
  }
}

@keyframes katip-card-in {
  from {
    opacity: 0;
    transform: scale(0.97);
  }
}

@keyframes katip-card-out {
  to {
    opacity: 0;
    transform: translateX(var(--enters-from));
  }
}

@keyframes katip-fade-in {
  from {
    opacity: 0;
  }
}

@keyframes katip-fade-out {
  to {
    opacity: 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .flash {
    display: none;
  }

  .card.shown {
    animation: katip-fade-in 200ms ease both;
  }

  .card.leaving {
    animation: katip-fade-out ${leaveMs}ms ease forwards;
  }
}
`

  // Each injection is a fresh copy of this function with no reference to the previous notice,
  // so the previous one is found in the DOM
  document
    .querySelectorAll("katip-screenshot, katip-toast")
    .forEach((previous) => previous.remove())

  const host = document.createElement("katip-screenshot")
  const root = host.attachShadow({ mode: "open" })
  const styleElement = document.createElement("style")
  styleElement.textContent = style

  const flash = document.createElement("div")
  flash.className = "flash"
  flash.addEventListener("animationend", () => flash.remove())

  const card = document.createElement("div")
  card.className = "card waiting"
  // Given rather than left to :host's all: initial, which leaves out direction: the notice would
  // take the page's, and a page written right to left would lay out an English one the other way
  card.lang = notice.lang
  card.dir = notice.dir

  const edit = () => {
    chrome.runtime.connect({ name: notice.edit.portName }).postMessage(notice.edit.message)
    host.remove()
  }

  const picture = document.createElement("button")
  picture.className = "picture"
  picture.type = "button"
  picture.tabIndex = -1
  picture.setAttribute("aria-hidden", "true")
  picture.addEventListener("click", edit)
  const canvas = document.createElement("canvas")
  picture.append(canvas)

  const svgNamespace = "http://www.w3.org/2000/svg"
  const icon = document.createElementNS(svgNamespace, "svg")
  icon.setAttribute("viewBox", "0 0 16 16")
  icon.setAttribute("aria-hidden", "true")
  for (const d of ["M10.75 2.75 13.25 5.25 6 12.5 3 13 3.5 10z", "M9.25 4.25 11.75 6.75"]) {
    const stroke = document.createElementNS(svgNamespace, "path")
    stroke.setAttribute("d", d)
    icon.append(stroke)
  }
  const editButton = document.createElement("button")
  editButton.className = "edit"
  editButton.type = "button"
  editButton.title = notice.edit.label
  editButton.setAttribute("aria-label", notice.edit.label)
  editButton.append(icon)
  editButton.addEventListener("click", edit)

  const title = document.createElement("div")
  title.className = "title"
  title.textContent = notice.title
  const status = document.createElement("div")
  status.className = notice.isAlert ? "status alert" : "status"
  status.textContent = notice.status
  const text = document.createElement("div")
  text.className = "text"
  text.setAttribute("role", "status")
  text.append(title, status)

  const row = document.createElement("div")
  row.className = "row"
  row.append(text, editButton)
  card.append(picture, row)
  root.append(styleElement, flash, card)
  // Not under body: a transform on body would make the fixed position relative to body
  document.documentElement.append(host)

  let removal: ReturnType<typeof setTimeout> | undefined
  const leave = () => {
    card.classList.add("leaving")
    setTimeout(() => host.remove(), leaveMs)
  }
  const stay = () => {
    clearTimeout(removal)
    removal = setTimeout(leave, showMs + stayMs)
  }
  // Not left to leave while it's pointed at: the pointer is on its way to the button
  card.addEventListener("pointerenter", () => clearTimeout(removal))
  card.addEventListener("pointerleave", stay)
  const show = () => {
    if (!card.classList.contains("waiting")) return
    card.classList.replace("waiting", "shown")
    stay()
  }

  const drawn = (bitmap: ImageBitmap, into: HTMLCanvasElement, width: number) => {
    const scale = Math.min(1, (width * devicePixelRatio) / bitmap.width)
    into.width = Math.max(1, Math.round(bitmap.width * scale))
    into.height = Math.max(1, Math.round(bitmap.height * scale))
    into.getContext("2d")?.drawImage(bitmap, 0, 0, into.width, into.height)
    return into
  }
  const isStill = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false
  // Not drawn through an <img>: a page's Content Security Policy may forbid images it didn't load
  void createImageBitmap(file)
    .then(async (bitmap) => {
      drawn(bitmap, canvas, thumbnailWidth)
      if (isStill) {
        bitmap.close()
        show()
        return
      }
      const shot = drawn(bitmap, document.createElement("canvas"), innerWidth)
      bitmap.close()
      shot.className = "shot"
      root.insertBefore(shot, flash)
      const into = picture.getBoundingClientRect()
      const scale = into.width / innerWidth
      const flight = shot.animate(
        [
          { transform: "none", borderRadius: "0", boxShadow: "0 0 0 rgb(0 0 0 / 0)" },
          {
            transform: `translate(${into.left}px, ${into.top}px) scale(${scale}, ${into.height / innerHeight})`,
            borderRadius: `${9 / scale}px`,
            boxShadow: `0 ${12 / scale}px ${32 / scale}px rgb(0 0 0 / 0.28)`,
          },
        ],
        {
          duration: shrinkMs,
          delay: shrinkDelayMs,
          easing: "cubic-bezier(0.45, 0, 0.2, 1)",
          fill: "forwards",
        },
      )
      await flight.finished
      show()
      await shot.animate([{ opacity: 1 }, { opacity: 0 }], { duration: showMs, fill: "forwards" })
        .finished
      shot.remove()
    })
    .catch(show)
}
