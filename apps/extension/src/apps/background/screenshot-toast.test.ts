// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { type ScreenshotNotice, showScreenshotToast } from "./screenshot-toast"

const notice = (told: Partial<ScreenshotNotice> = {}): ScreenshotNotice => ({
  lang: "en",
  dir: "ltr",
  picture: `data:image/png;base64,${btoa("png bytes")}`,
  title: "Took a screenshot",
  status: "Copied to the clipboard",
  isAlert: false,
  edit: {
    label: "Edit",
    portName: "katip/page-notice",
    message: { _tag: "EditMedia", mediaId: "shot" },
  },
  ...told,
})

const shown = () => document.querySelector("katip-screenshot")?.shadowRoot ?? null
const isCardShown = () => shown()?.querySelector(".card")?.classList.contains("shown") ?? false
const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

let posted: Array<{ readonly portName: string; readonly message: unknown }>

const stubPage = (options: { readonly reducesMotion: boolean }) => {
  posted = []
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null)
  vi.stubGlobal("matchMedia", () => ({ matches: options.reducesMotion }))
  vi.stubGlobal("createImageBitmap", () =>
    Promise.resolve({ width: 1600, height: 1000, close: () => {} }),
  )
  vi.stubGlobal("chrome", {
    runtime: {
      connect: ({ name }: { readonly name: string }) => ({
        postMessage: (message: unknown) => posted.push({ portName: name, message }),
      }),
    },
  })
}

beforeEach(() => stubPage({ reducesMotion: true }))

afterEach(() => {
  document.querySelectorAll("katip-screenshot").forEach((host) => host.remove())
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe("showScreenshotToast", () => {
  it("tells what became of the screenshot, under a flash of the page", () => {
    showScreenshotToast(notice())

    expect([
      shown()?.querySelector(".flash") !== null,
      shown()?.querySelector(".title")?.textContent,
      shown()?.querySelector(".status")?.textContent,
      shown()?.querySelector(".status")?.classList.contains("alert"),
    ]).toStrictEqual([true, "Took a screenshot", "Copied to the clipboard", false])
  })

  it("marks what went wrong, as a copy that failed", () => {
    showScreenshotToast(notice({ status: "Couldn’t copy it to the clipboard", isAlert: true }))

    expect(shown()?.querySelector(".status")?.classList.contains("alert")).toBe(true)
  })

  it("replaces a notice that is still on the page", () => {
    showScreenshotToast(notice({ title: "first" }))

    showScreenshotToast(notice({ title: "second" }))

    expect(
      [...document.querySelectorAll("katip-screenshot")].map(
        (host) => host.shadowRoot?.querySelector(".title")?.textContent,
      ),
    ).toStrictEqual(["second"])
  })

  it("opens the screenshot to edit with its button, and leaves the page", () => {
    showScreenshotToast(notice())

    shown()?.querySelector<HTMLButtonElement>("button.edit")?.click()

    expect([posted, shown()]).toStrictEqual([
      [{ portName: "katip/page-notice", message: { _tag: "EditMedia", mediaId: "shot" } }],
      null,
    ])
  })

  it("shows the notice once the screenshot is drawn into it, at once when motion is reduced", async () => {
    showScreenshotToast(notice())
    const shownAtFirst = isCardShown()
    await settle()

    expect([shownAtFirst, isCardShown(), shown()?.querySelector(".shot")]).toStrictEqual([
      false,
      true,
      null,
    ])
  })

  it("stays a while once shown, then leaves, staying on while it's pointed at", async () => {
    showScreenshotToast(notice())
    await settle()
    vi.useFakeTimers()
    const card = shown()?.querySelector(".card")

    card?.dispatchEvent(new Event("pointerenter"))
    vi.advanceTimersByTime(10_000)
    const stillShown = shown() !== null
    card?.dispatchEvent(new Event("pointerleave"))
    vi.advanceTimersByTime(10_000)

    expect([stillShown, shown()]).toStrictEqual([true, null])
  })

  it("shrinks the screenshot into the notice before showing it", async () => {
    stubPage({ reducesMotion: false })
    let land = () => {}
    const flights: Array<ReadonlyArray<Keyframe>> = []
    HTMLCanvasElement.prototype.animate = function (keyframes) {
      flights.push(keyframes as ReadonlyArray<Keyframe>)
      return {
        finished: new Promise<void>((resolve) => {
          land = resolve
        }),
      } as unknown as Animation
    }
    try {
      showScreenshotToast(notice())
      await settle()
      const shownWhileShrinking = isCardShown()
      land()
      await settle()

      expect([
        shownWhileShrinking,
        flights[0]?.[0]?.transform,
        String(flights[0]?.[1]?.transform).startsWith("translate("),
        isCardShown(),
      ]).toStrictEqual([false, "none", true, true])
    } finally {
      delete (HTMLCanvasElement.prototype as { animate?: unknown }).animate
    }
  })
})
