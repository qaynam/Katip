// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { type PageNotice, showPageToast } from "./page-toast"

const inEnglish = { lang: "en", dir: "ltr" } as const

const cardsShown = () =>
  [...document.querySelectorAll("katip-toast")].flatMap((host) => {
    const card = host.shadowRoot?.querySelector<HTMLElement>(".notice")
    return card === null || card === undefined ? [] : [card]
  })

const shownNotices = () =>
  cardsShown().map((card) => ({
    role: card.getAttribute("role"),
    title: card.querySelector(".title")?.textContent ?? null,
  }))

afterEach(() => {
  document.querySelectorAll("katip-toast").forEach((toast) => toast.remove())
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe("showPageToast", () => {
  it("shows the title as it is, without interpreting it as HTML", () => {
    showPageToast({ ...inEnglish, tone: "Done", title: "Copied <b>URL</b>" })

    expect(shownNotices()).toStrictEqual([{ role: "status", title: "Copied <b>URL</b>" }])
  })

  it("tells of a failure as an alert", () => {
    showPageToast({ ...inEnglish, tone: "Alert", title: "Couldn’t copy" })

    expect(shownNotices().map(({ role }) => role)).toStrictEqual(["alert"])
  })

  it("replaces a notice that is still on the page", () => {
    showPageToast({ ...inEnglish, tone: "Done", title: "first" })

    showPageToast({ ...inEnglish, tone: "Done", title: "second" })

    expect(shownNotices().map(({ title }) => title)).toStrictEqual(["second"])
  })

  it("stays for a couple of seconds, then leaves the page", () => {
    vi.useFakeTimers()
    showPageToast({ ...inEnglish, tone: "Done", title: "Copied URL" })

    vi.advanceTimersByTime(2_500)
    const shownAfterAWhile = shownNotices().length
    vi.advanceTimersByTime(1_000)

    expect([shownAfterAWhile, shownNotices().length]).toStrictEqual([1, 0])
  })

  it("is written and laid out in Katip's language, not the page's", () => {
    document.documentElement.dir = "rtl"
    document.documentElement.lang = "ar"
    try {
      showPageToast({ ...inEnglish, tone: "Done", title: "Copied URL" })

      expect(
        cardsShown().map((card) => [card.getAttribute("lang"), card.getAttribute("dir")]),
      ).toStrictEqual([["en", "ltr"]])
    } finally {
      document.documentElement.removeAttribute("dir")
      document.documentElement.removeAttribute("lang")
    }
  })

  it("works the same when rebuilt from its source text, without outer values", () => {
    const rebuilt = new Function(`return (${showPageToast.toString()})`)() as (
      notice: PageNotice,
    ) => void

    rebuilt({ ...inEnglish, tone: "Done", title: "Copied Markdown link" })

    expect(shownNotices()).toStrictEqual([{ role: "status", title: "Copied Markdown link" }])
  })
})

describe("showPageToast with something to do on a click", () => {
  const opened = {
    ...inEnglish,
    tone: "Opened",
    title: "Opened in a new tab",
    action: {
      _tag: "Post",
      portName: "katip/page-notice",
      message: { _tag: "SwitchToTab", tabId: 7 },
    },
  } as const satisfies PageNotice

  const stubRuntime = () => {
    const posted: Array<{ readonly portName: string; readonly message: unknown }> = []
    vi.stubGlobal("chrome", {
      runtime: {
        connect: ({ name }: { readonly name: string }) => ({
          postMessage: (message: unknown) => posted.push({ portName: name, message }),
        }),
      },
    })
    return posted
  }

  it("is a button with the title", () => {
    showPageToast(opened)

    expect(cardsShown().map((card) => [card.tagName, card.textContent])).toStrictEqual([
      ["BUTTON", "Opened in a new tab"],
    ])
  })

  it("posts its message on its port when clicked, and leaves the page", () => {
    const posted = stubRuntime()
    showPageToast(opened)

    cardsShown()[0]?.click()

    expect([posted, cardsShown().length]).toStrictEqual([
      [{ portName: "katip/page-notice", message: { _tag: "SwitchToTab", tabId: 7 } }],
      0,
    ])
  })

  it("stays longer than a notice that can't be clicked, to leave time to reach it", () => {
    vi.useFakeTimers()
    showPageToast(opened)

    vi.advanceTimersByTime(4_000)
    const shownAfterAWhile = shownNotices().length
    vi.advanceTimersByTime(2_000)

    expect([shownAfterAWhile, shownNotices().length]).toStrictEqual([1, 0])
  })
})

describe("showPageToast with a page to share", () => {
  const copied = {
    ...inEnglish,
    tone: "Done",
    title: "Copied URL",
    action: { _tag: "Share", label: "Share", title: "Docs", url: "https://a.example/docs" },
  } as const satisfies PageNotice

  const shareButtonsShown = () =>
    cardsShown().flatMap((card) => [...card.querySelectorAll<HTMLButtonElement>("button.share")])

  const stubShare = () => {
    const shared: Array<ShareData> = []
    vi.stubGlobal("navigator", {
      share: (data: ShareData) => {
        shared.push(data)
        return Promise.resolve()
      },
      canShare: () => true,
    })
    return shared
  }

  it("has a button named after its label next to the title", () => {
    stubShare()

    showPageToast(copied)

    expect([
      shownNotices(),
      shareButtonsShown().map((button) => button.getAttribute("aria-label")),
    ]).toStrictEqual([[{ role: "status", title: "Copied URL" }], ["Share"]])
  })

  it("shares the page through the system's share menu when the button is clicked, and leaves", () => {
    const shared = stubShare()
    showPageToast(copied)

    shareButtonsShown()[0]?.click()

    expect([shared, cardsShown().length]).toStrictEqual([
      [{ title: "Docs", url: "https://a.example/docs" }],
      0,
    ])
  })

  it("has no button where the browser can't share, and leaves as soon as a plain notice does", () => {
    vi.stubGlobal("navigator", {})
    vi.useFakeTimers()
    showPageToast(copied)
    const buttons = shareButtonsShown().length

    vi.advanceTimersByTime(3_500)

    expect([buttons, shownNotices().length]).toStrictEqual([0, 0])
  })

  it("stays longer with the button, to leave time to reach it", () => {
    stubShare()
    vi.useFakeTimers()
    showPageToast(copied)

    vi.advanceTimersByTime(4_000)

    expect(shownNotices().length).toBe(1)
  })
})

describe("showPageToast swiped", () => {
  // jsdom has no pointer capture, which only keeps the pointer's events coming to the notice
  beforeEach(() => {
    Element.prototype.setPointerCapture = () => undefined
  })

  afterEach(() => {
    Reflect.deleteProperty(Element.prototype, "setPointerCapture")
  })

  /** Presses on the notice, moves the pointer by each of `moves` in turn, `msBetween` apart, and lets go. */
  const swipe = (card: HTMLElement, moves: ReadonlyArray<number>, msBetween: number) => {
    const at = (type: string, x: number) =>
      card.dispatchEvent(
        new PointerEvent(type, { pointerId: 1, button: 0, clientX: x, bubbles: true }),
      )
    at("pointerdown", 300)
    for (const moved of moves) {
      vi.advanceTimersByTime(msBetween)
      at("pointermove", 300 + moved)
    }
    at("pointerup", 300 + (moves.at(-1) ?? 0))
  }

  const swipeShown = (moves: ReadonlyArray<number>, msBetween: number) => {
    const [card] = cardsShown()
    if (card !== undefined) swipe(card, moves, msBetween)
  }

  it("toward the side it came in from, leaves at once", () => {
    vi.useFakeTimers()
    showPageToast({ ...inEnglish, tone: "Done", title: "Copied URL" })

    swipeShown([40, 80], 100)
    vi.advanceTimersByTime(200)

    expect(shownNotices().length).toBe(0)
  })

  it("flicked toward that side, leaves though it moved only a little", () => {
    vi.useFakeTimers()
    showPageToast({ ...inEnglish, tone: "Done", title: "Copied URL" })

    swipeShown([10, 30], 10)
    vi.advanceTimersByTime(200)

    expect(shownNotices().length).toBe(0)
  })

  it("flicked, then held still before being let go, doesn't leave", () => {
    vi.useFakeTimers()
    showPageToast({ ...inEnglish, tone: "Done", title: "Copied URL" })
    const [card] = cardsShown()

    if (card !== undefined) {
      const at = (type: string, x: number) =>
        card.dispatchEvent(
          new PointerEvent(type, { pointerId: 1, button: 0, clientX: x, bubbles: true }),
        )
      at("pointerdown", 300)
      vi.advanceTimersByTime(10)
      at("pointermove", 310)
      vi.advanceTimersByTime(10)
      at("pointermove", 330)
      vi.advanceTimersByTime(300)
      at("pointerup", 330)
    }
    vi.advanceTimersByTime(500)

    expect(shownNotices().length).toBe(1)
  })

  it("let go slowly before it has moved far, stays its usual time from then on", () => {
    vi.useFakeTimers()
    showPageToast({ ...inEnglish, tone: "Done", title: "Copied URL" })

    swipeShown([10, 30], 200)
    vi.advanceTimersByTime(2_000)
    const shownAfterAWhile = shownNotices().length
    vi.advanceTimersByTime(1_000)

    expect([shownAfterAWhile, shownNotices().length]).toStrictEqual([1, 0])
  })

  it("toward the page, doesn't leave", () => {
    vi.useFakeTimers()
    showPageToast({ ...inEnglish, tone: "Done", title: "Copied URL" })

    swipeShown([-40, -120], 100)
    vi.advanceTimersByTime(500)

    expect(shownNotices().length).toBe(1)
  })

  it("in a language written right to left, leaves when swiped to the left, the side it came in from", () => {
    vi.useFakeTimers()
    showPageToast({ lang: "ar", dir: "rtl", tone: "Done", title: "Copied URL" })

    swipeShown([-40, -80], 100)
    vi.advanceTimersByTime(200)

    expect(shownNotices().length).toBe(0)
  })

  it("doesn't press the notice where the swipe is let go", () => {
    vi.useFakeTimers()
    const posted: unknown[] = []
    vi.stubGlobal("chrome", {
      runtime: { connect: () => ({ postMessage: (message: unknown) => posted.push(message) }) },
    })
    showPageToast({
      ...inEnglish,
      tone: "Opened",
      title: "Opened in a new tab",
      action: {
        _tag: "Post",
        portName: "katip/page-notice",
        message: { _tag: "SwitchToTab", tabId: 7 },
      },
    })
    const [card] = cardsShown()

    if (card !== undefined) swipe(card, [10, 30], 200)
    card?.click()

    expect([posted, shownNotices().length]).toStrictEqual([[], 1])
  })

  it("doesn't press the share button where the swipe is let go", () => {
    vi.useFakeTimers()
    const shared: unknown[] = []
    vi.stubGlobal("navigator", {
      share: (data: ShareData) => {
        shared.push(data)
        return Promise.resolve()
      },
      canShare: () => true,
    })
    showPageToast({
      ...inEnglish,
      tone: "Done",
      title: "Copied URL",
      action: { _tag: "Share", label: "Share", title: "Docs", url: "https://a.example/docs" },
    })
    const [card] = cardsShown()

    if (card !== undefined) swipe(card, [10, 30], 200)
    card?.querySelector<HTMLButtonElement>("button.share")?.click()

    expect([shared, shownNotices().length]).toStrictEqual([[], 1])
  })
})
