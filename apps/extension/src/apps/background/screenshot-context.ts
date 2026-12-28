import { Effect, Option, Schema } from "effect"
import { PageLink, type ScreenshotContext } from "#modules/media"
import { SettingsRepository } from "#modules/settings"
import { trackedTab } from "#modules/workspace"
import { type BrowserTab, Windows } from "#platform/browser"
import { Scripting } from "#platform/scripting"
import { TabPages } from "#platform/tab-pages"
import { ExtensionInfo } from "./extension-info"
import { KatipState } from "./katip-state"

// Not using helpers from outside the function: Chrome sends it to the page as source text
export const readPageFacts = (keepsText: boolean) => {
  const TEXT_LIMIT = 20_000
  const SELECTION_LIMIT = 5_000
  const LINK_LIMIT = 300
  const LINK_TEXT_LIMIT = 200
  const SPOT_TEXT_LENGTH = 16
  const SPOT_CANDIDATES = 30
  const flat = (text: string | null | undefined) => (text ?? "").replace(/\s+/g, " ").trim()
  const metaOf = (...selectors: ReadonlyArray<string>) => {
    for (const selector of selectors) {
      const content = flat(document.querySelector(selector)?.getAttribute("content"))
      if (content !== "") return content
    }
    return null
  }
  const scroller = document.scrollingElement ?? document.documentElement

  const linkedData: { author: string | null; siteName: string | null; publishedAt: string | null } =
    { author: null, siteName: null, publishedAt: null }
  const nameOf = (value: unknown): string | null => {
    if (typeof value === "string") return flat(value) || null
    if (Array.isArray(value)) {
      return (
        value
          .map(nameOf)
          .filter((name) => name !== null)
          .join(", ") || null
      )
    }
    return typeof value === "object" && value !== null && "name" in value
      ? nameOf(value.name)
      : null
  }
  const readLinkedData = (node: unknown): void => {
    if (Array.isArray(node)) return node.forEach(readLinkedData)
    if (typeof node !== "object" || node === null) return
    const record = node as Record<string, unknown>
    linkedData.author ??= nameOf(record["author"])
    linkedData.siteName ??= nameOf(record["publisher"])
    if (typeof record["datePublished"] === "string") {
      linkedData.publishedAt ??= flat(record["datePublished"]) || null
    }
    readLinkedData(record["@graph"])
  }
  for (const script of document.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      readLinkedData(JSON.parse(script.textContent ?? ""))
    } catch {
      continue
    }
  }

  const readText = () => {
    const lines: Array<string> = []
    let line = ""
    let lineBottom = Number.NEGATIVE_INFINITY
    let lastTop = Number.POSITIVE_INFINITY
    let length = 0
    const spots: Array<{ readonly text: string; readonly parent: Element }> = []
    const links = new Map<string, string>()
    const range = document.createRange()
    const inView = (rect: DOMRect) =>
      rect.width > 0 &&
      rect.height > 0 &&
      rect.bottom > 0 &&
      rect.right > 0 &&
      rect.top < window.innerHeight &&
      rect.left < window.innerWidth
    const endLine = () => {
      const ended = line.trim()
      if (ended !== "") {
        lines.push(ended)
        length += ended.length + 1
      }
      line = ""
    }
    const keepLink = (anchor: HTMLAnchorElement) => {
      const href = anchor.href
      if (href === "" || href.startsWith("javascript:") || links.has(href)) return
      if (links.size >= LINK_LIMIT || !inView(anchor.getBoundingClientRect())) return
      const text =
        flat(anchor.textContent) ||
        flat(anchor.getAttribute("aria-label")) ||
        flat(anchor.title) ||
        flat(anchor.querySelector("img")?.alt)
      links.set(href, text.slice(0, LINK_TEXT_LIMIT))
    }
    const visit = (root: Node): void => {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT)
      for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
        if (length >= TEXT_LIMIT) return
        if (node instanceof Element) {
          if (node instanceof HTMLAnchorElement) keepLink(node)
          if (node.shadowRoot !== null) visit(node.shadowRoot)
          continue
        }
        const parent = node.parentElement
        const raw = node.textContent ?? ""
        if (
          parent === null ||
          ["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE"].includes(parent.tagName)
        ) {
          continue
        }
        if (raw.trim() === "") {
          if (line !== "" && !line.endsWith(" ")) line += " "
          continue
        }
        range.selectNodeContents(node)
        const rect = range.getBoundingClientRect()
        if (!inView(rect) || !parent.checkVisibility({ visibilityProperty: true })) continue
        if (rect.top >= lineBottom - 1 || rect.bottom <= lastTop) {
          endLine()
          lineBottom = rect.bottom
        }
        line += raw.replace(/\s+/g, " ")
        lineBottom = Math.max(lineBottom, rect.bottom)
        lastTop = rect.top
        const text = flat(raw)
        if (rect.top >= 0 && text.length >= SPOT_TEXT_LENGTH && spots.length < SPOT_CANDIDATES) {
          spots.push({ text, parent })
        }
      }
    }
    if (document.body !== null) visit(document.body)
    endLine()

    const pinned = (element: Element) => {
      for (let at: Element | null = element; at !== null; at = at.parentElement) {
        const { position } = getComputedStyle(at)
        if (position === "fixed" || position === "sticky") return true
      }
      return false
    }
    const wholeText = flat(document.body?.textContent)
    const isOnlyOnce = (text: string) => {
      const first = wholeText.indexOf(text)
      return first !== -1 && wholeText.indexOf(text, first + 1) === -1
    }
    // Not the first text alone: one that's pinned to the screen, or found again above, would
    // send the link to where else it's shown
    const unpinned = spots.filter((spot) => !pinned(spot.parent))
    const spot = unpinned.find((each) => isOnlyOnce(each.text)) ?? unpinned[0] ?? null
    const selected = (window.getSelection()?.toString() ?? "")
      .replace(/[^\S\n]+/g, " ")
      .replace(/\n\s*\n\s*/g, "\n\n")
      .trim()
      .slice(0, SELECTION_LIMIT)
    return {
      selected: selected || null,
      visible: lines.join("\n").slice(0, TEXT_LIMIT) || null,
      top: spot?.text ?? null,
      links: [...links].map(([href, text]) => ({ text, href })),
    }
  }

  return {
    description: metaOf('meta[name="description"]', 'meta[property="og:description"]'),
    language: document.documentElement.lang.trim() || null,
    colorScheme: window.matchMedia("(prefers-color-scheme: dark)").matches ? "Dark" : "Light",
    viewport: { width: window.innerWidth, height: window.innerHeight },
    pixelRatio: window.devicePixelRatio,
    scroll: {
      top: window.scrollY,
      height: Math.max(scroller.scrollHeight, document.body?.scrollHeight ?? 0),
    },
    canonicalUrl: document.querySelector<HTMLLinkElement>('link[rel~="canonical"]')?.href || null,
    siteName:
      metaOf('meta[property="og:site_name"]', 'meta[name="application-name"]') ??
      linkedData.siteName,
    author:
      metaOf('meta[name="author"]') ??
      linkedData.author ??
      metaOf('meta[property="article:author"]', 'meta[name="twitter:creator"]'),
    publishedAt:
      metaOf(
        'meta[property="article:published_time"]',
        'meta[name="article:published_time"]',
        'meta[itemprop="datePublished"]',
        'meta[name="date"]',
        'meta[name="pubdate"]',
      ) ??
      linkedData.publishedAt ??
      (flat(document.querySelector('time[itemprop="datePublished"]')?.getAttribute("datetime")) ||
        null),
    text: keepsText ? readText() : null,
  }
}

const Size = Schema.Struct({ width: Schema.Number, height: Schema.Number })

const decodePageFacts = Schema.decodeUnknownOption(
  Schema.Struct({
    description: Schema.NullOr(Schema.String),
    language: Schema.NullOr(Schema.String),
    colorScheme: Schema.Literals(["Light", "Dark"]),
    viewport: Size,
    pixelRatio: Schema.Number,
    scroll: Schema.Struct({ top: Schema.Number, height: Schema.Number }),
    canonicalUrl: Schema.NullOr(Schema.String),
    siteName: Schema.NullOr(Schema.String),
    author: Schema.NullOr(Schema.String),
    publishedAt: Schema.NullOr(Schema.String),
    text: Schema.NullOr(
      Schema.Struct({
        selected: Schema.NullOr(Schema.String),
        visible: Schema.NullOr(Schema.String),
        top: Schema.NullOr(Schema.String),
        links: Schema.Array(PageLink),
      }),
    ),
  }),
)

interface Brand {
  readonly brand: string
  readonly version: string
}

// Not read from the user agent first: Brave and others name themselves Chrome there, and only in
// the brands do they give their own name
export const browserNameOf = (
  brands: ReadonlyArray<Brand> | undefined,
  userAgent: string,
): string | null => {
  const named = (brands ?? []).filter(
    ({ brand }) => brand !== "Chromium" && !/not.?a.?brand/i.test(brand),
  )
  const chosen = named[0] ?? (brands ?? []).find(({ brand }) => brand === "Chromium")
  if (chosen !== undefined) return `${chosen.brand} ${chosen.version}`
  const chrome = /Chrome\/(\d+)/.exec(userAgent)
  return chrome === null ? null : `Chrome ${chrome[1]}`
}

const brandsOfThisBrowser = () =>
  (navigator as Navigator & { userAgentData?: { brands?: ReadonlyArray<Brand> } }).userAgentData
    ?.brands

export const screenshotContextOf = Effect.fnUntraced(function* (tab: BrowserTab, fileSize: number) {
  const { keepPageTextWithScreenshots } = yield* (yield* SettingsRepository).get
  const facts = Option.getOrNull(
    yield* (yield* Scripting)
      .evaluateFunction(tab.id, readPageFacts, [keepPageTextWithScreenshots])
      .pipe(
        Effect.map(decodePageFacts),
        Effect.orElseSucceed(() => Option.none()),
      ),
  )
  const zoom = yield* TabPages.use((pages) => pages.zoomOf(tab.id)).pipe(Effect.option)
  const shownIn = yield* Windows.use((windows) => windows.get(tab.windowId)).pipe(Effect.option)
  const state = yield* KatipState
  const spaceId = Option.map(
    trackedTab(yield* state.workspace.get, tab.id),
    (tracked) => tracked.spaceId,
  )
  const spaces = yield* state.spaces.get
  const system = yield* (yield* ExtensionInfo).platform.pipe(Effect.orElseSucceed(() => null))
  const { locale, timeZone } = Intl.DateTimeFormat().resolvedOptions()
  return {
    favIconUrl: Option.getOrNull(tab.favIconUrl),
    description: facts?.description ?? null,
    language: facts?.language ?? null,
    colorScheme: facts?.colorScheme ?? null,
    viewport: facts?.viewport ?? null,
    pixelRatio: facts?.pixelRatio ?? null,
    zoom: Option.getOrNull(zoom),
    scroll: facts?.scroll ?? null,
    window: Option.getOrNull(
      Option.flatMap(shownIn, (window) =>
        Option.map(window.bounds, (bounds) => ({
          width: bounds.width,
          height: bounds.height,
          state: Option.getOrNull(window.state),
        })),
      ),
    ),
    browser: browserNameOf(brandsOfThisBrowser(), navigator.userAgent),
    system,
    locale,
    timeZone,
    spaceName: Option.getOrNull(
      Option.map(
        Option.flatMap(spaceId, (id) =>
          Option.fromNullishOr(spaces.find((space) => space.id === id)),
        ),
        (space) => space.name,
      ),
    ),
    canonicalUrl: facts?.canonicalUrl ?? null,
    siteName: facts?.siteName ?? null,
    author: facts?.author ?? null,
    publishedAt: facts?.publishedAt ?? null,
    selectedText: facts?.text?.selected ?? null,
    visibleText: facts?.text?.visible ?? null,
    topText: facts?.text?.top ?? null,
    links: facts?.text?.links ?? [],
    fileSize,
  } satisfies ScreenshotContext
})
