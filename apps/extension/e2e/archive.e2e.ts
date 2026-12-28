import type { Page, Worker } from "@playwright/test"
import { expect, test } from "./fixtures"
import { chooseFromMenu, openPages, pagesInBrowser, temporaryTitles } from "./sidebar-actions"

const openArchive = async (sidebar: Page) => {
  await sidebar.getByRole("button", { name: "Space menu" }).click()
  await sidebar
    .getByRole("menu")
    .getByRole("menuitem", { name: "Open Archive", exact: true })
    .click()
}

test.beforeEach(async ({ sidebar }) => {
  await expect(sidebar.getByRole("heading", { name: "Home" })).toBeVisible()
})

test("Archive in the tab menu closes the tab and lists it in the archive", async ({
  site,
  sidebar,
  background,
}) => {
  await openPages(background, [`${site}/a`, `${site}/b`])
  const temporary = sidebar.getByRole("region", { name: "Temporary tabs" })

  await chooseFromMenu(sidebar, temporary.getByRole("button", { name: "Page /a" }), "Archive")
  await openArchive(sidebar)

  await expect.poll(() => pagesInBrowser(background, site)).toStrictEqual(["/b"])
  await expect(
    sidebar.getByRole("region", { name: "Archive" }).getByRole("button", { name: /Page \/a/ }),
  ).toBeVisible()
})

test("clicking an archive entry reopens it as a temporary tab of its Space and removes it from the archive", async ({
  site,
  sidebar,
  background,
}) => {
  await openPages(background, [`${site}/a`])
  await chooseFromMenu(
    sidebar,
    sidebar
      .getByRole("region", { name: "Temporary tabs" })
      .getByRole("button", { name: "Page /a" }),
    "Archive",
  )
  await openArchive(sidebar)
  const archive = sidebar.getByRole("region", { name: "Archive" })

  await archive.getByRole("button", { name: /Page \/a/ }).click()

  await expect.poll(() => pagesInBrowser(background, site)).toStrictEqual(["/a active"])
  await expect(archive.getByText("No archived tabs")).toBeVisible()
  await sidebar.getByRole("button", { name: "Close Archive" }).click()
  await expect(temporaryTitles(sidebar)).toHaveText(["Page /a"])
})

test("removing an archive entry deletes it from the list without reopening it", async ({
  site,
  sidebar,
  background,
}) => {
  await openPages(background, [`${site}/a`])
  await chooseFromMenu(
    sidebar,
    sidebar
      .getByRole("region", { name: "Temporary tabs" })
      .getByRole("button", { name: "Page /a" }),
    "Archive",
  )
  await openArchive(sidebar)
  const archive = sidebar.getByRole("region", { name: "Archive" })

  await archive.getByRole("button", { name: "Remove from Archive" }).click()

  await expect(archive.getByText("No archived tabs")).toBeVisible()
  await expect.poll(() => pagesInBrowser(background, site)).toStrictEqual([])
})

const bringToFront = (background: Worker, url: string) =>
  background.evaluate(async (url) => {
    const [tab] = await chrome.tabs.query({ url })
    if (tab?.id === undefined) throw new Error(`no tab shows ${url}`)
    await chrome.tabs.update(tab.id, { active: true })
  }, url)

const recordedTimes = (background: Worker, site: string) =>
  background.evaluate(async (site) => {
    const key = "katip/restore-snapshot"
    const records =
      ((await chrome.storage.local.get(key))[key] as
        ReadonlyArray<{ url: string; lastActiveAt?: number | null }> | undefined) ?? []
    return Object.fromEntries(
      records
        .filter((record) => record.url.startsWith(site))
        .map((record) => [new URL(record.url).pathname, record.lastActiveAt ?? null]),
    )
  }, site)

test("the restore record keeps when each tab was left, to go by after a restart or an update", async ({
  site,
  sidebar,
  background,
}) => {
  await openPages(background, [`${site}/a`, `${site}/b`])
  await expect(temporaryTitles(sidebar)).toHaveCount(2)
  await bringToFront(background, `${site}/a`)
  const beforeLeaving = await background.evaluate(() => Date.now())

  await bringToFront(background, `${site}/b`)

  await expect
    .poll(async () => (await recordedTimes(background, site))["/a"] ?? 0)
    .toBeGreaterThanOrEqual(beforeLeaving)
})

test("with auto archive on, a temporary tab unused for longer than the chosen time is archived and closed, but not one left just now", async ({
  site,
  sidebar,
  background,
}) => {
  test.setTimeout(150_000)
  await background.evaluate(async () => {
    const key = "katip/settings"
    const stored: object = (await chrome.storage.sync.get(key))[key] ?? {}
    await chrome.storage.sync.set({
      [key]: { ...stored, autoArchive: { enabled: true, idleMinutes: 1 } },
    })
  })
  await openPages(background, [`${site}/idle`, `${site}/read`, `${site}/next`])
  await expect(temporaryTitles(sidebar)).toHaveCount(3)
  await bringToFront(background, `${site}/read`)

  await sidebar.waitForTimeout(62_000)
  await bringToFront(background, `${site}/next`)
  // Not waiting for the next check, up to a minute away: an unpacked extension's alarm can be
  // set to go off at once
  await background.evaluate(() =>
    chrome.alarms.create("katip/auto-archive", { when: Date.now() + 200 }),
  )

  await expect.poll(() => pagesInBrowser(background, site)).toStrictEqual(["/read", "/next active"])
  await openArchive(sidebar)
  await expect(
    sidebar.getByRole("region", { name: "Archive" }).getByRole("button", { name: /Page \/idle/ }),
  ).toBeVisible()
})
test.fixme("auto archive never closes pins, Favorites or audible tabs", () => {})
test.fixme("showing All Spaces in the archive lists other Spaces' entries with their Space names", () => {})
