import { Effect, Option } from "effect"
import type { MediaId } from "#modules/media"
import { Tabs, type WindowId, Windows } from "#platform/browser"
import { MEDIA_PAGE_PATH, mediaPageUrl } from "#protocol"
import { ExtensionInfo } from "./extension-info"
import { urlOf } from "./tab-admission"

const focusWindow = (windowId: WindowId) =>
  Windows.use((windows) => windows.update(windowId, { focused: true }))

export const openMediaPageFor = Effect.fnUntraced(function* (windowId: WindowId, id: MediaId) {
  const { origin } = yield* ExtensionInfo
  yield* (yield* Tabs).create({
    windowId,
    active: true,
    url: mediaPageUrl(origin, Option.some(id)),
  })
  yield* focusWindow(windowId)
})

export const showMediaPage = Effect.fnUntraced(function* (windowId: WindowId) {
  const { origin } = yield* ExtensionInfo
  const tabs = yield* Tabs
  const page = new URL(MEDIA_PAGE_PATH, origin).href
  const open = (yield* tabs.query({ windowId })).find((tab) => urlOf(tab).startsWith(page))
  if (open === undefined) {
    yield* tabs.create({ windowId, active: true, url: mediaPageUrl(origin, Option.none()) })
  } else {
    yield* tabs.update(open.id, { active: true })
  }
  yield* focusWindow(windowId)
})
