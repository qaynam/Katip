import { Context, Effect, Layer } from "effect"
import { BrowserApiError } from "#platform/browser"

export class ExtensionInfo extends Context.Service<
  ExtensionInfo,
  {
    /** The origin of Katip's own pages, in the form `chrome-extension://<id>/`. */
    readonly origin: string
    /** The extension's version as written in the manifest. */
    readonly version: string
    readonly browserPageUrl: string
    readonly openOptionsPage: Effect.Effect<void, BrowserApiError>
    readonly platform: Effect.Effect<string, BrowserApiError>
  }
>()("katip/background/ExtensionInfo") {
  static readonly layer = Layer.sync(ExtensionInfo, () =>
    ExtensionInfo.of({
      origin: chrome.runtime.getURL(""),
      version: chrome.runtime.getManifest().version,
      browserPageUrl: `chrome://extensions/?id=${chrome.runtime.id}`,
      openOptionsPage: Effect.tryPromise({
        try: () => chrome.runtime.openOptionsPage(),
        catch: (cause) => new BrowserApiError({ api: "runtime.openOptionsPage", cause }),
      }),
      platform: Effect.tryPromise({
        try: async () => {
          const { os, arch } = await chrome.runtime.getPlatformInfo()
          return `${os} ${arch}`
        },
        catch: (cause) => new BrowserApiError({ api: "runtime.getPlatformInfo", cause }),
      }),
    }),
  )

  static readonly layerTest = Layer.succeed(
    ExtensionInfo,
    ExtensionInfo.of({
      origin: "chrome-extension://katip-test/",
      version: "0.0.0-test",
      browserPageUrl: "chrome://extensions/?id=katip-test",
      openOptionsPage: Effect.void,
      platform: Effect.succeed("mac arm64"),
    }),
  )
}
