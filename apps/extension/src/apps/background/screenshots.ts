import { Clock, Effect, Option, Schema } from "effect"
import {
  type MediaId,
  MediaLibrary,
  type MediaItem,
  mediaFileName,
  pngSizeOf,
} from "#modules/media"
import { SettingsRepository } from "#modules/settings"
import {
  BrowserApiError,
  type BrowserTab,
  type TabId,
  Tabs,
  type WindowId,
} from "#platform/browser"
import { Scripting } from "#platform/scripting"
import { TabCapture } from "#platform/tab-capture"
import { PAGE_NOTICE_PORT_NAME, PageNoticeClick } from "#protocol"
import { openMediaPageFor } from "./media-page"
import { downloadFromPage } from "./page-download"
import { type PageNotice, showPageToast } from "./page-toast"
import { type ScreenshotNotice, showScreenshotToast } from "./screenshot-toast"
import { screenshotContextOf } from "./screenshot-context"
import { urlOf } from "./tab-admission"
import { currentTranslator } from "./translation"

const fileNameFor = Effect.fnUntraced(function* (tab: BrowserTab) {
  const takenAt = new Date(yield* Clock.currentTimeMillis)
  return mediaFileName(
    Option.getOrElse(tab.title, () => ""),
    takenAt,
  )
})

const noticeOf = Effect.fnUntraced(function* (tone: PageNotice["tone"], title: string) {
  const translator = yield* currentTranslator
  return {
    lang: translator.languageTag,
    dir: translator.textDirection,
    tone,
    title,
  } satisfies PageNotice
})

const keptOf = Effect.fnUntraced(function* (tab: BrowserTab, dataUrl: string) {
  const bytes = new Uint8Array(
    yield* Effect.tryPromise({
      try: async () => (await fetch(dataUrl)).arrayBuffer(),
      catch: (cause) => new BrowserApiError({ api: "fetch", cause }),
    }),
  )
  const size = pngSizeOf(bytes)
  if (size === null) {
    return yield* new BrowserApiError({ api: "tabs.captureVisibleTab", cause: "not a PNG" })
  }
  return yield* (yield* MediaLibrary).add({
    kind: "Screenshot",
    title: Option.getOrElse(tab.title, () => ""),
    pageUrl: urlOf(tab),
    context: yield* screenshotContextOf(tab, bytes.length),
    ...size,
    file: new Blob([bytes], { type: "image/png" }),
  })
})

export type ScreenshotOutcome =
  /** `picture` is the screenshot as a PNG data URL. */
  | { readonly _tag: "Kept"; readonly item: MediaItem; readonly picture: string }
  | { readonly _tag: "NotAllowed" }
  | { readonly _tag: "NotKept" }

export const takeScreenshot = Effect.fnUntraced(function* (tab: BrowserTab, windowId: WindowId) {
  const taken = yield* Effect.option(
    (yield* TabCapture)
      .captureScreenshot(windowId)
      .pipe(Effect.tapError((error) => Effect.logWarning("Couldn't take a screenshot", error))),
  )
  if (Option.isNone(taken)) return { _tag: "NotAllowed" } satisfies ScreenshotOutcome
  return yield* keptOf(tab, taken.value).pipe(
    Effect.map((item): ScreenshotOutcome => ({ _tag: "Kept", item, picture: taken.value })),
    Effect.catch((error) =>
      Effect.as(Effect.logWarning("Couldn't keep the screenshot", error), {
        _tag: "NotKept",
      } satisfies ScreenshotOutcome),
    ),
  )
})

const encodeClick = Schema.encodeSync(PageNoticeClick)

const dataUrlOf = async (file: Blob) => {
  const bytes = new Uint8Array(await file.arrayBuffer())
  let binary = ""
  for (let start = 0; start < bytes.length; start += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(start, start + 0x8000))
  }
  return `data:${file.type};base64,${btoa(binary)}`
}

/**
 * Tells on the page of `tabId` of the screenshot kept as `mediaId`, and of whether it was copied
 * to the clipboard, null when it wasn't to be, and opens it to edit when the setting says to. A page
 * that can't show the notice has the screenshot opened to edit instead, so that it isn't taken
 * without a word.
 */
export const announceScreenshot = Effect.fnUntraced(
  function* (tabId: TabId, mediaId: MediaId, copied: boolean | null) {
    const tab = yield* (yield* Tabs).get(tabId)
    const file = yield* (yield* MediaLibrary).fileOf(mediaId)
    if (Option.isNone(file)) return
    const picture = yield* Effect.promise(() => dataUrlOf(file.value))
    const { t, languageTag, textDirection } = yield* currentTranslator
    const notice: ScreenshotNotice = {
      lang: languageTag,
      dir: textDirection,
      picture,
      title: t("actions.screenshot.taken"),
      status:
        copied === null
          ? t("actions.screenshot.kept")
          : t(copied ? "actions.screenshot.copied" : "actions.screenshot.copyFailed"),
      isAlert: copied === false,
      edit: {
        label: t("actions.screenshot.edit"),
        portName: PAGE_NOTICE_PORT_NAME,
        message: encodeClick({ _tag: "EditMedia", mediaId }),
      },
    }
    const shown = yield* (yield* Scripting)
      .executeFunction(tab.id, showScreenshotToast, [notice])
      .pipe(
        Effect.as(true),
        Effect.catch((error) =>
          Effect.as(Effect.logWarning("Couldn't tell of the screenshot on its page", error), false),
        ),
      )
    const { openScreenshotsToEdit } = yield* (yield* SettingsRepository).get
    if (openScreenshotsToEdit || !shown) yield* openMediaPageFor(tab.windowId, mediaId)
  },
  Effect.catch((error) => Effect.logWarning("Couldn't tell of the screenshot", error)),
)

const reachPage = (): void => {}

export const canScrollPage = (tab: BrowserTab) =>
  Scripting.use((scripting) => scripting.executeFunction(tab.id, reachPage, [])).pipe(
    Effect.as(true),
    Effect.orElseSucceed(() => false),
  )

export const takeFullPageScreenshot = Effect.fnUntraced(function* (tab: BrowserTab) {
  const translator = yield* currentTranslator
  const scripting = yield* Scripting
  const saved = yield* Effect.gen(function* () {
    const image = yield* (yield* TabCapture).captureFullPage(tab.id, tab.windowId)
    yield* scripting.executeFunction(tab.id, downloadFromPage, [image, yield* fileNameFor(tab)])
  }).pipe(
    Effect.as(true),
    Effect.catch((error) =>
      Effect.as(Effect.logWarning("Couldn't take a full-page screenshot", error), false),
    ),
  )
  const notice = yield* noticeOf(
    saved ? "Done" : "Alert",
    translator.t(saved ? "actions.screenshot.savedFullPage" : "actions.screenshot.failed"),
  )
  yield* Effect.ignore(scripting.executeFunction(tab.id, showPageToast, [notice]))
})
