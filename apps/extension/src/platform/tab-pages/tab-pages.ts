import { Context, Effect, Layer } from "effect"
import { BrowserApiError, type TabId } from "#platform/browser"

const callChromeApi = <A>(api: string, run: () => Promise<A>) =>
  Effect.tryPromise({ try: run, catch: (cause) => new BrowserApiError({ api, cause }) })

export class TabPages extends Context.Service<
  TabPages,
  {
    reload(
      tabId: TabId,
      options: { readonly bypassCache: boolean },
    ): Effect.Effect<void, BrowserApiError>
    zoomOf(tabId: TabId): Effect.Effect<number, BrowserApiError>
    setZoom(tabId: TabId, factor: number): Effect.Effect<void, BrowserApiError>
    resetZoom(tabId: TabId): Effect.Effect<void, BrowserApiError>
  }
>()("katip/platform/tab-pages/TabPages") {
  static readonly layer = Layer.succeed(
    TabPages,
    TabPages.of({
      reload: (tabId, { bypassCache }) =>
        callChromeApi("tabs.reload", () => chrome.tabs.reload(tabId, { bypassCache })),
      zoomOf: (tabId) => callChromeApi("tabs.getZoom", () => chrome.tabs.getZoom(tabId)),
      setZoom: (tabId, factor) =>
        callChromeApi("tabs.setZoom", () => chrome.tabs.setZoom(tabId, factor)),
      resetZoom: (tabId) => callChromeApi("tabs.setZoom", () => chrome.tabs.setZoom(tabId, 0)),
    }),
  )
}
