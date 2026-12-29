import { expect, type Locator, type Page, type Worker } from "@playwright/test"

/** Creates bookmarks in order in the folder of the first Space, "Home". Entries without `url` become folders. */
export const seedPins = (
  background: Worker,
  pins: ReadonlyArray<{ readonly title: string; readonly url?: string }>,
) =>
  background.evaluate(async (pins) => {
    const [root] = await chrome.bookmarks.search({ title: "Katip" })
    const home =
      root === undefined
        ? undefined
        : (await chrome.bookmarks.getChildren(root.id)).find((node) => node.title === "Home")
    if (home === undefined) throw new Error("the first Space's folder does not exist yet")
    for (const pin of pins) await chrome.bookmarks.create({ parentId: home.id, ...pin })
  }, pins)

/** Opens the local site's pages in tabs, in the given order, without activating them. */
export const openPages = (background: Worker, urls: ReadonlyArray<string>) =>
  background.evaluate(async (urls) => {
    for (const url of urls) await chrome.tabs.create({ url, active: false })
  }, urls)

/**
 * Renders the tabs showing the local site in index order, as path and state,
 * e.g. `"/a pinned"`, `"/b split"`, `"/c active"`.
 */
export const pagesInBrowser = (background: Worker, site: string) =>
  background.evaluate(
    async (site) =>
      (await chrome.tabs.query({}))
        .filter((tab) => (tab.pendingUrl ?? tab.url ?? "").startsWith(site))
        .sort((a, b) => a.windowId - b.windowId || a.index - b.index)
        .map((tab) =>
          [
            new URL(tab.pendingUrl ?? tab.url ?? "").pathname,
            ...(tab.pinned ? ["pinned"] : []),
            ...((tab as { splitViewId?: number }).splitViewId === undefined ||
            (tab as { splitViewId?: number }).splitViewId === -1
              ? []
              : ["split"]),
            ...(tab.active ? ["active"] : []),
          ].join(" "),
        ),
    site,
  )

/** Renders the contents of a Space's bookmark folder by title. A folder is `name[contents …]`. */
export const pinnedBookmarks = (background: Worker, spaceName = "Home") =>
  background.evaluate(async (spaceName) => {
    const [root] = await chrome.bookmarks.search({ title: "Katip" })
    if (root === undefined) return null
    const space = (await chrome.bookmarks.getChildren(root.id)).find(
      (node) => node.title === spaceName,
    )
    if (space === undefined) return null
    const [tree] = await chrome.bookmarks.getSubTree(space.id)
    const render = (node: chrome.bookmarks.BookmarkTreeNode): string =>
      node.url === undefined
        ? `${node.title}[${(node.children ?? []).map(render).join(" ")}]`
        : node.title
    return (tree?.children ?? []).map(render)
  }, spaceName)

/** The tab names in the temporary tabs, in display order. A split view row yields both of its tabs. */
export const temporaryTitles = (sidebar: Page) =>
  sidebar
    .getByRole("region", { name: "Temporary tabs" })
    .getByRole("listitem")
    .getByRole("button", { name: /^Page \// })

export const isSplitViewAvailable = (background: Worker) =>
  background.evaluate(() => typeof chrome.tabs.createSplit === "function")

export const chromeVersionOf = (background: Worker) =>
  background.evaluate(() => Number(/Chrome\/(\d+)/.exec(navigator.userAgent)?.[1] ?? 0))

/**
 * `ratio` is the drop height within the target: near the top inserts before, near the bottom
 * after, and the middle of a folder drops into it. The drag starts at the middle of the source,
 * and `across` is where it ends across the target: by default right of where it started, which
 * over the middle of a temporary tab splits with it on the right.
 */
export const dragOnto = async (source: Locator, target: Locator, ratio: number, across = 0.75) => {
  const box = await target.boundingBox()
  if (box === null) throw new Error("the drop target is not visible")
  await source.dragTo(target, { targetPosition: { x: box.width * across, y: box.height * ratio } })
}

/**
 * Drops a link on `target` as one dragged from a page does, with the data Chrome gives such a drag.
 * Dispatched in the side panel's page: a real drag from another page can't be driven from a test.
 */
export const dropLink = async (target: Locator, url: string, text: string) => {
  const box = await target.boundingBox()
  if (box === null) throw new Error("the drop target is not visible")
  const dataTransfer = await target.page().evaluateHandle(
    ([url, text]) => {
      const data = new DataTransfer()
      data.setData("text/uri-list", url)
      data.setData("text/html", `<meta charset="utf-8"><a href="${url}">${text}</a>`)
      data.setData("text/plain", url)
      return data
    },
    [url, text] as const,
  )
  const at = { clientX: box.x + box.width / 2, clientY: box.y + box.height / 2 }
  await target.dispatchEvent("dragenter", { dataTransfer, ...at })
  await target.dispatchEvent("dragover", { dataTransfer, ...at })
  await target.dispatchEvent("drop", { dataTransfer, ...at })
}

export const renameRow = async (sidebar: Page, row: Locator, title: string) => {
  await row.dblclick()
  await sidebar.keyboard.press("ControlOrMeta+A")
  await sidebar.keyboard.type(title)
  await sidebar.keyboard.press("Enter")
}

/** Opens the row's context menu and chooses the items in `path` in order; intermediate items open submenus. */
export const chooseFromMenu = async (
  sidebar: Page,
  row: Locator,
  ...path: ReadonlyArray<string>
) => {
  await row.click({ button: "right" })
  for (const item of path) {
    await sidebar.getByRole("menu").getByRole("menuitem", { name: item, exact: true }).click()
  }
}

/** Creates a Space from the bottom bar, enters `name` in the name editor that opens, and closes the theme picker. */
export const createSpace = async (sidebar: Page, name: string) => {
  await sidebar.getByRole("button", { name: "Create Space" }).click()
  await sidebar.getByRole("textbox", { name: "Space name" }).fill(name)
  await sidebar.keyboard.press("Enter")
  await sidebar.keyboard.press("Escape")
  await expect(sidebar.getByRole("heading", { name })).toBeVisible()
}
