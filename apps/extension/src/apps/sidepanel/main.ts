import { mount } from "svelte"
import { fetchCatalog, makeTranslatorLoader, resolveLocale } from "#modules/i18n"
import { WindowId } from "#platform/browser"
import { SIDEBAR_PORT_NAME } from "#protocol"
import App from "./App.svelte"
import { makeChromeDownloads } from "./connection/downloads"
import { makeStoredLocalePreferences } from "./connection/locale-preferences"
import { storedNewMedia } from "./connection/stored-new-media"
import { chromeOriginAccess } from "./connection/origin-access"
import { chromePageOutputs } from "./connection/page-outputs"
import { createPortConnection, type SidebarPort } from "./connection/port-connection"
import { makeSessionScrollPositions } from "./connection/scroll-positions"
import { chromeSidePanel } from "./connection/side-panel"
import { makeStoredUpdateAnnouncements } from "./connection/update-announcements"
import { makeGitHubUpdateNotices, noUpdateNotices } from "./connection/update-notices"

const openPort = (): SidebarPort => {
  const port = chrome.runtime.connect({ name: SIDEBAR_PORT_NAME })
  // Without reading lastError, every disconnect caused by the service worker stopping logs
  // "Unchecked runtime.lastError"
  port.onDisconnect.addListener(() => void chrome.runtime.lastError)
  return port
}

const faviconUrl = (pageUrl: string) => {
  const url = new URL(chrome.runtime.getURL("/_favicon/"))
  url.searchParams.set("pageUrl", pageUrl)
  url.searchParams.set("size", "32")
  return url.toString()
}

const loadTranslator = makeTranslatorLoader(fetchCatalog)
const [currentWindow, initialTranslator] = await Promise.all([
  chrome.windows.getCurrent(),
  loadTranslator(resolveLocale("auto", navigator.languages)),
])

mount(App, {
  target: document.body,
  props: {
    connection: createPortConnection({
      openPort,
      windowId: currentWindow.id === undefined ? null : WindowId.make(currentWindow.id),
    }),
    originAccess: chromeOriginAccess,
    pageOutputs: chromePageOutputs,
    downloads: makeChromeDownloads({
      fileManager: navigator.platform.startsWith("Mac") ? "Finder" : "Folder",
    }),
    newMedia: storedNewMedia(),
    localePreferences: makeStoredLocalePreferences(),
    browserLanguages: navigator.languages,
    loadTranslator,
    initialTranslator,
    faviconUrl,
    scrollPositions: makeSessionScrollPositions(),
    sidePanel: chromeSidePanel,
    updateNotices: import.meta.env.KATIP_UPDATED_FROM_GITHUB
      ? makeGitHubUpdateNotices(chrome.runtime.getManifest().version)
      : noUpdateNotices,
    updateAnnouncements: makeStoredUpdateAnnouncements(),
    releaseCounts: import.meta.env.KATIP_RELEASE_COUNTS,
  },
})
