import { Option, Schema } from "effect"
import type { TabId } from "#platform/browser"
import { type SwitcherTab, TabSwitcherClientMessage, TabSwitcherServerMessage } from "#protocol"

/** What the switcher shows, as Katip sent it. */
export interface SwitcherTabs {
  /** The most recently used first. */
  readonly tabs: ReadonlyArray<SwitcherTab>
  /** Whether Katip pictures every page as it is seen, not only the page the switcher opened from. */
  readonly picturesEveryPage: boolean
}

/** A picture of the page of a tab, taken as the switcher opened. */
export interface SwitcherPicture {
  readonly tabId: TabId
  /** A JPEG data URL. */
  readonly image: string
}

export interface TabSwitcherConnection {
  /** The tabs to switch between; null when Katip didn't answer. */
  readonly tabs: Promise<SwitcherTabs | null>
  /** Calls `listener` each time the switcher's shortcut is pressed again while it is open. */
  onAdvance(listener: () => void): void
  /**
   * Calls `listener` with the page the switcher was opened over once Katip has pictured it, at once
   * if it already has. Never calls it when Katip couldn't picture it.
   */
  onPictured(listener: (picture: SwitcherPicture) => void): void
  /** Switches to `tabId`, resolving once it is in front, or once Katip has had long enough. */
  choose(tabId: TabId): Promise<void>
}

/** The part of chrome.runtime.Port the connection uses. */
export interface SwitcherPort {
  readonly postMessage: (message: unknown) => void
  readonly onMessage: { readonly addListener: (listener: (message: unknown) => void) => void }
  readonly onDisconnect: { readonly addListener: (listener: () => void) => void }
}

const decodeServerMessage = Schema.decodeUnknownOption(TabSwitcherServerMessage)
const encodeClientMessage = Schema.encodeSync(TabSwitcherClientMessage)

// Long enough for a service worker that has stopped to start again and answer
const ANSWER_WAIT_MS = 5_000

/** How long Katip takes at most to answer a switcher when it's running, in milliseconds. */
export const ANSWER_SOON_MS = 300

/**
 * Connects to Katip over the port `openPort` opens.
 *
 * @param openPort - May throw, as it does right after the extension reloads.
 */
export const connectTabSwitcher = (
  openPort: () => SwitcherPort,
  answerWaitMs = ANSWER_WAIT_MS,
): TabSwitcherConnection => {
  const advanceListeners: Array<() => void> = []
  const pictureListeners: Array<(picture: SwitcherPicture) => void> = []
  let pictured: SwitcherPicture | null = null
  let settleTabs: (tabs: SwitcherTabs | null) => void = () => {}
  const tabs = new Promise<SwitcherTabs | null>((resolve) => {
    settleTabs = resolve
  })
  let settleChoice: (() => void) | null = null
  setTimeout(() => settleTabs(null), answerWaitMs)

  let port: SwitcherPort | null = null
  try {
    port = openPort()
  } catch {
    settleTabs(null)
  }
  port?.onMessage.addListener((raw) => {
    const message = decodeServerMessage(raw)
    if (Option.isNone(message)) return
    switch (message.value._tag) {
      case "Tabs":
        settleTabs({ tabs: message.value.tabs, picturesEveryPage: message.value.picturesEveryPage })
        break
      case "Pictured":
        pictured = { tabId: message.value.tabId, image: message.value.image }
        for (const listener of pictureListeners) listener(pictured)
        break
      case "Advance":
        for (const listener of advanceListeners) listener()
        break
      case "Chosen":
        settleChoice?.()
        break
    }
  })
  port?.onDisconnect.addListener(() => {
    settleTabs(null)
    settleChoice?.()
  })

  return {
    tabs,
    onAdvance: (listener) => void advanceListeners.push(listener),
    onPictured: (listener) => {
      pictureListeners.push(listener)
      if (pictured !== null) listener(pictured)
    },
    choose: (tabId) =>
      new Promise((resolve) => {
        settleChoice = resolve
        setTimeout(resolve, answerWaitMs)
        try {
          port?.postMessage(encodeClientMessage({ _tag: "Choose", tabId }))
        } catch {
          resolve()
        }
        if (port === null) resolve()
      }),
  }
}
