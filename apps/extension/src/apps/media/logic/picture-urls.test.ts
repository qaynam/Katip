import { describe, expect, it } from "vitest"
import { MediaId, type MediaItem, uneditedMedia } from "#modules/media"
import { pictureUrlsFor } from "./picture-urls"

const item = (id: string): MediaItem => ({
  id: MediaId.make(id),
  kind: "Screenshot",
  title: id,
  pageUrl: "",
  context: null,
  createdAt: 0,
  width: 1,
  height: 1,
  edit: uneditedMedia,
  viewed: true,
})

describe("the addresses the pictures are shown at", () => {
  it("are kept for the pieces still listed, made for new ones, and given back for the rest", async () => {
    const released: Array<string> = []
    const read: Array<string> = []
    const urls = await pictureUrlsFor(
      [item("kept"), item("new"), item("unreadable")],
      new Map([
        [MediaId.make("kept"), "blob:kept"],
        [MediaId.make("gone"), "blob:gone"],
      ]),
      {
        fileOf: (id) => {
          read.push(id)
          return Promise.resolve(id === "unreadable" ? null : new Blob([id]))
        },
        urlOf: () => "blob:new",
        release: (url) => released.push(url),
      },
    )

    expect([[...urls], read, released]).toStrictEqual([
      [
        ["kept", "blob:kept"],
        ["new", "blob:new"],
      ],
      ["new", "unreadable"],
      ["blob:gone"],
    ])
  })
})
