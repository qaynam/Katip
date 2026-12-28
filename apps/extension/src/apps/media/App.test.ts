import "@testing-library/svelte/vitest"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/svelte"
import { describe, expect, it, vi } from "vitest"
import { makeTranslator } from "#modules/i18n"
import {
  type MediaEdit,
  MediaId,
  type MediaItem,
  type ScreenshotContext,
  uneditedMedia,
} from "#modules/media"
import App from "./App.svelte"
import type { PhotoSource } from "./logic/photo-cache"
import type { ExportSources } from "./logic/picture-export"
import type { MediaNavigation } from "./media-navigation"
import { createFakeShelf } from "./testing/fake-shelf"

const screenshot = (id: string, title: string, createdAt: number): MediaItem => ({
  id: MediaId.make(id),
  kind: "Screenshot",
  title,
  pageUrl: `https://docs.example/${id}`,
  context: null,
  createdAt,
  width: 1000,
  height: 600,
  edit: uneditedMedia,
  viewed: true,
})

const told: ScreenshotContext = {
  favIconUrl: null,
  description: null,
  language: "en",
  colorScheme: "Light",
  viewport: { width: 1280, height: 720 },
  pixelRatio: 2,
  zoom: 1,
  scroll: null,
  window: null,
  browser: null,
  system: null,
  locale: null,
  timeZone: null,
  spaceName: null,
  canonicalUrl: null,
  siteName: null,
  author: null,
  publishedAt: null,
  selectedText: "Spaces",
  visibleText: "Setting Katip up\nSpaces keep each project's tabs apart",
  topText: "Spaces keep each project's tabs apart",
  links: [
    { text: "Install", href: "https://docs.example/install" },
    { text: "Source", href: "https://github.com/katip/katip" },
  ],
  fileSize: 10,
}

const newer = screenshot("newer", "Release notes", Date.UTC(2026, 11, 27, 5))
const older = screenshot("older", "Guide", Date.UTC(2026, 11, 26, 5))

const fakeNavigation = () => {
  let told = (_id: MediaId | null) => {}
  const went: Array<string | null> = []
  return {
    went,
    goBackTo: (id: MediaId | null) => told(id),
    navigation: {
      open: (id: MediaId) => void went.push(id),
      showAll: () => void went.push(null),
      watch: (listener: (id: MediaId | null) => void) => {
        told = listener
        return () => {}
      },
    } satisfies MediaNavigation,
  }
}

const renderMedia = (
  shelf = createFakeShelf([newer, older]),
  initialId: string | null = "newer",
  locale: "en" | "ja" = "en",
  photos: PhotoSource = { fileOf: (url) => Promise.resolve(new Blob([url])) },
) => {
  const download = vi.fn<(file: Blob, fileName: string) => void>()
  const exportPicture = vi.fn<
    (file: Blob, edit: MediaEdit, sources: ExportSources) => Promise<Blob>
  >((file) => Promise.resolve(file))
  const copy = vi.fn(() => Promise.resolve())
  const { went, goBackTo, navigation } = fakeNavigation()
  render(App, {
    props: {
      shelf,
      photos,
      translator: makeTranslator(locale),
      initialId: initialId === null ? null : MediaId.make(initialId),
      exportPicture,
      sizeOf: () => Promise.resolve({ width: 3000, height: 2000 }),
      download,
      copy,
      navigation,
      faviconUrlOf: (pageUrl: string) => `favicon:${pageUrl}`,
      urlOf: (file: Blob) => `blob:${file.size}`,
      releaseUrl: () => {},
    },
  })
  return { shelf, download, exportPicture, copy, went, goBackTo }
}

const tiles = () =>
  within(screen.getByRole("list", { name: "Saved media" })).queryAllByRole("button")
const listed = () => tiles().map((tile) => tile.querySelector(".title")?.textContent ?? null)

const editor = () => screen.getByRole("article")

describe("the media page", () => {
  it("opened without a piece, shows all the media newest first, each with its site", async () => {
    renderMedia(undefined, null)

    await waitFor(() => expect(tiles()).toHaveLength(2))

    expect([
      screen.getByRole("heading", { level: 1 }).textContent,
      tiles().map((tile) => [
        tile.querySelector(".site")?.textContent,
        tile.querySelector(".favicon")?.getAttribute("src"),
        tile.querySelector(".title")?.textContent,
      ]),
      screen.queryByRole("article"),
    ]).toStrictEqual([
      "Media",
      [
        ["docs.example", "favicon:https://docs.example/newer", "Release notes"],
        ["docs.example", "favicon:https://docs.example/older", "Guide"],
      ],
      null,
    ])
  })

  it("opens a piece chosen among all the media to edit, and goes back to them all", async () => {
    const { went } = renderMedia(undefined, null)
    await waitFor(() => expect(tiles()).toHaveLength(2))

    await fireEvent.click(tiles()[1] as HTMLElement)
    const edited = screen.getByRole("heading", { level: 2 }).textContent
    await fireEvent.click(screen.getByRole("button", { name: "Back to Media" }))

    expect([edited, went, listed()]).toStrictEqual([
      "Guide",
      ["older", null],
      ["Release notes", "Guide"],
    ])
  })

  it("takes the media shown all together as seen", async () => {
    const shelf = createFakeShelf([
      { ...newer, viewed: false },
      { ...older, viewed: false },
    ])
    renderMedia(shelf, null)

    await waitFor(() => expect(shelf.viewed).toStrictEqual(["newer", "older"]))
  })

  it("takes a piece opened on its own as seen, leaving the rest new", async () => {
    const shelf = createFakeShelf([
      { ...newer, viewed: false },
      { ...older, viewed: false },
    ])
    renderMedia(shelf, "older")

    await waitFor(() => expect(shelf.viewed).toStrictEqual(["older"]))
  })

  it("follows the address when it's gone back or forward in", async () => {
    const { goBackTo } = renderMedia()
    await waitFor(() => expect(editor()).toBeTruthy())

    goBackTo(null)
    await waitFor(() => expect(tiles()).toHaveLength(2))
    goBackTo(MediaId.make("older"))

    await waitFor(() => expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Guide"))
  })

  it("shows all the media when the piece it was opened for is gone", async () => {
    const { went } = renderMedia(undefined, "gone")

    await waitFor(() => expect(tiles()).toHaveLength(2))
    expect(went).toStrictEqual([null])
  })

  it("shows the piece it was opened for", async () => {
    renderMedia(undefined, "older")

    await waitFor(() => expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Guide"))
  })

  it("keeps each change to the frame, and says the size the picture is saved at", async () => {
    const { shelf } = renderMedia()
    await waitFor(() => expect(editor()).toBeTruthy())

    await fireEvent.click(
      within(screen.getByRole("radiogroup", { name: "Padding" })).getByRole("radio", {
        name: "Medium",
      }),
    )
    await fireEvent.click(
      within(screen.getByRole("radiogroup", { name: "Size" })).getByRole("radio", { name: "50%" }),
    )

    expect([
      shelf.edits.map(({ edit }) => [edit.padding, edit.scale]),
      within(screen.getByRole("article").querySelector("header") as HTMLElement).getByText(
        /× \d+ px/,
      ).textContent,
    ]).toStrictEqual([
      [
        ["Medium", 1],
        ["Medium", 0.5],
      ],
      expect.stringContaining("548 × 348 px"),
    ])
  })

  it("downloads the picture as edited, named after the page and when it was taken", async () => {
    const { download, exportPicture } = renderMedia()
    await waitFor(() => expect(editor()).toBeTruthy())

    await fireEvent.click(screen.getByRole("button", { name: "Download" }))

    await waitFor(() => expect(download).toHaveBeenCalled())
    expect([exportPicture.mock.calls[0]?.[1], download.mock.calls[0]?.[1]]).toStrictEqual([
      uneditedMedia,
      expect.stringMatching(/^Release notes 2026-12-2\d \d{2}\.\d{2}\.\d{2}\.png$/),
    ])
  })

  it("copies the picture as edited and says so", async () => {
    const { copy } = renderMedia()
    await waitFor(() => expect(editor()).toBeTruthy())

    await fireEvent.click(screen.getByRole("button", { name: "Copy" }))

    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("Copied"))
    expect(copy).toHaveBeenCalledTimes(1)
  })

  it("deletes a piece only once that's confirmed, then goes back to all the media", async () => {
    const { shelf } = renderMedia()
    await waitFor(() => expect(editor()).toBeTruthy())

    await fireEvent.click(screen.getByRole("button", { name: "Delete" }))
    const confirming = screen.getByRole("alertdialog")
    const removedBeforeConfirming = shelf.removed.length
    await fireEvent.click(within(confirming).getByRole("button", { name: "Delete" }))

    await waitFor(() => expect(listed()).toStrictEqual(["Guide"]))
    expect([removedBeforeConfirming, shelf.removed]).toStrictEqual([0, ["newer"]])
  })

  it("leaves the piece as it was when deleting is cancelled with Escape", async () => {
    const { shelf } = renderMedia()
    await waitFor(() => expect(editor()).toBeTruthy())

    await fireEvent.click(screen.getByRole("button", { name: "Delete" }))
    const askedFirst = screen.getByRole("alertdialog", { name: "Delete this screenshot?" })
    await fireEvent.keyDown(window, { key: "Escape" })

    expect([askedFirst !== null, screen.queryByRole("alertdialog"), shelf.removed]).toStrictEqual([
      true,
      null,
      [],
    ])
  })

  it("tells what's known of the screenshot in the adjustments beside it", async () => {
    renderMedia()

    const details = await waitFor(() =>
      within(screen.getByRole("complementary", { name: "Adjustments" })),
    )
    expect([
      details.getByText("Taken") !== null,
      details.getByRole("link", { name: "https://docs.example/newer" }).getAttribute("href"),
    ]).toStrictEqual([true, "https://docs.example/newer"])
  })

  it("keeps the text that was on the screen, the selected text and the links beside the picture, and opens the page where it was taken", async () => {
    renderMedia(createFakeShelf([{ ...newer, context: told }]))

    const side = await waitFor(() =>
      within(screen.getByRole("complementary", { name: "Adjustments" })),
    )
    const linksOf = (group: string) =>
      within(side.getByRole("region", { name: group }))
        .getAllByRole("link")
        .map((link) => [link.textContent?.trim().replace(/\s+/g, " "), link.getAttribute("href")])
    expect([
      within(side.getByRole("region", { name: "Selected Text" })).getByText("Spaces") !== null,
      within(side.getByRole("region", { name: "Text on Screen" })).getByText(
        /Spaces keep each project's tabs apart/,
      ) !== null,
      linksOf("On This Site"),
      linksOf("Other Sites"),
      within(editor()).getByRole("link", { name: "Open Where It Was Taken" }).getAttribute("href"),
    ]).toStrictEqual([
      true,
      true,
      [["Install /install", "https://docs.example/install"]],
      [["Source github.com", "https://github.com/katip/katip"]],
      "https://docs.example/newer#:~:text=Spaces%20keep%20each%20project's%20tabs%20apart",
    ])
  })

  it("opens the page as it is for a screenshot kept without its text", async () => {
    renderMedia()

    const opened = await waitFor(() => within(editor()).getByRole("link", { name: "Open Page" }))
    expect([
      opened.getAttribute("href"),
      screen.queryByRole("region", { name: "Text on Screen" }),
    ]).toStrictEqual(["https://docs.example/newer", null])
  })

  it("finds screenshots by what was on their screen, and says so when none match", async () => {
    renderMedia(createFakeShelf([{ ...newer, context: told }, older]), null)
    const search = await waitFor(() => screen.getByRole("searchbox", { name: "Search Media" }))

    await fireEvent.input(search, { target: { value: "project tabs" } })
    const found = listed()
    await fireEvent.input(search, { target: { value: "firefox" } })

    expect([found, screen.queryByText("No screenshots match") !== null]).toStrictEqual([
      ["Release notes"],
      true,
    ])
  })

  it("lists a piece kept by another page of Katip as it's kept", async () => {
    const shelf = createFakeShelf([older])
    renderMedia(shelf, null)
    await waitFor(() => expect(tiles()).toHaveLength(1))

    shelf.keep(newer)

    await waitFor(() => expect(listed()).toHaveLength(2))
  })

  it("with nothing kept yet, says where screenshots come from", async () => {
    renderMedia(createFakeShelf([]), null)

    await waitFor(() =>
      expect(
        screen.getAllByText("Screenshots taken from the Command Palette are kept here"),
      ).toHaveLength(1),
    )
  })

  it("says so when the media can't be read", async () => {
    renderMedia(createFakeShelf([], { failsToList: true }))

    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toBe("Couldn’t read the media"),
    )
  })

  const lastEdit = (shelf: ReturnType<typeof createFakeShelf>) => shelf.edits.at(-1)?.edit

  it("lays the picture on a wallpaper, offered among the gradients", async () => {
    const { shelf } = renderMedia()
    await waitFor(() => expect(editor()).toBeTruthy())

    await fireEvent.click(screen.getByRole("tab", { name: "Gradient" }))
    await fireEvent.click(screen.getByRole("radio", { name: "Aurora" }))

    expect(lastEdit(shelf)?.background).toStrictEqual({ _tag: "Wallpaper", name: "Aurora" })
  })

  it("turns a gradient chosen to the angle set for it", async () => {
    const { shelf } = renderMedia()
    await waitFor(() => expect(editor()).toBeTruthy())

    await fireEvent.click(screen.getByRole("tab", { name: "Gradient" }))
    await fireEvent.click(screen.getByRole("radio", { name: "Gradient 1" }))
    await fireEvent.input(screen.getByRole("slider", { name: /Angle/ }), {
      target: { value: "45" },
    })

    expect(lastEdit(shelf)?.background).toStrictEqual({
      _tag: "Gradient",
      from: "#fbd3c7",
      to: "#c9d6f6",
      angle: 45,
    })
  })

  it("keeps an uploaded picture as a backdrop, lays the screenshot on it, and takes it off once it's removed", async () => {
    const { shelf } = renderMedia()
    await waitFor(() => expect(editor()).toBeTruthy())
    await fireEvent.click(screen.getByRole("tab", { name: "Image" }))

    await fireEvent.change(screen.getByLabelText("Upload Image"), {
      target: { files: [new File(["beach"], "beach.png", { type: "image/png" })] },
    })
    await waitFor(() =>
      expect(screen.getByRole("radio", { name: "Uploaded Image 1" })).toBeTruthy(),
    )
    const laidOn = lastEdit(shelf)?.background
    await fireEvent.click(screen.getByRole("button", { name: "Remove Image" }))

    await waitFor(() => expect(shelf.removed).toStrictEqual(["backdrop-1"]))
    expect([laidOn, lastEdit(shelf)?.background]).toStrictEqual([
      { _tag: "Image", backdropId: "backdrop-1" },
      { _tag: "None" },
    ])
  })

  it("offers Katip's photos once the image tab is shown, and exports the one chosen in full", async () => {
    const fileOf = vi.fn((url: string) => Promise.resolve(new Blob([url])))
    const { shelf, exportPicture } = renderMedia(undefined, "newer", "en", { fileOf })
    await waitFor(() => expect(editor()).toBeTruthy())
    const loadedAtFirst = fileOf.mock.calls.length

    await fireEvent.click(screen.getByRole("tab", { name: "Image" }))
    await fireEvent.click(screen.getByRole("radio", { name: "Yosemite Valley, by Sam Forrest" }))
    await fireEvent.click(screen.getByRole("button", { name: "Download" }))
    await waitFor(() => expect(exportPicture).toHaveBeenCalled())
    const exportedPhoto = await exportPicture.mock.calls[0]?.[2].photoOf("Yosemite")

    expect([
      loadedAtFirst,
      fileOf.mock.calls.filter(([url]) => url.endsWith("-small.webp")).length,
      fileOf.mock.calls.some(
        ([url]) => url === "https://katip.qaynam.dev/wallpapers/yosemite.webp",
      ),
      lastEdit(shelf)?.background,
      await exportedPhoto?.text(),
    ]).toStrictEqual([
      0,
      10,
      true,
      { _tag: "Photo", name: "Yosemite" },
      "https://katip.qaynam.dev/wallpapers/yosemite.webp",
    ])
  })

  it("says so when Katip's photos can't be loaded, and links to whose they are", async () => {
    renderMedia(undefined, "newer", "en", { fileOf: () => Promise.reject(new Error("offline")) })
    await waitFor(() => expect(editor()).toBeTruthy())

    await fireEvent.click(screen.getByRole("tab", { name: "Image" }))

    await waitFor(() =>
      expect(screen.getByText("Couldn’t load the photos from Katip’s site")).toBeTruthy(),
    )
    expect(screen.getByRole("link", { name: "Photo Credits" }).getAttribute("href")).toBe(
      "https://katip.qaynam.dev/credits/",
    )
  })

  it("blurs a painted background and turns it gray, offered only once there is one", async () => {
    const { shelf } = renderMedia()
    await waitFor(() => expect(editor()).toBeTruthy())
    const offeredAtFirst = screen.queryByRole("radiogroup", { name: "Blur" })

    await fireEvent.click(screen.getByRole("tab", { name: "Gradient" }))
    await fireEvent.click(screen.getByRole("radio", { name: "Aurora" }))
    await fireEvent.click(
      within(screen.getByRole("radiogroup", { name: "Blur" })).getByRole("radio", {
        name: "Large",
      }),
    )
    await fireEvent.click(screen.getByRole("switch", { name: "Grayscale" }))

    expect([
      offeredAtFirst,
      lastEdit(shelf)?.backgroundBlur,
      lastEdit(shelf)?.backgroundGrayscale,
    ]).toStrictEqual([null, "Large", true])
  })

  it("puts a macOS window or Safari around the picture, light or dark", async () => {
    const { shelf } = renderMedia()
    await waitFor(() => expect(editor()).toBeTruthy())
    const schemeShownAtFirst = screen.queryByRole("radiogroup", { name: "Window Color" })

    await fireEvent.click(
      within(screen.getByRole("radiogroup", { name: "Window" })).getByRole("radio", {
        name: "Safari",
      }),
    )
    await fireEvent.click(
      within(screen.getByRole("radiogroup", { name: "Window Color" })).getByRole("radio", {
        name: "Dark",
      }),
    )

    expect([
      schemeShownAtFirst,
      lastEdit(shelf)?.frame,
      lastEdit(shelf)?.frameScheme,
    ]).toStrictEqual([null, "Safari", "Dark"])
  })

  it("gives the picture padding when a window is first put around it, unless padding was chosen", async () => {
    const { shelf } = renderMedia()
    await waitFor(() => expect(editor()).toBeTruthy())
    const choose = (group: string, name: string) =>
      fireEvent.click(
        within(screen.getByRole("radiogroup", { name: group })).getByRole("radio", {
          name,
        }),
      )

    await choose("Window", "macOS")
    const firstPut = lastEdit(shelf)?.padding
    await choose("Padding", "None")
    await choose("Window", "Safari")
    const switched = lastEdit(shelf)?.padding
    await choose("Window", "None")
    await choose("Padding", "Large")
    await choose("Window", "macOS")

    expect([firstPut, switched, lastEdit(shelf)?.padding]).toStrictEqual([
      "Medium",
      "None",
      "Large",
    ])
  })

  it("shows the adjustments beside the picture", async () => {
    renderMedia()

    await waitFor(() =>
      expect(
        within(screen.getByRole("complementary", { name: "Adjustments" })).getByRole("radiogroup", {
          name: "Padding",
        }),
      ).toBeTruthy(),
    )
  })

  it("is in the display language", async () => {
    renderMedia(undefined, "newer", "ja")

    await waitFor(() => expect(screen.getByRole("radiogroup", { name: "余白" })).toBeTruthy())
  })
})
