import type { TextDirection } from "#modules/i18n"

/** What a notice on a page says. */
export interface PageNotice {
  /**
   * The language tag of Katip's language, which the notice is written and laid out in rather than
   * in the page's, as `lang` takes it.
   */
  readonly lang: string
  /** The direction Katip's language is written in, as `dir` takes it. */
  readonly dir: TextDirection
  /** `Done` marks it with a check, `Alert` with an exclamation mark, `Opened` with an arrow out. */
  readonly tone: "Done" | "Alert" | "Opened"
  /** Cut short with an ellipsis when too long for one line. */
  readonly title: string
  /** What a click does. A notice with something to click stays longer, to leave time to reach it. */
  readonly action?: PageNoticeAction
}

export type PageNoticeAction =
  /** The notice is a button, which posts `message` on a port of `portName` to the extension. */
  | { readonly _tag: "Post"; readonly portName: string; readonly message: unknown }
  /**
   * The notice has a button named `label` that shares the page at `url` through the system's share
   * menu. Left out on a page where the browser can't share.
   */
  | { readonly _tag: "Share"; readonly label: string; readonly title: string; readonly url: string }

/**
 * Shows a notice that slides in at the top of the page, on the side its lines end on, for a moment,
 * replacing any notice still on screen. Swiped back toward that side, it leaves at once. Its text is
 * shown as plain text, never parsed as HTML.
 *
 * @remarks
 * Injected into a tab as the `func` of `chrome.scripting.executeScript`. Chrome sends the function
 * as source text, so it cannot reach outer variables or imports: every value it uses, constants
 * included, is written inside it.
 *
 * Drawn inside a Shadow DOM so that the page's CSS and the notice's CSS cannot affect each other.
 */
export const showPageToast = (notice: PageNotice): void => {
  const { action } = notice
  // Not on a page that isn't served securely, nor in a browser without the share menu
  const canShare =
    action?._tag === "Share" &&
    typeof navigator.share === "function" &&
    (navigator.canShare?.({ title: action.title, url: action.url }) ?? true)
  const hasButton = action?._tag === "Post" || canShare
  const enterMs = 340
  const stayMs = hasButton ? 5_000 : 2_400
  const leaveMs = 260
  const style = `
:host {
  all: initial;
}

.notice {
  --background: rgb(250 250 252 / 0.74);
  --text: rgb(28 28 31 / 0.92);
  --muted: rgb(28 28 31 / 0.52);
  --border: rgb(0 0 0 / 0.1);
  --shadow: 0 14px 36px rgb(0 0 0 / 0.16), 0 2px 6px rgb(0 0 0 / 0.08);
  --badge: rgb(28 28 31 / 0.88);
  --badge-mark: rgb(255 255 255);
  --alert: #d0362c;
  --enters-from: calc(100% + 24px);

  position: fixed;
  top: 16px;
  inset-inline-end: 16px;
  z-index: 2147483647;
  display: flex;
  align-items: center;
  gap: 11px;
  box-sizing: border-box;
  min-width: 220px;
  max-width: min(360px, calc(100vw - 32px));
  padding-block: 11px;
  padding-inline: 12px 16px;
  border: 0.5px solid var(--border);
  border-radius: 14px;
  background: var(--background);
  box-shadow: var(--shadow);
  color: var(--text);
  font: 500 13px/1.35 -apple-system, BlinkMacSystemFont, "SF Pro Text", "Hiragino Sans",
    "Hiragino Kaku Gothic ProN", "Noto Sans JP", system-ui, sans-serif;
  letter-spacing: -0.003em;
  -webkit-font-smoothing: antialiased;
  -webkit-user-select: none;
  user-select: none;
  touch-action: pan-y;
  -webkit-backdrop-filter: blur(28px) saturate(1.6);
  backdrop-filter: blur(28px) saturate(1.6);
  animation:
    katip-notice-in ${enterMs}ms cubic-bezier(0.2, 0.9, 0.25, 1) both,
    katip-notice-out ${leaveMs}ms cubic-bezier(0.4, 0, 1, 1) ${enterMs + stayMs}ms forwards;
}

/* Slid in from the side its lines end on, which translateX doesn't follow by itself */
.notice[dir="rtl"] {
  --enters-from: calc(-100% - 24px);
}

/* Moved by a swipe from then on, rather than by the animations it came in and was to leave with */
.notice.dragging,
.notice.settling,
.notice.leaving {
  animation: none;
}

.notice.settling {
  transition:
    transform 200ms cubic-bezier(0.2, 0.9, 0.25, 1),
    opacity 200ms ease;
}

.notice.leaving {
  opacity: 0;
  transform: translateX(var(--enters-from));
  transition:
    transform var(--leave-ms) cubic-bezier(0.4, 0, 1, 1),
    opacity var(--leave-ms) ease;
}

@media (prefers-color-scheme: dark) {
  .notice {
    --background: rgb(34 34 40 / 0.7);
    --text: rgb(255 255 255 / 0.92);
    --muted: rgb(255 255 255 / 0.5);
    --border: rgb(255 255 255 / 0.12);
    --shadow: 0 16px 40px rgb(0 0 0 / 0.42), 0 2px 6px rgb(0 0 0 / 0.24);
    --badge: rgb(255 255 255 / 0.92);
    --badge-mark: rgb(28 28 31);
    --alert: #ff7a70;
  }
}

.badge {
  display: grid;
  flex: none;
  place-items: center;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  background: var(--badge);
  color: var(--badge-mark);
}

.alert .badge {
  background: var(--alert);
  color: rgb(255 255 255);
}

button.notice {
  margin: 0;
  text-align: start;
  cursor: pointer;
}

button.notice:hover {
  --background: rgb(250 250 252 / 0.9);
}

button.notice:focus-visible {
  outline: 2px solid var(--muted);
  outline-offset: 2px;
}

@media (prefers-color-scheme: dark) {
  button.notice:hover {
    --background: rgb(44 44 52 / 0.86);
  }
}

.go {
  flex: none;
  margin-inline-start: auto;
  color: var(--muted);
}

.share {
  display: grid;
  flex: none;
  place-items: center;
  width: 28px;
  height: 28px;
  margin-block: -4px;
  margin-inline: auto -6px;
  padding: 0;
  border: 0.5px solid var(--border);
  border-radius: 8px;
  background: transparent;
  color: var(--text);
  cursor: pointer;
}

.share svg {
  width: 16px;
  height: 16px;
  stroke-width: 1.5;
}

.share:hover {
  background: rgb(0 0 0 / 0.06);
}

.share:focus-visible {
  outline: 2px solid var(--muted);
  outline-offset: 2px;
}

@media (prefers-color-scheme: dark) {
  .share:hover {
    background: rgb(255 255 255 / 0.1);
  }
}

svg {
  width: 14px;
  height: 14px;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.title {
  overflow: hidden;
  min-width: 0;
  font-weight: 600;
  white-space: nowrap;
  text-overflow: ellipsis;
}

@keyframes katip-notice-in {
  from {
    opacity: 0;
    transform: translateX(var(--enters-from));
  }
}

@keyframes katip-notice-out {
  to {
    opacity: 0;
    transform: translateX(var(--enters-from));
  }
}

@keyframes katip-notice-fade-in {
  from {
    opacity: 0;
  }
}

@keyframes katip-notice-fade-out {
  to {
    opacity: 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .notice {
    animation:
      katip-notice-fade-in 160ms ease both,
      katip-notice-fade-out ${leaveMs}ms ease ${enterMs + stayMs}ms forwards;
  }

  .notice.leaving {
    transform: none;
  }
}
`

  const svgNamespace = "http://www.w3.org/2000/svg"
  const isAlert = notice.tone === "Alert"
  const iconOf = (strokes: ReadonlyArray<string>) => {
    const icon = document.createElementNS(svgNamespace, "svg")
    icon.setAttribute("viewBox", "0 0 16 16")
    icon.setAttribute("aria-hidden", "true")
    strokes.forEach((d) => {
      const stroke = document.createElementNS(svgNamespace, "path")
      stroke.setAttribute("d", d)
      icon.append(stroke)
    })
    return icon
  }

  // Each injection is a fresh copy of this function with no reference to the previous notice,
  // so the previous one is found in the DOM
  document.querySelectorAll("katip-toast").forEach((previous) => previous.remove())

  const host = document.createElement("katip-toast")
  const root = host.attachShadow({ mode: "open" })
  const styleElement = document.createElement("style")
  styleElement.textContent = style

  // Not markup through innerHTML: pages that enforce Trusted Types refuse it
  const badgeStrokes = {
    Done: ["M4.25 8.4l2.5 2.5 5-5.4"],
    Alert: ["M8 4.25v4.5", "M8 11.5v.25"],
    Opened: ["M5.25 10.75l5.5-5.5", "M6.25 5.25h4.5v4.5"],
  }[notice.tone]
  const badge = document.createElement("span")
  badge.className = "badge"
  badge.append(iconOf(badgeStrokes))

  const title = document.createElement("span")
  title.className = "title"
  title.textContent = notice.title

  const card: HTMLElement = document.createElement(action?._tag === "Post" ? "button" : "div")
  card.className = isAlert ? "notice alert" : "notice"
  // Given rather than left to :host's all: initial, which leaves out direction: the notice would
  // take the page's, and a page written right to left would lay out an English one the other way
  card.lang = notice.lang
  card.dir = notice.dir
  card.append(badge, title)
  if (action?._tag === "Post") {
    card.setAttribute("type", "button")
    const go = iconOf(["M6.5 4.5 10 8l-3.5 3.5"])
    go.setAttribute("class", "go")
    card.append(go)
    card.addEventListener("click", () => {
      chrome.runtime.connect({ name: action.portName }).postMessage(action.message)
      host.remove()
    })
  } else {
    card.setAttribute("role", isAlert ? "alert" : "status")
  }
  if (action?._tag === "Share" && canShare) {
    const share = document.createElement("button")
    share.className = "share"
    share.type = "button"
    share.setAttribute("aria-label", action.label)
    share.title = action.label
    share.append(
      iconOf(["M8 1.75v8", "M5.25 4.5 8 1.75l2.75 2.75", "M5.75 6.75h-2v7.5h8.5v-7.5h-2"]),
    )
    share.addEventListener("click", () => {
      // Closing the share menu without choosing anything rejects, which is nothing to report
      navigator.share({ title: action.title, url: action.url }).catch(() => undefined)
      host.remove()
    })
    card.append(share)
  }
  root.append(styleElement, card)
  // Not under body: a transform on body would make the fixed position relative to body
  document.documentElement.append(host)

  let removal = setTimeout(() => host.remove(), enterMs + stayMs + leaveMs)

  const leave = (ms: number) => {
    card.style.removeProperty("transform")
    card.style.removeProperty("opacity")
    card.style.setProperty("--leave-ms", `${ms}ms`)
    card.classList.remove("dragging", "settling")
    card.classList.add("leaving")
    setTimeout(() => host.remove(), ms)
  }

  // Along the side it came in from, the side its lines end on
  const outward = notice.dir === "rtl" ? -1 : 1
  const swipedAwayPx = 64
  const flickedAwayPxPerMs = 0.5
  let pressed: {
    readonly pointerId: number
    readonly startX: number
    lastX: number
    lastAt: number
    speed: number
  } | null = null
  let dragged = false
  card.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return
    dragged = false
    pressed = {
      pointerId: event.pointerId,
      startX: event.clientX,
      lastX: event.clientX,
      lastAt: event.timeStamp,
      speed: 0,
    }
  })
  card.addEventListener("pointermove", (event) => {
    if (pressed === null || event.pointerId !== pressed.pointerId) return
    const along = (event.clientX - pressed.startX) * outward
    if (!dragged) {
      // Not a drag until it has moved a little: a press that wobbles is still a click
      if (Math.abs(along) < 4) return
      dragged = true
      clearTimeout(removal)
      card.setPointerCapture(event.pointerId)
      card.classList.remove("settling")
      card.classList.add("dragging")
    }
    const elapsed = event.timeStamp - pressed.lastAt
    if (elapsed > 0) pressed.speed = ((event.clientX - pressed.lastX) * outward) / elapsed
    pressed.lastX = event.clientX
    pressed.lastAt = event.timeStamp
    // Held back when pulled the other way, toward the page, where it doesn't leave
    const moved = along > 0 ? along : along / 4
    card.style.transform = `translateX(${moved * outward}px)`
    card.style.opacity = String(1 - Math.min(Math.max(along, 0) / 240, 0.6))
  })
  const release = (event: PointerEvent) => {
    if (pressed === null || event.pointerId !== pressed.pointerId) return
    const along = (event.clientX - pressed.startX) * outward
    // Held still before being let go, it wasn't flicked
    const speed = event.timeStamp - pressed.lastAt < 100 ? pressed.speed : 0
    pressed = null
    if (!dragged) return
    if (along >= swipedAwayPx || (along > 0 && speed >= flickedAwayPxPerMs)) {
      leave(180)
      return
    }
    card.style.removeProperty("transform")
    card.style.removeProperty("opacity")
    card.classList.remove("dragging")
    card.classList.add("settling")
    removal = setTimeout(() => leave(leaveMs), stayMs)
  }
  card.addEventListener("pointerup", release)
  card.addEventListener("pointercancel", release)
  // A drag ends in a click where it was let go, which mustn't press the notice or its button
  card.addEventListener(
    "click",
    (event) => {
      if (!dragged) return
      event.stopPropagation()
      event.preventDefault()
    },
    { capture: true },
  )
}
