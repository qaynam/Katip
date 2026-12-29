import type { BrowserContext, Page, Worker } from "@playwright/test"
import { cp, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { launchWithExtension } from "./browser-launch"
import { EXTENSION_DIR } from "./extension-dir"
import { expect, test } from "./fixtures"
import {
  chromeVersionOf,
  isSplitViewAvailable,
  openPages,
  pagesInBrowser,
  pinnedBookmarks,
  temporaryTitles,
} from "./sidebar-actions"

/**
 * Activates the tab at `url`, then opens Spotlight with the sidebar's search button.
 * The tab must have finished loading (its page name shows in the sidebar).
 */
const openSpotlightOver = async (
  context: BrowserContext,
  sidebar: Page,
  background: Worker,
  url: string,
) => {
  await background.evaluate(async (url) => {
    const [tab] = await chrome.tabs.query({ url })
    if (tab?.id !== undefined) await chrome.tabs.update(tab.id, { active: true })
  }, url)
  const opened = context.waitForEvent("page", (page) => page.url().includes("/spotlight/"))
  await sidebar.getByRole("button", { name: "Open Command Palette" }).click()
  const spotlight = await opened
  await expect(spotlight.getByRole("combobox")).toBeFocused()
  return spotlight
}

const choose = async (spotlight: Page, query: string, option: string | RegExp) => {
  await spotlight.getByRole("combobox").fill(query)
  await spotlight
    .getByRole("listbox", { name: "Suggestions" })
    .getByRole("option", { name: option })
    .click()
}

/** Adds a command in the settings that searches `${site}/search` for what follows `!here`. */
const addSearchCommand = async (context: BrowserContext, background: Worker, site: string) => {
  const settings = await context.newPage()
  await settings.goto(new URL("options/index.html", background.url()).href)
  await settings.getByRole("tab", { name: "Command Palette" }).click()
  await settings.getByRole("button", { name: "Add Command" }).click()
  const form = settings.getByRole("form", { name: "New Command" })
  await form.getByLabel("Name").fill("Search the test site")
  await form.getByLabel("URL").fill(`${site}/search?q=%s`)
  await form.getByLabel("Keyword").fill("here")
  await form.getByRole("button", { name: "Save" }).click()
  await expect(settings.getByText("Search the test site")).toBeVisible()
  await settings.close()
}

const searchedOnSite = (background: Worker, site: string) =>
  background.evaluate(
    async (site) =>
      (await chrome.tabs.query({}))
        .map((tab) => tab.pendingUrl ?? tab.url ?? "")
        .filter((url) => url.startsWith(`${site}/search`)),
    site,
  )

// Not by turning history search on in the settings, nor by letting the tab switcher picture every
// page: Chrome grants an optional permission only through its prompt, which a test can't answer
const extensionGranted = async (grant: { permission?: string; origin?: string }) => {
  const dir = await mkdtemp(join(tmpdir(), "katip-e2e-granted-"))
  await cp(EXTENSION_DIR, dir, { recursive: true })
  const manifestPath = join(dir, "manifest.json")
  const manifest = JSON.parse(await readFile(manifestPath, "utf8")) as chrome.runtime.ManifestV3
  const { permission, origin } = grant
  await writeFile(
    manifestPath,
    JSON.stringify({
      ...manifest,
      permissions: [
        ...(manifest.permissions ?? []),
        ...(permission === undefined ? [] : [permission]),
      ],
      optional_permissions: (manifest.optional_permissions ?? []).filter(
        (optional) => optional !== permission,
      ),
      host_permissions: [
        ...(manifest.host_permissions ?? []),
        ...(origin === undefined ? [] : [origin]),
      ],
      optional_host_permissions: (manifest.optional_host_permissions ?? []).filter(
        (optional) => optional !== origin,
      ),
    }),
  )
  return dir
}

const testGranted = (
  grant: { permission?: string; origin?: string },
  display: Parameters<typeof launchWithExtension>[2] = {},
) =>
  test.extend({
    // eslint-disable-next-line no-empty-pattern -- Playwright reads dependencies from the destructured argument
    context: async ({}, use) => {
      const dir = await extensionGranted(grant)
      const { context, close } = await launchWithExtension(dir, [], display)
      await use(context)
      await close()
      await rm(dir, { recursive: true, force: true })
    },
  })

const testWithHistoryAccess = testGranted({ permission: "history" })

const testPicturingEveryPage = testGranted({ origin: "<all_urls>" }, { viewport: null })

/** The paths of the local site's pages in the browsing history, most recently visited first. */
const pathsInHistory = (background: Worker, site: string) =>
  background.evaluate(
    async (site) =>
      (await chrome.history.search({ text: "", startTime: 0 }))
        .filter((page) => page.url?.startsWith(site) === true && page.title !== "")
        .map((page) => new URL(page.url ?? "").pathname),
    site,
  )

test.beforeEach(async ({ sidebar }) => {
  await expect(sidebar.getByRole("heading", { name: "Home" })).toBeVisible()
})

test("choosing an open tab by name activates it and closes the Command Palette", async ({
  site,
  context,
  sidebar,
  background,
}) => {
  await openPages(background, [`${site}/a`, `${site}/b`])
  await expect(temporaryTitles(sidebar)).toHaveText(["Page /b", "Page /a"])
  const spotlight = await openSpotlightOver(context, sidebar, background, `${site}/a`)

  await choose(spotlight, "Page /b", /^Page \/b\s+Home/)

  await expect.poll(() => pagesInBrowser(background, site)).toStrictEqual(["/a", "/b active"])
  await expect.poll(() => spotlight.isClosed()).toBe(true)
})

test("Pin Tab pins the active tab", async ({ site, context, sidebar, background }) => {
  await openPages(background, [`${site}/a`])
  await expect(temporaryTitles(sidebar)).toHaveText(["Page /a"])
  const spotlight = await openSpotlightOver(context, sidebar, background, `${site}/a`)

  await choose(spotlight, "Pin Tab", /^Pin Tab\s+Command/)

  await expect.poll(() => pinnedBookmarks(background)).toStrictEqual(["Page /a"])
})

test("Duplicate Tab opens a duplicate right after the active tab as a temporary tab of the same Space", async ({
  site,
  context,
  sidebar,
  background,
}) => {
  await openPages(background, [`${site}/a`, `${site}/b`])
  await expect(temporaryTitles(sidebar)).toHaveText(["Page /b", "Page /a"])
  const spotlight = await openSpotlightOver(context, sidebar, background, `${site}/a`)

  await choose(spotlight, "Duplicate Tab", /^Duplicate Tab\s+Command/)

  await expect.poll(() => pagesInBrowser(background, site)).toStrictEqual(["/a", "/a active", "/b"])
  await expect(temporaryTitles(sidebar)).toHaveCount(3)
})

test("entering a URL and pressing Enter opens it as a temporary tab of the shown Space", async ({
  site,
  context,
  sidebar,
  background,
}) => {
  await openPages(background, [`${site}/a`])
  await expect(temporaryTitles(sidebar)).toHaveText(["Page /a"])
  const spotlight = await openSpotlightOver(context, sidebar, background, `${site}/a`)

  await spotlight.getByRole("combobox").fill(`${site}/typed`)
  await expect(spotlight.getByRole("option").first()).toContainText("Open")
  await spotlight.keyboard.press("Enter")

  await expect.poll(() => pagesInBrowser(background, site)).toStrictEqual(["/a", "/typed active"])
  await expect(temporaryTitles(sidebar)).toHaveText(["Page /typed", "Page /a"])
})

test("a bang from the bundled list is offered for the trigger typed after !", async ({
  site,
  context,
  sidebar,
  background,
}) => {
  await openPages(background, [`${site}/a`])
  await expect(temporaryTitles(sidebar)).toHaveText(["Page /a"])
  const spotlight = await openSpotlightOver(context, sidebar, background, `${site}/a`)

  await spotlight.getByRole("combobox").fill("!gh")

  await expect(spotlight.getByRole("option").first()).toContainText("Open GitHub")
})

test("a command added in the settings searches the site for what follows its keyword", async ({
  site,
  context,
  sidebar,
  background,
}) => {
  await addSearchCommand(context, background, site)
  await openPages(background, [`${site}/a`])
  await expect(temporaryTitles(sidebar)).toHaveText(["Page /a"])
  const spotlight = await openSpotlightOver(context, sidebar, background, `${site}/a`)

  await spotlight.getByRole("combobox").fill("!here hello world")
  await expect(spotlight.getByRole("option").first()).toContainText("hello world")
  await spotlight.keyboard.press("Enter")

  await expect.poll(() => pagesInBrowser(background, site)).toStrictEqual(["/a", "/search active"])
  expect(await searchedOnSite(background, site)).toStrictEqual([`${site}/search?q=hello+world`])
})

test("in a site, Enter pressed right after typing fast searches the site for all that was typed", async ({
  site,
  context,
  sidebar,
  background,
}) => {
  await addSearchCommand(context, background, site)
  await openPages(background, [`${site}/a`])
  await expect(temporaryTitles(sidebar)).toHaveText(["Page /a"])
  const spotlight = await openSpotlightOver(context, sidebar, background, `${site}/a`)
  const field = spotlight.getByRole("combobox")
  await field.pressSequentially("!here ")
  await expect(field).toHaveAccessibleName("Search the test site: what to search for")

  await spotlight.keyboard.type("hello world")
  await spotlight.keyboard.press("Enter")

  await expect
    .poll(() => searchedOnSite(background, site))
    .toStrictEqual([`${site}/search?q=hello+world`])
})

test("Open in Split View opens the address typed next on the right of the active tab, split with it and shown", async ({
  site,
  context,
  sidebar,
  background,
}) => {
  test.skip(
    !(await isSplitViewAvailable(background)),
    "Chrome without the split view API (154 or earlier)",
  )
  await openPages(background, [`${site}/a`])
  await expect(temporaryTitles(sidebar)).toHaveText(["Page /a"])
  const spotlight = await openSpotlightOver(context, sidebar, background, `${site}/a`)

  await choose(spotlight, "split", /^Open in Split View/)
  const field = spotlight.getByRole("combobox")
  await expect(field).toHaveAttribute("placeholder", "Search or enter a URL to open on the right")
  await field.fill(`${site}/b`)
  await spotlight
    .getByRole("listbox", { name: "Suggestions" })
    .getByRole("option", { name: /Open on the right/ })
    .click()

  await expect
    .poll(() =>
      background.evaluate(async (site) => {
        const split = (await chrome.tabs.query({})).filter(
          (tab) => tab.splitViewId !== undefined && tab.splitViewId !== -1,
        )
        return split
          .sort((one, other) => one.index - other.index)
          .map((tab) => {
            const url = tab.pendingUrl ?? tab.url ?? ""
            const page = url.startsWith(site) ? url.slice(site.length) : url
            return tab.active ? `${page} active` : page
          })
      }, site),
    )
    .toStrictEqual(["/a", "/b active"])
})

testWithHistoryAccess(
  "Search History finds a closed page in the history through a typo in its title, and opens it",
  async ({ site, context, sidebar, background }) => {
    await openPages(background, [`${site}/documentation`, `${site}/a`])
    await expect(temporaryTitles(sidebar)).toHaveText(["Page /a", "Page /documentation"])
    await background.evaluate(async (url) => {
      const [tab] = await chrome.tabs.query({ url })
      if (tab?.id !== undefined) await chrome.tabs.remove(tab.id)
    }, `${site}/documentation`)
    await expect.poll(() => pathsInHistory(background, site)).toContain("/documentation")
    const spotlight = await openSpotlightOver(context, sidebar, background, `${site}/a`)

    await choose(spotlight, "search history", /^Search History/)
    await expect(spotlight.getByRole("combobox")).toHaveAccessibleName("Search browsing history")
    await spotlight.getByRole("combobox").fill("documantation")
    await expect(spotlight.getByRole("option")).toHaveText([/^.?Page \/documentation/])
    await spotlight.keyboard.press("Enter")

    await expect
      .poll(() => pagesInBrowser(background, site))
      .toStrictEqual(["/a", "/documentation active"])
  },
)

test("Search History without the history permission offers to turn it on, opening the settings there", async ({
  site,
  context,
  sidebar,
  background,
}) => {
  await openPages(background, [`${site}/a`])
  await expect(temporaryTitles(sidebar)).toHaveText(["Page /a"])
  const spotlight = await openSpotlightOver(context, sidebar, background, `${site}/a`)

  await choose(spotlight, "search history", /^Search History/)
  await expect(spotlight.getByRole("option")).toHaveText([/Turn On History Search in Settings/])
  const opened = context.waitForEvent("page", (page) => page.url().includes("/options/"))
  await spotlight.keyboard.press("Enter")

  const settings = await opened
  await expect(settings.getByRole("tab", { name: "Command Palette" })).toHaveAttribute(
    "aria-selected",
    "true",
  )
  await expect(
    settings.getByRole("switch", { name: "Search browsing history too" }),
  ).not.toBeChecked()
})

const folderWithFile = async () => {
  const folder = await realpath(await mkdtemp(join(tmpdir(), "katip-e2e-files-")))
  await mkdir(join(folder, "My Notes"))
  await writeFile(join(folder, "My Notes", "a b.html"), "<!doctype html><title>Local file</title>")
  return folder
}

const tabUrls = (background: Worker) =>
  background.evaluate(async () =>
    (await chrome.tabs.query({})).map((tab) => tab.pendingUrl ?? tab.url ?? ""),
  )

// Not in Chrome's types, as only chrome://extensions has the API
interface DeveloperPrivate {
  updateProfileConfiguration(update: { inDeveloperMode: boolean }): Promise<void>
  updateExtensionConfiguration(update: { extensionId: string; fileAccess: boolean }): Promise<void>
}

const denyFileUrls = async (context: BrowserContext, background: Worker) => {
  const extensionId = new URL(background.url()).host
  const extensions = await context.newPage()
  await extensions.goto("chrome://extensions")
  // Not left off: the copy reloaded from its folder would then be disabled, as Chrome runs
  // extensions from a folder only in developer mode
  await extensions.evaluate(() =>
    (
      chrome as unknown as { developerPrivate: DeveloperPrivate }
    ).developerPrivate.updateProfileConfiguration({ inDeveloperMode: true }),
  )
  const reloaded = context.waitForEvent("serviceworker", (worker) => worker !== background)
  await extensions.evaluate(
    (extensionId) =>
      (
        chrome as unknown as { developerPrivate: DeveloperPrivate }
      ).developerPrivate.updateExtensionConfiguration({ extensionId, fileAccess: false }),
    extensionId,
  )
  const worker = await reloaded
  await extensions.close()
  const sidebar = await context.newPage()
  await expect(async () => {
    await sidebar.goto(`chrome-extension://${extensionId}/sidepanel/index.html`)
    await expect(sidebar.getByRole("heading", { name: "Home" })).toBeVisible({ timeout: 1000 })
  }).toPass()
  return { worker, sidebar }
}

test("a path typed with spaces in its names opens the file", async ({
  site,
  context,
  sidebar,
  background,
}) => {
  const folder = await folderWithFile()
  await openPages(background, [`${site}/a`])
  await expect(temporaryTitles(sidebar)).toHaveText(["Page /a"])
  const spotlight = await openSpotlightOver(context, sidebar, background, `${site}/a`)

  await spotlight.getByRole("combobox").fill(`${folder}/My Notes/a b.html`)
  await expect(spotlight.getByRole("option").first()).toContainText("Open")
  await spotlight.keyboard.press("Enter")

  await expect
    .poll(() =>
      background.evaluate(async () => {
        const [shown] = await chrome.tabs.query({ active: true, lastFocusedWindow: true })
        return [shown?.url, shown?.title]
      }),
    )
    .toStrictEqual([`file://${folder}/My%20Notes/a%20b.html`, "Local file"])
  await rm(folder, { recursive: true, force: true })
})

test("while the browser doesn't let Katip open file URLs, a path typed offers to allow it on Katip's page among the extensions", async ({
  site,
  context,
  background,
}) => {
  const folder = await folderWithFile()
  const { worker, sidebar } = await denyFileUrls(context, background)
  expect(await worker.evaluate(() => chrome.extension.isAllowedFileSchemeAccess())).toBe(false)
  await openPages(worker, [`${site}/a`])
  const spotlight = await openSpotlightOver(context, sidebar, worker, `${site}/a`)

  await spotlight.getByRole("combobox").fill(`${folder}/My Notes/a b.html`)
  await expect(spotlight.getByRole("option").first()).toContainText(
    "Allow Access to File URLs in Extension Settings",
  )
  await spotlight.keyboard.press("Enter")

  const extensionId = new URL(worker.url()).host
  await expect.poll(() => tabUrls(worker)).toContain(`chrome://extensions/?id=${extensionId}`)
  expect((await tabUrls(worker)).filter((url) => url.startsWith("file:"))).toStrictEqual([])
  await rm(folder, { recursive: true, force: true })
})

const pngSizeOf = (png: Buffer) => [png.readUInt32BE(16), png.readUInt32BE(20)]

const pageAt = async (context: BrowserContext, url: string) => {
  await expect.poll(() => context.pages().some((page) => page.url() === url)).toBe(true)
  return context.pages().find((page) => page.url() === url) as Page
}

/**
 * Takes a screenshot of the tab at `url` with the Command Palette, and opens it to edit with the
 * button of the notice it shows on the page.
 */
const takeScreenshotToEdit = async (
  context: BrowserContext,
  sidebar: Page,
  background: Worker,
  url: string,
) => {
  const page = await pageAt(context, url)
  const spotlight = await openSpotlightOver(context, sidebar, background, url)
  await choose(spotlight, "screenshot", /^Take Screenshot\s/)
  const opened = context.waitForEvent("page", (each) => each.url().includes("/media/"))
  await page.locator("katip-screenshot").getByRole("button", { name: "Edit" }).click()
  return opened
}

// Not one system: the browser runs on the machine the tests run on, a Mac or Linux in CI
const SYSTEM_NAMES: Partial<Record<NodeJS.Platform, string>> = {
  darwin: "macOS",
  linux: "Linux",
  win32: "Windows",
}

testPicturingEveryPage(
  "Take Screenshot keeps the picture in the media, opens it there to edit, and saves it as edited",
  async ({ site, context, sidebar, background }) => {
    await openPages(background, [`${site}/a`])
    await expect(temporaryTitles(sidebar)).toHaveText(["Page /a"])
    const page = await pageAt(context, `${site}/a`)
    const screen = await page.evaluate(() => ({
      width: Math.round(window.innerWidth * window.devicePixelRatio),
      height: Math.round(window.innerHeight * window.devicePixelRatio),
      viewport: `${window.innerWidth} × ${window.innerHeight} px`,
      pixelRatio: `@${window.devicePixelRatio}x`,
    }))
    const media = await takeScreenshotToEdit(context, sidebar, background, `${site}/a`)
    await expect(media.getByRole("heading", { level: 2 })).toHaveText("Page /a")
    const told = media.getByRole("complementary", { name: "Adjustments" })
    await expect(told.locator("dt + dd").filter({ hasText: " px" }).first()).toBeVisible()
    expect(
      Object.fromEntries(
        await told
          .locator(".row")
          .evaluateAll((rows) =>
            rows.map((row) => [
              row.querySelector("dt")?.textContent?.trim(),
              row.querySelector("dd")?.textContent?.trim(),
            ]),
          ),
      ),
    ).toMatchObject({
      Title: "Page /a",
      "Visible Area": screen.viewport,
      "Pixel Ratio": screen.pixelRatio,
      Zoom: "100%",
      Space: "Home",
      Browser: expect.stringMatching(/^\S.* \d+$/),
      System: expect.stringMatching(new RegExp(`^${SYSTEM_NAMES[process.platform]} \\(`)),
    })
    await media
      .getByRole("radiogroup", { name: "Padding" })
      .getByRole("radio", { name: "Medium" })
      .click()
    await media
      .getByRole("radiogroup", { name: "Window", exact: true })
      .getByRole("radio", { name: "Safari" })
      .click()
    const saved = media.waitForEvent("download")
    await media.getByRole("button", { name: "Download" }).click()

    const download = await saved
    const padding = Math.round(Math.min(screen.width, screen.height) * 0.08)
    const titleBar = Math.round(screen.width * 0.042)
    expect([
      download.suggestedFilename(),
      pngSizeOf(await readFile(await download.path())),
    ]).toStrictEqual([
      expect.stringMatching(/^Page -a \d{4}-\d{2}-\d{2} \d{2}\.\d{2}\.\d{2}\.png$/),
      [screen.width + padding * 2, screen.height + titleBar + padding * 2],
    ])
    await media.reload()
    await expect(
      media.getByRole("radiogroup", { name: "Padding" }).getByRole("radio", { name: "Medium" }),
    ).toHaveAttribute("aria-checked", "true")
  },
)

testPicturingEveryPage(
  "Take Screenshot keeps the text and links on the screen and where the page came from, and opens the page back where it was taken",
  async ({ site, context, sidebar, background }) => {
    await openPages(background, [`${site}/story`])
    await expect(temporaryTitles(sidebar)).toHaveText(["Page /story"])
    const page = await pageAt(context, `${site}/story`)
    await page.evaluate(() => {
      const lead = document.getElementById("lead")
      if (lead === null) return
      lead.scrollIntoView()
      getSelection()?.selectAllChildren(lead)
    })
    const media = await takeScreenshotToEdit(context, sidebar, background, `${site}/story`)
    const told = media.getByRole("complementary", { name: "Adjustments" })
    await expect(told.getByRole("region", { name: "Text on Screen" })).toBeVisible()
    const rows = Object.fromEntries(
      await told
        .locator(".row")
        .evaluateAll((all) =>
          all.map((row) => [
            row.querySelector("dt")?.textContent?.trim(),
            row.querySelector("dd")?.textContent?.trim(),
          ]),
        ),
    )
    const linksIn = (group: string) =>
      told
        .getByRole("region", { name: group })
        .getByRole("link")
        .evaluateAll((links) =>
          links.map((link) => [
            link.textContent?.trim().replace(/\s+/g, " "),
            link.getAttribute("href"),
          ]),
        )
    expect([
      rows,
      await told.getByRole("region", { name: "Selected Text" }).locator("p").textContent(),
      await told.getByRole("region", { name: "Text on Screen" }).locator("p").textContent(),
      await linksIn("On This Site"),
      await linksIn("Other Sites"),
    ]).toMatchObject([
      {
        "Canonical URL": "https://docs.example/story",
        Site: "Katip Docs",
        Author: "Mina Sato",
        Published: "Dec 1, 2026",
      },
      "Spaces keep each project's tabs apart from the rest",
      "Spaces keep each project's tabs apart from the rest\nNext page Source",
      [["Next page /next", `${site}/next`]],
      [["Source github.com", "https://github.com/katip/katip"]],
    ])

    const reopened = context.waitForEvent("page", (each) => each.url().startsWith(`${site}/story`))
    await media.getByRole("link", { name: "Open Where It Was Taken" }).click()
    const story = await reopened
    await expect.poll(() => story.evaluate(() => window.scrollY)).toBeGreaterThan(2000)
  },
)

testPicturingEveryPage(
  "a photo for a screenshot's background is loaded from Katip's site once the Image tab is shown, and drawn into the saved picture",
  async ({ site, context, sidebar, background }) => {
    const asked: Array<string> = []
    await context.route("https://katip.qaynam.dev/wallpapers/*", async (route) => {
      const file = route.request().url().split("/").at(-1) ?? ""
      asked.push(file)
      await route.fulfill({
        body: await readFile(new URL(`../../web/public/wallpapers/${file}`, import.meta.url)),
        contentType: "image/webp",
        headers: { "Access-Control-Allow-Origin": "*" },
      })
    })
    await openPages(background, [`${site}/a`])
    await expect(temporaryTitles(sidebar)).toHaveText(["Page /a"])
    const media = await takeScreenshotToEdit(context, sidebar, background, `${site}/a`)
    await expect(media.getByRole("heading", { level: 2 })).toHaveText("Page /a")
    const askedBeforeTheTab = [...asked]

    await media.getByRole("tab", { name: "Image" }).click()
    await media.getByRole("radio", { name: "Blue and Purple Flow, by Richard Horvath" }).click()
    await media
      .getByRole("radiogroup", { name: "Padding" })
      .getByRole("radio", { name: "Large" })
      .click()
    const saved = media.waitForEvent("download")
    await media.getByRole("button", { name: "Download" }).click()

    const png = await readFile(await (await saved).path())
    const isDeepBlueInTheCorner = await media.evaluate(
      async (dataUrl) => {
        const image = new Image()
        image.src = dataUrl
        await image.decode()
        const canvas = document.createElement("canvas")
        canvas.width = image.width
        canvas.height = image.height
        const context = canvas.getContext("2d")
        context?.drawImage(image, 0, 0)
        const [red = 0, green = 0, blue = 0] = context?.getImageData(4, 4, 1, 1).data ?? []
        return blue > red + 30 && blue > green + 30
      },
      `data:image/png;base64,${png.toString("base64")}`,
    )
    expect([
      askedBeforeTheTab,
      asked.filter((file) => file.endsWith("-small.webp")).length,
      asked.includes("flow.webp"),
      isDeepBlueInTheCorner,
    ]).toStrictEqual([[], 10, true, true])
  },
)

testPicturingEveryPage(
  "Take Screenshot tells of the screenshot at the top of the page with a picture of it, copied to the clipboard, and opens nothing",
  async ({ site, context, sidebar, background }) => {
    await openPages(background, [`${site}/a`])
    await expect(temporaryTitles(sidebar)).toHaveText(["Page /a"])
    const page = await pageAt(context, `${site}/a`)
    await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: site })
    const spotlight = await openSpotlightOver(context, sidebar, background, `${site}/a`)

    await choose(spotlight, "screenshot", /^Take Screenshot\s/)

    const told = page.locator("katip-screenshot").getByRole("status")
    await expect(told).toHaveText(/^Took a screenshot\s*Copied to the clipboard$/)
    const copied = await page.evaluate(async () =>
      (await navigator.clipboard.read()).flatMap((item) => item.types),
    )
    expect([copied, context.pages().some((each) => each.url().includes("/media/"))]).toStrictEqual([
      ["image/png"],
      false,
    ])
  },
)

test("the sidebar's Media button opens the media page, listed among the Space's tabs, saying where screenshots come from", async ({
  context,
  sidebar,
}) => {
  const opened = context.waitForEvent("page", (each) => each.url().includes("/media/"))

  await sidebar.getByRole("button", { name: "Media" }).click()

  const media = await opened
  await expect(
    media.getByText("Screenshots taken from the Command Palette are kept here").first(),
  ).toBeVisible()
  await expect(
    sidebar
      .getByRole("region", { name: "Temporary tabs" })
      .getByRole("listitem")
      .getByRole("button", { name: "Media" }),
  ).toBeVisible()
})

testPicturingEveryPage(
  "Take Full-Page Screenshot saves the whole page, scrolled down a screen at a time, and scrolls back",
  async ({ context, sidebar, background }) => {
    const folder = await realpath(await mkdtemp(join(tmpdir(), "katip-e2e-tall-")))
    await writeFile(
      join(folder, "tall.html"),
      "<!doctype html><title>Tall page</title><style>body{margin:0}header{position:fixed;top:0;width:100%;height:40px;background:#c00}main{height:3000px;background:linear-gradient(#fff,#00f)}</style><header></header><main></main>",
    )
    const url = `file://${folder}/tall.html`
    await openPages(background, [url])
    const page = await pageAt(context, url)
    await page.evaluate(() => window.scrollTo(0, 500))
    const spotlight = await openSpotlightOver(context, sidebar, background, url)
    const saved = page.waitForEvent("download", { timeout: 30_000 })

    await choose(spotlight, "full page screenshot", /^Take Full-Page Screenshot\s/)

    const download = await saved
    const png = await readFile(await download.path())
    const screen = await page.evaluate(() => ({
      width: window.innerWidth,
      height: window.innerHeight,
      ratio: window.devicePixelRatio,
    }))
    const isRedAt = await page.evaluate(
      async ({ dataUrl, points }) => {
        const image = new Image()
        image.src = dataUrl
        await image.decode()
        const canvas = document.createElement("canvas")
        canvas.width = image.width
        canvas.height = image.height
        const context = canvas.getContext("2d")
        context?.drawImage(image, 0, 0)
        return points.map(([x, y]) => {
          const [red = 0, green = 0, blue = 0] = context?.getImageData(x, y, 1, 1).data ?? []
          return red > 150 && green < 80 && blue < 80
        })
      },
      {
        dataUrl: `data:image/png;base64,${png.toString("base64")}`,
        points: [
          [10, Math.round(20 * screen.ratio)],
          [10, Math.round((screen.height + 20) * screen.ratio)],
        ] as ReadonlyArray<readonly [number, number]>,
      },
    )
    expect([pngSizeOf(png), isRedAt, await page.evaluate(() => window.scrollY)]).toStrictEqual([
      [Math.round(screen.width * screen.ratio), Math.round(3000 * screen.ratio)],
      [true, false],
      500,
    ])
    await rm(folder, { recursive: true, force: true })
  },
)

test("Take Screenshot over a page Katip may not picture says how to let it", async ({
  site,
  context,
  sidebar,
  background,
}) => {
  await openPages(background, [`${site}/a`])
  await expect(temporaryTitles(sidebar)).toHaveText(["Page /a"])
  const spotlight = await openSpotlightOver(context, sidebar, background, `${site}/a`)

  await choose(spotlight, "screenshot", /^Take Screenshot\s/)

  await expect(spotlight.getByRole("alert")).toHaveText(
    "To take a screenshot of this page, open the Command Palette with its keyboard shortcut, or choose Picture Every Page in the tab switcher",
  )
})

const shownTab = (background: Worker) =>
  background.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true })
    return tab
  })

test("Zoom In goes a step of the browser's zoom, and Reset Zoom goes back", async ({
  site,
  context,
  sidebar,
  background,
}) => {
  await openPages(background, [`${site}/a`])
  await expect(temporaryTitles(sidebar)).toHaveText(["Page /a"])
  const zoom = () =>
    background.evaluate(async (url) => {
      const [tab] = await chrome.tabs.query({ url })
      return tab?.id === undefined ? null : chrome.tabs.getZoom(tab.id)
    }, `${site}/a`)

  await choose(
    await openSpotlightOver(context, sidebar, background, `${site}/a`),
    "zoom in",
    /^Zoom In\s/,
  )
  await expect.poll(zoom).toBeCloseTo(1.1)
  await choose(
    await openSpotlightOver(context, sidebar, background, `${site}/a`),
    "reset zoom",
    /^Reset Zoom\s/,
  )
  await expect.poll(zoom).toBe(1)
})

test("View Page Source opens the page's source in a new tab", async ({
  site,
  context,
  sidebar,
  background,
}) => {
  await openPages(background, [`${site}/a`])
  await expect(temporaryTitles(sidebar)).toHaveText(["Page /a"])
  const spotlight = await openSpotlightOver(context, sidebar, background, `${site}/a`)

  await choose(spotlight, "source", /^View Page Source\s/)

  await expect.poll(async () => (await shownTab(background))?.url).toBe(`view-source:${site}/a`)
})

test("Move Tab to New Window moves the tab alone into a new window", async ({
  site,
  context,
  sidebar,
  background,
}) => {
  await openPages(background, [`${site}/a`, `${site}/b`])
  await expect(temporaryTitles(sidebar)).toHaveText(["Page /b", "Page /a"])
  const spotlight = await openSpotlightOver(context, sidebar, background, `${site}/a`)

  await choose(spotlight, "new window", /^Move Tab to New Window\s/)

  await expect
    .poll(() =>
      background.evaluate(async (url) => {
        const [tab] = await chrome.tabs.query({ url })
        return tab === undefined
          ? null
          : (await chrome.tabs.query({ windowId: tab.windowId })).length
      }, `${site}/a`),
    )
    .toBe(1)
  await expect(temporaryTitles(sidebar)).toHaveText(["Page /b"])
})

test("Unload Other Tabs lets go of the window's other tabs, keeping the one shown", async ({
  site,
  context,
  sidebar,
  background,
}) => {
  test.skip(
    (await chromeVersionOf(background)) < 156,
    "headless Chrome 149 crashes on tabs.discard (156 does not)",
  )
  await openPages(background, [`${site}/a`, `${site}/b`, `${site}/c`])
  await expect(temporaryTitles(sidebar)).toHaveText(["Page /c", "Page /b", "Page /a"])
  const spotlight = await openSpotlightOver(context, sidebar, background, `${site}/b`)

  await choose(spotlight, "unload", /^Unload Other Tabs\s/)

  await expect
    .poll(() =>
      background.evaluate(
        async (site) =>
          (await chrome.tabs.query({}))
            .filter((tab) => tab.url?.startsWith(site) === true)
            .map(
              (tab) =>
                `${new URL(tab.url ?? "").pathname} ${tab.discarded ? "unloaded" : "loaded"}`,
            ),
        site,
      ),
    )
    .toStrictEqual(["/a unloaded", "/b loaded", "/c unloaded"])
})

test("Rename Tab asks for the name in the Command Palette, starting from the tab's, and gives it", async ({
  site,
  context,
  sidebar,
  background,
}) => {
  await openPages(background, [`${site}/a`])
  await expect(temporaryTitles(sidebar)).toHaveText(["Page /a"])
  const spotlight = await openSpotlightOver(context, sidebar, background, `${site}/a`)

  await choose(spotlight, "rename tab", /^Rename Tab\s/)
  await expect(spotlight.getByRole("combobox")).toHaveValue("Page /a")
  await spotlight.getByRole("combobox").fill("Reading list")
  await spotlight.keyboard.press("Enter")

  await expect(
    sidebar
      .getByRole("region", { name: "Temporary tabs" })
      .getByRole("button", { name: /^Reading list/ }),
  ).toBeVisible()
  await expect.poll(() => spotlight.isClosed()).toBe(true)
})

test("Create Space asks for the name in the Command Palette and shows the new Space", async ({
  site,
  context,
  sidebar,
  background,
}) => {
  await openPages(background, [`${site}/a`])
  await expect(temporaryTitles(sidebar)).toHaveText(["Page /a"])
  const spotlight = await openSpotlightOver(context, sidebar, background, `${site}/a`)

  await choose(spotlight, "create space", /^Create Space\s/)
  await spotlight.getByRole("combobox").fill("Work")
  await spotlight.keyboard.press("Enter")

  await expect(sidebar.getByRole("heading", { name: "Work" })).toBeVisible()
})

test.fixme("choosing a closed pin by name opens it as that pin's tab", () => {})
test.fixme("choosing a Space by name switches to it", () => {})
test.fixme("choosing a bookmark opens it as a temporary tab of the shown Space", () => {})
test.fixme("with history search enabled, browsing history appears in the suggestions", () => {})
test.fixme("a query starting with > searches commands only", () => {})
test.fixme("Ctrl+N / Ctrl+P move the selection down and up", () => {})
test.fixme("Escape closes without doing anything", () => {})
