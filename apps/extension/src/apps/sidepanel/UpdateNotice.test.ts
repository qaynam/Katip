import { fireEvent, screen, within } from "@testing-library/svelte"
import { describe, expect, it } from "vitest"
import type { Release } from "#modules/updates"
import { commandsOf, renderSidebar } from "./testing/render-sidebar"
import { sidebarView } from "./testing/view-builders"

const release: Release = {
  version: "1.3.0",
  pageUrl: "https://github.com/qaynam/Katip/releases/tag/v1.3.0",
  publishedAt: "2026-11-20T09:00:00Z",
}

describe("Telling about a newer release", () => {
  it("shows a card at the bottom of the side panel naming the new version", async () => {
    await renderSidebar(sidebarView(), { updateNotice: release })

    expect(await screen.findByRole("region", { name: "Katip 1.3.0 is available" })).toBeTruthy()
  })

  it("shows no card when there's no newer release", async () => {
    await renderSidebar(sidebarView())

    expect(screen.queryByRole("region", { name: /is available/ })).toBeNull()
  })

  it("opens the release's page when asked what's new, and doesn't tell about it again", async () => {
    const { connection, updateNotices } = await renderSidebar(sidebarView(), {
      updateNotice: release,
    })

    await fireEvent.click(await screen.findByRole("button", { name: "See what’s new" }))

    expect(commandsOf(connection.sentCommands, "OpenUrl")).toMatchObject([{ url: release.pageUrl }])
    expect(screen.queryByRole("region", { name: "Katip 1.3.0 is available" })).toBeNull()
    expect(updateNotices.dismissed).toStrictEqual(["1.3.0"])
  })

  it("stops telling about the release once the card is dismissed", async () => {
    const { updateNotices } = await renderSidebar(sidebarView(), { updateNotice: release })

    await fireEvent.click(await screen.findByRole("button", { name: "Dismiss" }))

    expect(screen.queryByRole("region", { name: "Katip 1.3.0 is available" })).toBeNull()
    expect(updateNotices.dismissed).toStrictEqual(["1.3.0"])
  })
})

describe("Telling about the update Katip just got", () => {
  const counts = { new: 2, improved: 0, fixed: 3 }

  it("shows a card naming the version, with how many changes of each kind it brings", async () => {
    await renderSidebar(sidebarView(), { updatedTo: "1.15.0", releaseCounts: counts })

    const card = await screen.findByRole("region", { name: "Katip was updated to 1.15.0" })

    expect(
      within(card)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toStrictEqual(["New 2", "Fixed 3"])
  })

  it("says it in the language of the side panel", async () => {
    await renderSidebar(sidebarView(), { updatedTo: "1.15.0", releaseCounts: counts, locale: "ja" })

    const card = await screen.findByRole("region", {
      name: "Katip 1.15.0 にアップデートされました",
    })

    expect(
      within(card)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toStrictEqual(["新機能 2", "修正 3"])
  })

  it("is told about before a later release to install", async () => {
    await renderSidebar(sidebarView(), { updatedTo: "1.15.0", updateNotice: release })

    expect({
      updated: screen.queryByRole("region", { name: "Katip was updated to 1.15.0" }) !== null,
      available: screen.queryByRole("region", { name: /is available/ }) !== null,
    }).toStrictEqual({ updated: true, available: false })
  })

  it("opens the version's notes on Katip's site when asked for details, and isn't told about again", async () => {
    const { connection, updateAnnouncements } = await renderSidebar(sidebarView(), {
      updatedTo: "1.15.0",
    })

    await fireEvent.click(await screen.findByRole("button", { name: "See details" }))

    expect(commandsOf(connection.sentCommands, "OpenUrl")).toMatchObject([
      { url: "https://katip.qaynam.dev/whats-new/#v1.15.0" },
    ])
    expect({
      shown: screen.queryByRole("region", { name: "Katip was updated to 1.15.0" }) !== null,
      dismissed: updateAnnouncements.isDismissed(),
    }).toStrictEqual({ shown: false, dismissed: true })
  })
})
