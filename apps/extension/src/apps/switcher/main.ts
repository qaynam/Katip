import { Option } from "effect"
import { mount } from "svelte"
import { resolveLocale, switcherCatalogs, translatorOf } from "#modules/i18n"
import { TAB_SWITCHER_PORT_NAME, tabSwitcherOpeningOf } from "#protocol"
import App from "./App.svelte"
import { ANSWER_SOON_MS, connectTabSwitcher, type SwitcherPort } from "./connection"
import { pageRectIn, type ScreenRect } from "./logic/page-rect"

const openPort = (): SwitcherPort => {
  const port = chrome.runtime.connect({ name: TAB_SWITCHER_PORT_NAME })
  // Left unread, it logs "Unchecked runtime.lastError" whenever a stopping service worker cuts the
  // port
  port.onDisconnect.addListener(() => void chrome.runtime.lastError)
  return port
}

const faviconUrl = (pageUrl: string) => {
  const url = new URL(chrome.runtime.getURL("/_favicon/"))
  url.searchParams.set("pageUrl", pageUrl)
  url.searchParams.set("size", "32")
  return url.toString()
}

// Nothing is awaited on the way from the URL Katip opens to the mount, so the page's first frame,
// which the built page holds back until this script has run (see vite.config.ts), is the switcher
const opening = Option.getOrNull(tabSwitcherOpeningOf(location.href))
const switcherWindowId = chrome.windows.getCurrent().then((window) => window.id)

// Resolves once the page has been laid out at the new size, or once it has had long enough
const shrinkWindow = async (by: { width: number; height: number }) => {
  const windowId = await switcherWindowId
  const current =
    windowId === undefined ? null : await chrome.windows.get(windowId).catch(() => null)
  if (
    windowId === undefined ||
    current?.left === undefined ||
    current.top === undefined ||
    current.width === undefined ||
    current.height === undefined
  ) {
    return
  }
  const resized = new Promise((resolve) => {
    window.addEventListener("resize", resolve, { once: true })
    setTimeout(resolve, 200)
  })
  await chrome.windows
    .update(windowId, {
      left: current.left + Math.round(by.width / 2),
      top: current.top + Math.round(by.height / 2),
      width: current.width - by.width,
      height: current.height - by.height,
    })
    .catch(() => {})
  await resized
}

const pageRectOf = async (tabId: number): Promise<ScreenRect | null> => {
  const tab = await chrome.tabs.get(tabId)
  const callerWindow = await chrome.windows.get(tab.windowId)
  const { left, top, width, height } = callerWindow
  if (
    tab.width === undefined ||
    tab.height === undefined ||
    left === undefined ||
    top === undefined ||
    width === undefined ||
    height === undefined
  ) {
    return null
  }
  // Chrome tells which side the side panel is on from 140; before, it's on the right unless moved
  const { side } =
    typeof chrome.sidePanel.getLayout === "function"
      ? await chrome.sidePanel.getLayout()
      : { side: "right" as const }
  return pageRectIn({ left, top, width, height }, { width: tab.width, height: tab.height }, side)
}

if (opening === null) {
  window.close()
} else {
  const shown = resolveLocale(opening.locale, navigator.languages)
  const translator = translatorOf(shown, switcherCatalogs[shown])
  document.documentElement.lang = translator.languageTag
  document.title = translator.t("switcher.documentTitle")
  const connection = connectTabSwitcher(openPort)
  let showWindow: () => void = () => {}
  const ready = new Promise<void>((resolve) => {
    showWindow = resolve
  })
  mount(App, {
    target: document.body,
    props: {
      connection,
      faviconUrl,
      close: () => window.close(),
      translator,
      spaceTheme: opening.spaceTheme,
      askToPictureEveryPage: () =>
        chrome.permissions.request({ origins: ["<all_urls>"] }).catch(() => false),
      shrinkWindow,
      onReady: () => showWindow(),
      pageRectOf,
    },
  })
  // On macOS the window waits behind the calling one until it has drawn the tabs and shrunk to
  // them, rather than its first frame as Spotlight's does (see spotlight/main.ts): that would show
  // it empty for the moment Katip takes to answer, then changing size. Past the moment Katip
  // usually takes, it comes to the front to say it's loading
  const answered = Promise.race([
    ready,
    new Promise((resolve) => setTimeout(resolve, ANSWER_SOON_MS)),
  ])
  void answered.then(() =>
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        void switcherWindowId.then((windowId) => {
          if (windowId === undefined) return
          chrome.windows.update(windowId, { focused: true }).catch(() => {})
        })
      }),
    ),
  )
}
